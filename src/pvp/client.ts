import { useEffect, useRef, useState } from 'react';
import { ROOM_CODE, SOCKET_PROTOCOL } from './protocol';
import type { ClientAction, RoomView, ServerEvent, Ticket } from './protocol';

const ENDPOINT = (import.meta.env.VITE_PVP_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8787' :
  '/api/pvp')).replace(/\/+$/, '');
const duelUrl = (path: string) => new URL(ENDPOINT + path, location.origin);
export const duelAvailable = import.meta.env.MODE !== 'single' &&
  (typeof location === 'undefined' || location.protocol !== 'file:');
export const roomFromHash = () => {
  const code = location.hash.replace(/^#\/?pvp\/?/, '').toUpperCase();
  return ROOM_CODE.test(code) ? code : '';
};
const ticketKey = (code: string) => `reagent-era.duel.${code}`;
function restoreTicket(code: string): Ticket | null {
  try {
    const token = sessionStorage.getItem(ticketKey(code));
    return token && ROOM_CODE.test(code) ? { code, token } : null;
  } catch { return null; }
}

export function useDuel() {
  const [ticket, setTicket] = useState(() => restoreTicket(roomFromHash()));
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'online' | 'retry'>('idle');
  const [entry, setEntry] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState('');
  const ws = useRef<WebSocket | null>(null);
  const entryRequest = useRef<AbortController | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => () => entryRequest.current?.abort(), []);

  useEffect(() => {
    if (!ticket || !ENDPOINT) return;
    let cancelled = false;
    let timer = 0;
    let handshakeTimer = 0;
    let tries = 0;
    const forget = (message: string) => {
      try { sessionStorage.removeItem(ticketKey(ticket.code)); } catch { /* 无存储权限 */ }
      setError(message);
      setRoom(null);
      setTicket(null);
      setStatus('idle');
      setEntry(null);
    };
    const connect = () => {
      if (cancelled) return;
      setStatus(tries ? 'retry' : 'connecting');
      const url = duelUrl(`/rooms/${ticket.code}/socket`);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url, [SOCKET_PROTOCOL, ticket.token]);
      ws.current = socket;
      handshakeTimer = window.setTimeout(() => socket.close(), 7000);
      socket.onmessage = ({ data }) => {
        if (cancelled || socket !== ws.current) return;
        let event: ServerEvent;
        try { event = JSON.parse(data); } catch { return; }
        if (event.type === 'room') {
          window.clearTimeout(handshakeTimer);
          tries = 0;
          if (event.room.phase === 'finish') setError('');
          setRoom(event.room);
          setOffset(event.room.serverTime - Date.now());
          setStatus('online');
          setEntry(null);
        } else if (event.type === 'error') setError(event.message);
      };
      socket.onclose = async ({ code }) => {
        if (cancelled || socket !== ws.current) return;
        window.clearTimeout(handshakeTimer);
        if (code === 4000) {
          setRoom(null);
          setTicket(null);
          setStatus('idle');
          setEntry(null);
          setError('这个席位已在另一个窗口连接。');
          return;
        }
        if (code === 4001) { forget('房间已过期，请再开一间。'); return; }
        setStatus('retry');
        tries++;
        if (tries === 1) {
          try {
            const check = await fetch(duelUrl(`/rooms/${ticket.code}/session`), {
              headers: { Authorization: `Bearer ${ticket.token}` },
              signal: AbortSignal.timeout(3500),
            });
            if (cancelled) return;
            if (check.status === 401 || check.status === 410) {
              forget('房间或席位已失效，请重新加入。');
              return;
            }
          } catch { /* 短时网络故障继续重试 */ }
        }
        if (!cancelled) timer = window.setTimeout(connect, Math.min(6000, tries * 900));
      };
    };
    connect();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(handshakeTimer);
      ws.current?.close();
      ws.current = null;
    };
  }, [ticket]);

  async function enter(code?: string) {
    if (entryRequest.current) return;
    setError('');
    if (!ENDPOINT) { setError('这个版本尚未配置联机服务。'); return; }
    if (code !== undefined && !ROOM_CODE.test(code)) { setError('请输入 8 位房间码。'); return; }
    const request = new AbortController();
    entryRequest.current = request;
    setEntry(code ? 'join' : 'create');
    try {
      const existing = code ? restoreTicket(code) : null;
      let next = existing;
      if (!next) {
        const response = await fetch(duelUrl(code ? `/rooms/${code}/join` : '/rooms'), {
          method: 'POST', signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || '暂时无法打开房间。');
        next = result as Ticket;
      }
      if (request.signal.aborted) return;
      try { sessionStorage.setItem(ticketKey(next.code), next.token); } catch { /* 本次连接仍可继续 */ }
      history.replaceState(null, '', `#/pvp/${next.code}`);
      setTicket(next);
    } catch (failure) {
      if (request.signal.aborted) return;
      setError(failure instanceof Error && failure.name === 'Error' ? failure.message : '连接对战服务失败，请稍后重试。');
      setEntry(null);
    } finally {
      if (entryRequest.current === request) entryRequest.current = null;
    }
  }

  function send(action: ClientAction) {
    if (ws.current?.readyState !== WebSocket.OPEN || status !== 'online') {
      setError('连接断开，正在尝试重连。');
      return;
    }
    setError('');
    ws.current.send(JSON.stringify(action));
  }

  function reset() {
    entryRequest.current?.abort();
    entryRequest.current = null;
    setEntry(null);
    setRoom(null);
    setTicket(null);
    setStatus('idle');
    setError('');
    history.replaceState(null, '', '#/pvp');
  }

  return { room, status, entry, awaitingRoom: !room && (entry !== null || ticket !== null),
    error, offset, enter, send, reset };
}
