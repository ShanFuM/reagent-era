import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import Stage from './ui/Stage';
import TitleScreen from './ui/TitleScreen';
import LevelSelect from './ui/LevelSelect';
import BattleScreen from './ui/BattleScreen';
import AudioToggle from './ui/AudioToggle';
import { isMuted, setMuted, sfx, startBgm, stopBgm } from './audio/sound';
import { GRADE_LINES, LEVELS } from './engine/data';
import type { GradeLine } from './engine/data';
import { duelAvailable } from './pvp/client';
const loadDuel = () => import('./ui/DuelScreen');
const DuelScreen = import.meta.env.MODE === 'single' ? null : lazy(loadDuel);
const ONLINE_DUEL = 'https://reagent-era.pages.dev/#/pvp';
const desktopFallback = typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('desktopFallback');

const STORE_KEY = 'reagent-era.progress.v1';
const LINE_KEY = 'reagent-era.line.v1';

function loadCleared(): number[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return LEVELS.filter((level) => parsed.includes(level.id)).map((level) => level.id);
  } catch {
    return [];
  }
}

type Screen = 'title' | 'modes' | 'select' | 'battle' | 'duel';

/** 关卡属于多条线时，深链默认落在高三线；不属于高三线就用它自己的第一条线。 */
function lineOfLevelId(id: number): GradeLine {
  const lv = LEVELS.find((l) => l.id === id);
  if (!lv) return '高三';
  return lv.lines.includes('高三') ? '高三' : lv.lines[0];
}

function loadLine(): GradeLine | null {
  try {
    const raw = window.localStorage.getItem(LINE_KEY);
    return GRADE_LINES.find((line) => line === raw) ?? null;
  } catch {
    return null;
  }
}

/** 深链：#/levels 直接进关卡选择，#/battle/7 直接进第 7 关（演示、截图、评委复查都用得上） */
function parseHash(): { screen: Screen; levelId: number } {
  try {
    const hash = window.location.hash.replace(/^#\/?/, '');
    if (hash.startsWith('battle/')) {
      const id = Number(hash.slice('battle/'.length));
      if (LEVELS.some((l) => l.id === id)) return { screen: 'battle', levelId: id };
    }
    if (hash === 'levels') return { screen: 'select', levelId: 1 };
    if (hash === 'modes') return { screen: 'modes', levelId: 1 };
    if (duelAvailable && (hash === 'pvp' || hash.startsWith('pvp/'))) {
      return { screen: 'duel', levelId: 1 };
    }
  } catch {
    /* 无 hash 或环境不支持时走默认 */
  }
  return { screen: 'title', levelId: 1 };
}

export default function App() {
  const initial = parseHash();
  const [screen, setScreen] = useState<Screen>(initial.screen);
  const [levelId, setLevelId] = useState(initial.levelId);
  const [muted, setAudioMuted] = useState(isMuted);
  const [cleared, setCleared] = useState<number[]>(loadCleared);
  const [line, setLine] = useState<GradeLine>(
    () => (initial.screen === 'battle' ? lineOfLevelId(initial.levelId) : loadLine() ?? '高三'),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(cleared));
    } catch {
      /* 离线单文件版本可能禁用存储，忽略即可 */
    }
  }, [cleared]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LINE_KEY, line);
    } catch {
      /* 同上 */
    }
  }, [line]);

  // 浏览器要求首次发声在用户手势之后，这里挂一次性监听，深链直接进战斗也能出声
  useEffect(() => {
    const gestures = ['pointerup', 'click'];
    const removeListeners = () => {
      for (const event of gestures) window.removeEventListener(event, onFirstGesture, true);
    };
    const onFirstGesture = (event: Event) => {
      if (!event.isTrusted || navigator.userActivation?.isActive === false) return;
      startBgm();
      removeListeners();
    };
    for (const event of gestures) window.addEventListener(event, onFirstGesture, true);
    return () => {
      stopBgm();
      removeListeners();
    };
  }, []);

  const markCleared = useCallback((id: number) => {
    setCleared((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const startLevel = useCallback((id: number) => {
    setLevelId(id);
    setScreen('battle');
  }, []);

  const openModes = () => {
    setScreen('modes');
    if (DuelScreen && duelAvailable) void loadDuel().then(({ warmPortraits }) => warmPortraits()).catch(() => {});
  };
  const openDuel = () => {
    if (!duelAvailable) {
      if (desktopFallback) {
        history.replaceState(null, '', '#/modes');
        const online = new URL(ONLINE_DUEL);
        online.searchParams.set('desktopFallback', '1');
        location.assign(online.href);
      } else {
        window.open(ONLINE_DUEL, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    history.replaceState(null, '', '#/pvp');
    setScreen('duel');
  };

  const level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
  const audioControl = <AudioToggle muted={muted} onToggle={() => {
    const next = !muted;
    setMuted(next);
    setAudioMuted(next);
    if (!next) {
      startBgm();
      sfx('enter');
    }
  }} />;

  return (
    <Stage>
      {(screen === 'title' || screen === 'modes') && <TitleScreen onStart={openModes} audioControl={audioControl}
        modes={screen === 'modes' ? { campaign: () => setScreen('select'), duel: openDuel,
          back: () => setScreen('title'), opensOnline: !duelAvailable, opensInWindow: desktopFallback } : undefined} />}
      {screen === 'duel' && DuelScreen && (
        <Suspense fallback={<div role="status">正在打开对战界面…</div>}>
          <DuelScreen audioControl={audioControl} onExit={() => {
            if (desktopFallback && history.length > 1) {
              history.back();
              return;
            }
            history.replaceState(null, '', location.pathname + location.search);
            setScreen('modes');
          }} />
        </Suspense>
      )}

      {screen === 'select' && (
        <LevelSelect
          cleared={cleared}
          line={line}
          onLine={setLine}
          onPick={startLevel}
          onBack={() => setScreen('modes')}
          audioControl={audioControl}
        />
      )}

      {screen === 'battle' && (
        <BattleScreen
          key={level.id}
          level={level}
          line={line}
          onExit={() => setScreen('select')}
          onCleared={markCleared}
          onNext={startLevel}
          audioControl={audioControl}
        />
      )}
    </Stage>
  );
}
