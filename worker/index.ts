import { DurableObject } from 'cloudflare:workers';
import { isChemist } from '../src/pvp/chemists';
import type { ChemistId } from '../src/pvp/chemists';
import { applyDuelSwap, canDuelSwap, coefficientsOf, duelReaction, MAX_HP, optionsFor, otherSeat, REVEAL_MS, ROUND_MS,
  settleDuel, shuffledHands, swapOptionsForRound } from '../src/pvp/rules';
import type { Attack, Fighter, Move, SeatIndex } from '../src/pvp/rules';
import { ROOM_CODE, SOCKET_PROTOCOL } from '../src/pvp/protocol';
import type { Phase, RoomView, RoundRecord, SeatView, ServerEvent, Winner } from '../src/pvp/protocol';
import { REACTIONS } from '../src/engine/data';
import { duelSelectionHint } from '../src/pvp/deck';

interface Env {
  DUELS: DurableObjectNamespace<DuelRoom>;
  ENTRY_LIMIT: RateLimit;
}
interface Seat {
  token: string;
  chemist: ChemistId | null;
  ready: boolean;
  fighter: Fighter | null;
  hand: string[];
  pending: string | null;
  locked: Move | null;
}
interface Room {
  code: string;
  players: [Seat, Seat | null];
  phase: Phase;
  round: number;
  match: number;
  deadline: number;
  expires: number;
  hands: string[][];
  winner: Winner;
  forfeit: boolean;
  attacks: [Attack, Attack] | null;
  history?: RoundRecord[];
  difficultyDamage?: boolean;
  rebalancedBlessings?: boolean;
}
interface SocketData { seat: SeatIndex; window: number; count: number }
const ROOM_LIFETIME = 10 * 60 * 1000;
const codeCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newSeat = (): Seat => ({ token: crypto.randomUUID(), chemist: null, ready: false,
  fighter: null, hand: [], pending: null, locked: null });
const tokenFor = (request: Request) => request.headers.get('Authorization')?.slice(7) ?? '';
const errorResponse = (message: string, status: number) => Response.json({ message }, { status });
const allowedOrigin = (request: Request) => {
  const origin = request.headers.get('Origin') ?? '';
  return /^https:\/\/([a-z0-9-]+\.)?reagent-era\.pages\.dev$/.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin);
};

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/health' && request.method === 'GET') return Response.json({ ok: true });
    if (!allowedOrigin(request)) return errorResponse('此页面无法使用好友对战服务。', 403);
    const origin = request.headers.get('Origin')!;
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization', 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const limited = await env.ENTRY_LIMIT.limit({ key: ip, delta: path === '/rooms' ? 4 : 1 });
    if (!limited.success) return Response.json({ message: '操作太频繁，请稍等后再试。' }, { headers: cors, status: 429 });
    let response: Response;
    if (path === '/rooms' && request.method === 'POST') {
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      const code = Array.from(bytes, (byte) => codeCharacters[byte % codeCharacters.length]).join('');
      response = await env.DUELS.getByName(code).fetch(new Request(new URL(`/rooms/${code}/create`, request.url),
        { method: 'POST' }));
    } else {
      const [, , code, action] = path.split('/');
      if (!code || !ROOM_CODE.test(code) || !['join', 'session', 'socket'].includes(action) ||
          path !== `/rooms/${code}/${action}`) {
        return Response.json({ message: '房间地址无效。' }, { headers: cors, status: 404 });
      }
      response = await env.DUELS.getByName(code).fetch(request);
    }
    if (response.status === 101) return response;
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  },
} satisfies ExportedHandler<Env>;

export class DuelRoom extends DurableObject<Env> {
  private read() { return this.ctx.storage.kv.get<Room>('room'); }

  private persist(room: Room, alarmChanged: boolean) {
    this.ctx.storage.kv.put('room', room);
    if (alarmChanged) void this.ctx.storage.setAlarm(room.deadline || room.expires);
  }

  async fetch(request: Request): Promise<Response> {
    const [, , code, action] = new URL(request.url).pathname.split('/');
    let room = this.read();
    const now = Date.now();
    if (action === 'create' && request.method === 'POST') {
      if (room && room.expires > now) return errorResponse('请重新创建房间。', 409);
      const owner = newSeat();
      room = { code, players: [owner, null], phase: 'lobby', round: 0, match: 0,
        deadline: 0, expires: now + ROOM_LIFETIME, winner: null, forfeit: false, attacks: null, hands: [], history: [] };
      this.persist(room, true);
      return Response.json({ code, token: owner.token });
    }
    if (!room || room.expires <= now) return errorResponse('这个房间不存在或已过期。', 410);
    if (action === 'join' && request.method === 'POST') {
      if (room.players[1]) return errorResponse('房间已满。原玩家请使用自己的页面重连。', 409);
      const guest = newSeat();
      room.players[1] = guest;
      room.expires = now + ROOM_LIFETIME;
      this.persist(room, true);
      this.broadcast(room);
      return Response.json({ code, token: guest.token });
    }
    const socketRequest = action === 'socket' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const protocols = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(/,\s*/);
    const token = socketRequest && protocols[0] === SOCKET_PROTOCOL ? protocols[1] : tokenFor(request);
    const seat = room.players.findIndex((player) => player?.token === token);
    if (seat !== 0 && seat !== 1) return errorResponse('房间席位已失效，请重新加入。', 401);
    if (action === 'session' && request.method === 'GET') return Response.json({ ok: true });
    if (!socketRequest || request.method !== 'GET') return errorResponse('无法连接对战房间。', 400);
    for (const previous of this.ctx.getWebSockets(String(seat))) {
      previous.serializeAttachment(null);
      previous.close(4000, '此席位已在另一处连接');
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [String(seat)]);
    server.serializeAttachment({ seat, window: now, count: 0 } satisfies SocketData);
    this.broadcast(room);
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': SOCKET_PROTOCOL } });
  }

  webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    const attachment = socket.deserializeAttachment() as SocketData | null;
    const room = this.read();
    if (!room || !attachment || typeof raw !== 'string' || raw.length > 2048) return;
    const now = Date.now();
    if (now >= room.expires) { socket.close(4001, '房间已过期'); return; }
    if (now - attachment.window > 5000) { attachment.window = now; attachment.count = 0; }
    if (++attachment.count > 18) { socket.close(4002, '操作太频繁'); return; }
    socket.serializeAttachment(attachment);
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      message = parsed as Record<string, unknown>;
    } catch { return; }
    const { seat } = attachment;
    const fail = (text: string) => this.send(socket, { type: 'error', message: text });
    const player = room.players[seat];
    if (!player) return;
    const prior = room.deadline;
    if (room.deadline && now >= room.deadline) this.progress(room, now);
    if (room.deadline !== prior) {
      this.persist(room, true);
      this.broadcast(room);
    }
    if (message.type === 'chemist' && (room.phase === 'lobby' || room.phase === 'finish') && isChemist(message.id)) {
      player.chemist = message.id;
      player.ready = false;
    } else if (message.type === 'ready' && (room.phase === 'lobby' || room.phase === 'finish') &&
      typeof message.value === 'boolean') {
      if (message.value) {
        const selection = message.chemist ?? player.chemist;
        if (!isChemist(selection)) return fail('请先挑选一位化学家。');
        player.chemist = selection;
      }
      player.ready = message.value;
      if (room.players.every((item) => item?.ready && item.chemist) &&
          this.online(0) && this.online(1)) this.start(room, now);
    } else if (message.type === 'forfeit' && (room.phase === 'plan' || room.phase === 'reveal') &&
      message.match === room.match) {
      if (room.winner !== null) return fail('本局已分出胜负，正在结算。');
      room.winner = otherSeat(seat);
      room.forfeit = true;
      this.finish(room, now);
    } else if (room.phase === 'plan' && message.match === room.match && message.round === room.round && !player.locked) {
      if (message.type === 'select' && !player.pending && Array.isArray(message.cards) &&
        message.cards.length <= 3 && message.cards.every((id) => typeof id === 'string' && player.hand.includes(id))) {
        const matched = duelReaction(message.cards);
        if (!matched) return fail(duelSelectionHint(message.cards, player.hand));
        player.pending = matched.id;
      } else if (message.type === 'cancel' && player.pending) {
        player.pending = null;
      } else if (message.type === 'lock' && player.pending) {
        const answer = message.coefficients;
        if (answer !== null && (!Array.isArray(answer) ||
          answer.length !== coefficientsOf(REACTIONS[player.pending]).length ||
          !answer.every((n) => Number.isInteger(n) && n >= 1 && n <= 30))) return fail('请提交完整的正整数系数。');
        player.locked = { reactionId: player.pending, coefficients: answer };
        if (room.players.every((item) => item?.locked)) this.progress(room, now);
      } else if (message.type === 'swap' && !player.pending && player.fighter &&
        canDuelSwap(player.fighter, room.rebalancedBlessings === true) && typeof message.index === 'number' &&
        Number.isInteger(message.index) && typeof message.id === 'string' &&
        swapOptionsForRound(player.hand, room.hands, room.round)[message.index]?.includes(message.id)) {
        const before = optionsFor(player.hand);
        player.hand[message.index] = message.id;
        const added = [...optionsFor(player.hand)].filter(id => !before.has(id));
        player.fighter = applyDuelSwap(player.fighter, added, room.rebalancedBlessings === true);
      } else return fail('这项操作当前不可用。');
    } else return fail('对局已推进，请按当前界面操作。');
    this.persist(room, prior !== room.deadline || room.phase === 'finish');
    this.broadcast(room);
  }

  webSocketClose(socket: WebSocket, code: number, reason: string) {
    const attachment = socket.deserializeAttachment() as SocketData | null;
    socket.serializeAttachment(null);
    if (socket.readyState !== WebSocket.CLOSED) {
      const safeCode = code === 1000 || (code >= 3000 && code < 5000) ? code : 1000;
      socket.close(safeCode, reason);
    }
    const room = this.read();
    if (!attachment || !room) return;
    if (room.phase === 'lobby' || room.phase === 'finish') {
      const player = room.players[attachment.seat];
      if (player) player.ready = false;
      this.persist(room, false);
    }
    this.broadcast(room);
  }

  async alarm() {
    const room = this.read();
    if (!room) return;
    const now = Date.now();
    if (now >= room.expires) {
      for (const socket of this.ctx.getWebSockets()) socket.close(4001, '房间已过期');
      await this.ctx.storage.deleteAll();
      return;
    }
    if (room.deadline && now >= room.deadline) {
      this.progress(room, now);
      this.broadcast(room);
    }
    this.persist(room, true);
  }

  private start(room: Room, now: number) {
    room.hands = shuffledHands(crypto.getRandomValues(new Uint32Array(1))[0]);
    room.difficultyDamage = true;
    room.rebalancedBlessings = true;
    room.match++;
    room.round = 0;
    room.forfeit = false;
    room.winner = null;
    room.history = [];
    for (const player of room.players) {
      if (player?.chemist) player.fighter = { chemist: player.chemist, hp: MAX_HP, uses: 0, seen: {} };
    }
    room.expires = now + ROOM_LIFETIME;
    this.nextRound(room, now);
  }

  private nextRound(room: Room, now: number) {
    room.round++;
    room.attacks = null;
    room.phase = 'plan';
    room.deadline = now + ROUND_MS;
    for (const player of room.players) {
      if (!player) continue;
      player.hand = room.hands[room.round - 1].slice();
      player.pending = null;
      player.locked = null;
    }
  }

  private finish(room: Room, now: number) {
    room.phase = 'finish';
    room.deadline = 0;
    room.expires = now + ROOM_LIFETIME;
    for (const player of room.players) if (player) player.ready = false;
  }

  private progress(room: Room, now: number) {
    if (room.phase === 'plan') {
      const [left, right] = room.players;
      if (!left.fighter || !right?.fighter) return;
      const moveFor = (player: Seat): Move => player.locked ?? { reactionId: player.pending, coefficients: null };
      const result = settleDuel([left.fighter, right.fighter], [moveFor(left), moveFor(right)], room.round,
        room.difficultyDamage === true, room.rebalancedBlessings === true);
      [left.fighter, right.fighter] = result.fighters;
      room.phase = 'reveal';
      room.deadline = now + REVEAL_MS;
      room.attacks = result.attacks;
      (room.history ??= []).push({ round: room.round, attacks: result.attacks,
        hp: [result.fighters[0].hp, result.fighters[1].hp] });
      room.winner = result.winner;
    } else if (room.phase === 'reveal') {
      if (room.winner === null) this.nextRound(room, now);
      else this.finish(room, now);
    }
  }

  private online(seat: SeatIndex) {
    return this.ctx.getWebSockets(String(seat)).some((ws) =>
      ws.readyState === WebSocket.OPEN && ws.deserializeAttachment() !== null);
  }

  private view(room: Room, seat: SeatIndex): RoomView {
    const player = room.players[seat]!;
    const viewSeat = (who: Seat, index: SeatIndex): SeatView => ({
      chemist: room.phase === 'lobby' && index !== seat && !room.players.every((p) => p?.ready) ? null : who.chemist,
      ready: who.ready, locked: Boolean(who.locked), online: this.online(index),
      hp: who.fighter?.hp ?? MAX_HP, uses: who.fighter?.uses ?? 0,
    });
    return { code: room.code, seat, phase: room.phase,
      players: [viewSeat(room.players[0], 0), room.players[1] ? viewSeat(room.players[1], 1) : null],
      hand: player.hand, pending: player.pending, round: room.round, match: room.match,
      deadline: room.deadline, serverTime: Date.now(), winner: room.phase === 'finish' ? room.winner : null,
      forfeit: room.forfeit, attacks: room.attacks,
      difficultyDamage: room.difficultyDamage,
      rebalancedBlessings: room.rebalancedBlessings,
      swapReward: room.phase === 'plan' ? player.fighter?.swapReward : undefined,
      result: room.phase === 'finish' && room.players[0].fighter && room.players[1]?.fighter ? {
        chemists: [room.players[0].fighter.chemist, room.players[1].fighter.chemist],
        completedRounds: room.attacks ? room.round : Math.max(0, room.round - 1),
        history: room.history ?? [],
      } : undefined,
      swaps: room.phase === 'plan' && !player.pending && !player.locked && player.fighter &&
        canDuelSwap(player.fighter, room.rebalancedBlessings === true) ? swapOptionsForRound(player.hand, room.hands, room.round) : [],
    };
  }

  private send(socket: WebSocket, event: ServerEvent) {
    if (socket.readyState === WebSocket.OPEN) {
      try { socket.send(JSON.stringify(event)); } catch { /* 断线后由快照恢复 */ }
    }
  }

  private broadcast(room: Room) {
    for (const socket of this.ctx.getWebSockets()) {
      const data = socket.deserializeAttachment() as SocketData | null;
      if (data && room.players[data.seat]) this.send(socket, { type: 'room', room: this.view(room, data.seat) });
    }
  }
}
