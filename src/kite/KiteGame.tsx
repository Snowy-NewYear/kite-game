import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { kiteAudio } from './audio';
import { CLEAR_SCENE, COUNTDOWN_DURATION, MULTI, STEP1, VIBRATION } from './constants';
import { kiteBgm } from './bgm';
import { readPlayerAnimal } from './village';
import { kiteOptions, readKiteChoice, saveKiteChoice, type KiteLook, type KiteOption } from './kiteChoices';
import KitePicker, { KiteSelectButton } from './ui/KitePicker';
import { setVibrationEnabled, vibrate } from './haptics';
import { createSim, devJumpTo, heightMeters, isActivePhase, perfectChain, resetToIdle, startGame, stepSim, timeLeft } from './logic';
import { cardFor, chipFor, type ChipInfo, type EventInfo } from './gameEvents';
import { ghostScreenPos, presenceFor, SkyRoom, type Ghost } from './multiplayer';
import { Renderer } from './render';
import { applyGame, type GameOutcome, type KiteStats } from './stats';
import {
  formatMeters,
  loadSettings,
  LocalStorageStatsRepository,
  saveSettings,
  type KiteSettings,
  type KiteStatsRepository,
} from './storage';
import type { Phase, Sim, SimEvent } from './types';
import FlightHud, { type EventCardState, type GhostTag, type Popup } from './ui/FlightHud';
import ResultCard from './ui/ResultCard';
import SettingsPanel, { ExitButton, GearButton, LeaveConfirm } from './ui/SettingsPanel';
import ReelFace, { type ReelState } from './ui/ReelFace';
import { submitKiteRank, type RankInfo } from './villageRank';
import DevAltitude from './ui/DevAltitude';
import Tutorial from './ui/Tutorial';
import './kite.css';

export type KiteGameResult = GameOutcome;

export interface KiteGameProps {
  /** '마을로 돌아가기' 버튼. 상위 한옥마을 프로젝트에서 장면 전환을 연결한다. */
  onReturnToVillage?: () => void;
  /** 한 판이 끝나 기록이 확정될 때 (STEP 1 실패 포함) */
  onGameEnd?: (outcome: GameOutcome) => void;
  /** 누적 기록이 바뀔 때마다 (최고 높이 등을 마을 화면과 맞출 때) */
  onStatsChange?: (stats: KiteStats) => void;
  /** 기록 저장 방식. 기본은 localStorage. 서버 저장으로 바꿀 때 교체한다. */
  statsRepository?: KiteStatsRepository;
}

interface Hud {
  timeLeft: number;
  gauge: number;
  /** STEP 1 성공 횟수와 과녁 칸 (표시 위치는 매 프레임 ref로 직접 그린다) */
  hits: number;
  zoneCenter: number;
  zoneWidth: number;
  /** 마지막 판정과 그 번호 (반짝임 다시 재생용) */
  judge: 'hit' | 'miss' | null;
  judgeId: number;
  /** 지금 높이·이번 판 최고 높이 (m) */
  height: number;
  maxHeight: number;
  /** STEP 2 남은 비행 시간 (초, 3분 제한) */
  flightLeft: number;
  countdown: number;
  phaseTime: number;
  /** 지금 이벤트 상태 칩 */
  chip: ChipInfo | null;
  /** 판이 끝난 순간 높이 (m) */
  endHeight: number;
  combo: number;
  ghosts: GhostTag[];
  /** 지금 함께 날고 있는 다른 사람 수 */
  othersFlying: number;
}

const EMPTY_HUD: Hud = {
  timeLeft: STEP1.DURATION,
  gauge: 0,
  hits: 0,
  zoneCenter: 0.62,
  zoneWidth: STEP1.ZONE_WIDTH,
  judge: null,
  judgeId: 0,
  height: 0,
  maxHeight: 0,
  flightLeft: 0,
  countdown: 3,
  phaseTime: 0,
  chip: null,
  endHeight: 0,
  combo: 0,
  ghosts: [],
  othersFlying: 0,
};
const HUD_INTERVAL_MS = 50;
const POPUP_MS = 1100;
/** 이벤트 안내 카드가 떠 있는 시간 (뒤에 기다리는 카드가 있으면 조금 짧게) */
const CARD_MS = 1800;
const CARD_MS_QUEUED = 1300;
/** 카드 높이 (무대 높이 비율 대략) — 연·달과 겹치는지 따질 때 */
const CARD_H = 0.13;

type Rect = { x0: number; y0: number; x1: number; y1: number };
const overlapArea = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/**
 * 이벤트 안내 카드 자리: 게이지를 뺀 영역의 가로 가운데, 세로는 연(흔들리는 범위 포함)·달·달토끼와 겹치지 않는 높이.
 * 후보 높이 중 겹침이 없는 첫 자리, 모두 겹치면 겹침이 가장 적은 자리.
 */
function pickCardSlot(layout: { kite: Rect; moon: Rect | null; gauge: Rect } | null): { top: number; left: number } {
  if (!layout) return { top: 0.5, left: 0.42 };
  const left = layout.gauge.x0 / 2;
  const half = Math.min(0.42, layout.gauge.x0 / 2 - 0.02);
  let best = { top: 0.52, cost: Infinity };
  for (const top of [0.52, 0.62, 0.42, 0.72, 0.33]) {
    const r = { x0: left - half, x1: left + half, y0: top - CARD_H / 2, y1: top + CARD_H / 2 };
    const cost = overlapArea(r, layout.kite) * 3 + (layout.moon ? overlapArea(r, layout.moon) : 0);
    if (cost <= 0) return { top, left };
    if (cost < best.cost) best = { top, cost };
  }
  return { top: best.top, left };
}

function toTags(ghosts: readonly Ghost[], myAlt: number): GhostTag[] {
  return ghosts.map((g) => {
    const pos = ghostScreenPos(g, myAlt);
    return { peer: g.peer, slot: g.slot, name: g.name, meters: heightMeters(g.kite.a), x: pos.x, y: pos.y, edge: pos.edge, crashed: g.kite.ph === 'c' };
  });
}

export default function KiteGame({ onReturnToVillage, onGameEnd, onStatsChange, statsRepository }: KiteGameProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef(createSim());
  const rendererRef = useRef<Renderer | null>(null);
  /** 개발용: 균형을 늘 가득 채워 떨어지지 않게 (배포 화면엔 없음) */
  const devHoldRef = useRef(false);
  const pointersRef = useRef(new Set<number>());
  const keyHeldRef = useRef(false);
  const pendingTapsRef = useRef(0);
  const repo = useMemo(() => statsRepository ?? new LocalStorageStatsRepository(), [statsRepository]);
  const statsRef = useRef<KiteStats>(repo.load());
  const callbacksRef = useRef({ onGameEnd, onStatsChange });
  callbacksRef.current = { onGameEnd, onStatsChange };
  const timersRef = useRef<number[]>([]);

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [stats, setStats] = useState<KiteStats>(statsRef.current);
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [failHits, setFailHits] = useState(0);
  /** STEP 1 표시(커서): React 렌더 없이 매 프레임 위치를 바꾼다 → 타이밍이 부드럽고 정확 */
  const tapBtnRef = useRef<HTMLButtonElement>(null);
  const cheerRef = useRef<HTMLDivElement>(null);
  const reelRef = useRef<ReelState>({ dir: 0, flying: false });
  const cursorRef = useRef<HTMLDivElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const judgeIdRef = useRef(0);
  const [pressed, setPressed] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);
  const [settings, setSettings] = useState<KiteSettings>(() => loadSettings());
  // 연 고르기: 연습용 연 · 연 가게에서 산 연 · 공방에서 만든 내 연 (못 쓰는 연은 자물쇠)
  const [kiteOpts, setKiteOpts] = useState<KiteOption[]>(() => kiteOptions());
  const [kite, setKite] = useState<KiteLook>(() => readKiteChoice(kiteOpts));
  const [pickerOpen, setPickerOpen] = useState(false);
  const openPicker = useCallback(() => {
    setKiteOpts(kiteOptions()); // 마을에서 새로 산 연·새로 만든 연이 바로 보이게
    setPickerOpen(true);
  }, []);
  const kiteRef = useRef(kite);
  kiteRef.current = kite;
  const pickKite = useCallback((k: KiteLook) => {
    setKite(k);
    saveKiteChoice(k);
    rendererRef.current?.setKite(k);
  }, []);
  const [popup, setPopup] = useState<Popup | null>(null);
  // 이벤트 안내 카드: 한 번에 하나, 나머지는 줄을 서서 차례로 (서로 겹치지 않게)
  const [card, setCard] = useState<EventCardState | null>(null);
  const cardQueueRef = useRef<EventInfo[]>([]);
  const cardBusyRef = useRef(false);
  const cardIdRef = useRef(0);
  /** 이벤트별로 안내 카드가 떴던 자리 — 그 뒤 상태 칩도 같은 자리에 띄운다 */
  const slotRef = useRef<{ key: string; top: number; left: number } | null>(null);
  const roomRef = useRef<SkyRoom | null>(null);

  // 랭킹: 게임 안에서는 보여 주지 않고, 끝났을 때 마을 랭킹 게시판 기준 내 전체 순위만 알려 준다
  const [rankInfo, setRankInfo] = useState<RankInfo | null | 'loading'>(null);
  const rankReqRef = useRef(0);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  /** 시작·결과 화면에서 톱니바퀴로 연 설정 창 (게임 중에는 일시정지가 같은 창을 연다) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** 게임 중 [나가기]를 눌렀을 때 묻는 창 */
  const [leaveAsk, setLeaveAsk] = useState(false);

  // 함께 날리기: 같은 페이지를 연 사람들과 연 상태를 주고받는다 (없으면 혼자 모드)
  useEffect(() => {
    const room = new SkyRoom();
    roomRef.current = room;
    void room.connect();
    return () => {
      room.dispose();
      roomRef.current = null;
    };
  }, []);

  // 설정 반영
  useEffect(() => {
    kiteAudio.setEnabled(settings.sound);
    kiteBgm.setEnabled(settings.sound);
    setVibrationEnabled(settings.vibration);
  }, [settings]);
  useEffect(() => () => kiteBgm.dispose(), []);

  const changeSettings = useCallback((next: KiteSettings) => {
    setSettings(next);
    saveSettings(next);
    if (next.sound) kiteAudio.unlock();
  }, []);

  /** 잠시 보였다 사라지는 표시용 타이머. 재시작·언마운트 때 한꺼번에 정리한다. */
  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  /** 줄 선 안내 카드를 차례로 띄운다 */
  const showNextCard = useCallback(() => {
    const info = cardQueueRef.current.shift();
    if (!info) {
      cardBusyRef.current = false;
      setCard(null);
      return;
    }
    cardBusyRef.current = true;
    const id = ++cardIdRef.current;
    const ms = cardQueueRef.current.length ? CARD_MS_QUEUED : CARD_MS;
    const slot = pickCardSlot(rendererRef.current?.uiLayout() ?? null);
    slotRef.current = { key: info.key, ...slot };
    setCard({ id, info, ms, ...slot });
    later(() => {
      if (cardIdRef.current === id) showNextCard();
    }, ms);
  }, [later]);
  const queueCard = useCallback(
    (info: EventInfo) => {
      // 같은 카드가 이미 줄에 있으면 또 넣지 않는다
      if (cardQueueRef.current.some((c) => c.key === info.key)) return;
      cardQueueRef.current.push(info);
      if (!cardBusyRef.current) showNextCard();
    },
    [showNextCard],
  );

  const releaseAllInput = useCallback(() => {
    pointersRef.current.clear();
    keyHeldRef.current = false;
    pendingTapsRef.current = 0;
    setPressed(false);
  }, []);

  const pause = useCallback(() => {
    const sim = simRef.current;
    if (!isActivePhase(sim.phase) || sim.paused) return;
    sim.paused = true;
    releaseAllInput();
    setPaused(true);
  }, [releaseAllInput]);

  const resume = useCallback(() => {
    simRef.current.paused = false;
    releaseAllInput();
    setPaused(false);
  }, [releaseAllInput]);

  const resetTransient = useCallback(() => {
    clearTimers();
    releaseAllInput();
    setPaused(false);
    setOutcome(null);
    setPopup(null);
    setCard(null);
    cardQueueRef.current = [];
    cardBusyRef.current = false;
    slotRef.current = null;
    rendererRef.current?.reset();
    setHud((h) => ({ ...EMPTY_HUD, othersFlying: h.othersFlying }));
  }, [clearTimers, releaseAllInput]);

  const start = useCallback(() => {
    kiteAudio.unlock();
    kiteBgm.start();
    startGame(simRef.current);
    resetTransient();
    setPhase('countdown');
  }, [resetTransient]);

  /** 처음 화면(게임 방법·연 고르기)으로 돌아가기. 하던 판은 기록하지 않는다. */
  const goHome = useCallback(() => {
    resetToIdle(simRef.current);
    resetTransient();
    setPhase('idle');
  }, [resetTransient]);

  const backToVillage = useCallback(() => {
    setLeaveAsk(false);
    setSettingsOpen(false);
    resetToIdle(simRef.current);
    resetTransient();
    setPhase('idle');
    onReturnToVillage?.();
  }, [onReturnToVillage, resetTransient]);

  /** 한 판 결과를 누적 기록에 반영하고 저장 */
  const commitGame = useCallback(
    (sim: Sim, launched: boolean) => {
      // 다른 탭에서 바뀌었을 수 있으니 저장소에서 새로 읽어 누적한다
      const result = applyGame(repo.load(), {
        launched,
        height: sim.record,
        flightTime: sim.flightTime,
        maxCombo: sim.combo.maxCombo,
        bestStreak: sim.combo.bestStreak,
        reason: sim.endReason,
      });
      // 마을 랭킹 게시판에 기록을 보내고 전체 순위를 받는다 (마을 밖이면 순위 없음)
      const req = ++rankReqRef.current;
      if (launched && result.cleared) {
        // 랭킹은 1000m에 도달한 판만 (못 닿은 판은 기록하지 않는다)
        setRankInfo('loading');
        void submitKiteRank(result.height, result.cleared ? sim.flightTime : null).then((r) => {
          if (rankReqRef.current === req) setRankInfo(r);
        });
      } else setRankInfo(null);
      statsRef.current = result.stats;
      repo.save(result.stats);
      setStats(result.stats);
      callbacksRef.current.onStatsChange?.(result.stats);
      callbacksRef.current.onGameEnd?.(result);
      return result;
    },
    [repo],
  );

  // ───────── 캔버스 크기 ─────────
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const renderer = new Renderer(canvas, readPlayerAnimal(), kiteRef.current);
    rendererRef.current = renderer;
    // 개발 서버에서만: 브라우저 콘솔로 상태를 살펴보는 디버그 핸들 (배포 빌드에서는 제거됨)
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__kite = {
        sim: simRef.current,
        renderer,
        room: () => roomRef.current,
        // 콘솔에서 높이 이동: __kite.jump(880)
        jump: (m: number) => {
          devJumpTo(simRef.current, m);
          renderer.camera.alt = Math.min(m, 1000);
          setPhase('step2');
        },
      };
    }
    const fit = () => renderer.resize(stage.clientWidth, stage.clientHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  // ───────── 이벤트 → 소리·진동·연출 ─────────
  const popupIdRef = useRef(0);
  const lastOutcomeRef = useRef<GameOutcome | null>(null);
  const handleEvent = useCallback(
    (ev: SimEvent, sim: Sim) => {
      const renderer = rendererRef.current;
      const showPopup = (text: string, tone: Popup['tone']) => {
        const id = ++popupIdRef.current;
        setPopup({ id, text, tone });
        later(() => setPopup((p) => (p?.id === id ? null : p)), POPUP_MS);
      };
      const info = cardFor(ev, sim);
      if (info) queueCard(info);
      const inSpace = sim.space.reached > 0;
      switch (ev) {
        case 'step1Hit':
          judgeIdRef.current += 1;
          kiteAudio.play('good');
          vibrate(VIBRATION.PERFECT);
          break;
        case 'step1Miss':
          judgeIdRef.current += 1;
          kiteAudio.play('miss');
          break;
        case 'step1Success':
          kiteAudio.play('launch');
          vibrate(VIBRATION.LAUNCH);
          break;
        case 'fail':
          setFailHits(sim.timing.hits);
          commitGame(sim, false);
          break;
        case 'windWarning':
        case 'spaceEvent':
          kiteAudio.play('warning');
          break;
        case 'windStart':
          if (sim.windEvent.kind !== 'tailwind') kiteAudio.play('windStart');
          if (sim.windEvent.kind === 'strong' || sim.windEvent.kind === 'gust') vibrate(VIBRATION.STRONG_WIND);
          break;
        case 'good':
          showPopup('GOOD', 'good');
          renderer?.burstAtKite(sim, 'good');
          kiteAudio.play('good');
          break;
        case 'perfect':
          // 우주에서는 PERFECT 때 연 둘레에 별빛이 퍼진다
          showPopup('PERFECT!', inSpace ? 'star' : 'perfect');
          renderer?.burstAtKite(sim, inSpace ? 'star' : 'perfect');
          kiteAudio.play('perfect');
          vibrate(VIBRATION.PERFECT);
          break;
        case 'combo': {
          showPopup(`PERFECT ×${perfectChain(sim)}`, inSpace ? 'star' : 'combo');
          renderer?.burstAtKite(sim, inSpace ? 'star' : 'combo');
          kiteAudio.play('combo');
          vibrate(VIBRATION.PERFECT);
          break;
        }
        case 'comboBreak':
          showPopup('MISS', 'miss');
          break;
        case 'rabbitGrab':
          renderer?.burstAtKite(sim, 'good');
          kiteAudio.play('perfect');
          vibrate(VIBRATION.PERFECT);
          break;
        case 'moonArrive':
          renderer?.burstAtKite(sim, 'combo');
          kiteAudio.play('combo');
          vibrate(VIBRATION.NEW_BEST);
          break;
        case 'crash':
        case 'timeup':
        case 'clear': {
          if (ev === 'crash') {
            kiteAudio.play('crash');
            vibrate(VIBRATION.CRASH);
          } else if (ev === 'clear') {
            setPopup(null);
            renderer?.burstAtKite(sim, 'combo');
            kiteAudio.play('newBest');
            vibrate(VIBRATION.NEW_BEST);
          } else {
            showPopup('시간 종료!', 'good');
            kiteAudio.play('good');
          }
          const result = commitGame(sim, true);
          lastOutcomeRef.current = result;
          setOutcome(result);
          break;
        }
        case 'result':
          if (lastOutcomeRef.current?.isNewBest) {
            kiteAudio.play('newBest');
            vibrate(VIBRATION.NEW_BEST);
          }
          break;
      }
    },
    [commitGame, later, queueCard],
  );
  const handleEventRef = useRef(handleEvent);
  handleEventRef.current = handleEvent;

  // ───────── 게임 루프 (requestAnimationFrame + dt) — 한 번만 등록 ─────────
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    let lastSend = 0;
    let ghosts: Ghost[] = [];

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const sim = simRef.current;
      const dt = (now - last) / 1000;
      last = now;
      const input = {
        pressed: pointersRef.current.size > 0 || keyHeldRef.current,
        taps: pendingTapsRef.current,
      };
      pendingTapsRef.current = 0;
      const prevPhase = sim.phase;
      if (import.meta.env.DEV && devHoldRef.current && sim.phase === 'step2') sim.balance = 1;
      const events = stepSim(sim, dt, input);
      events.forEach((ev) => handleEventRef.current(ev, sim));
      // 얼레 버튼: 비행 중 누르면 풀기, 떼면 감기 / STEP 1에선 누를 때만 살짝 풀린다
      const reel = reelRef.current;
      reel.flying = sim.phase === 'step2';
      reel.dir = sim.phase === 'step2' ? (input.pressed ? 1 : -1) : sim.phase === 'step1' && input.pressed ? 0.6 : 0;

      // 함께 날리기: 내 연 보내기 + 다른 사람 연 받기
      const room = roomRef.current;
      if (room && now - lastSend >= MULTI.SEND_INTERVAL_MS) {
        lastSend = now;
        room.publish(presenceFor(sim.phase, sim.kite, sim.altitude, sim.flightTime));
        ghosts = room.others();
      }
      rendererRef.current?.draw(sim, ghosts);
      // 가게 응원 말풍선: 또렷한 글자로 (React 렌더 없이 자리·글자만 바꾼다)
      const bubble = cheerRef.current;
      const stageEl = stageRef.current;
      if (bubble && stageEl) {
        const cb = rendererRef.current?.cheerBubble() ?? null;
        if (!cb) {
          if (!bubble.hidden) bubble.hidden = true;
        } else {
          if (bubble.hidden) bubble.hidden = false;
          const textEl = bubble.firstElementChild as HTMLElement | null;
          if (textEl && textEl.textContent !== cb.line) {
            textEl.textContent = cb.line;
            bubble.classList.remove('is-pop');
            void bubble.offsetWidth; // 새 말풍선마다 톡 튀어나오게
            bubble.classList.add('is-pop');
          }
          const sw = stageEl.clientWidth;
          const bw = bubble.offsetWidth;
          const cx = cb.x * sw;
          const left = Math.max(4, Math.min(sw - bw - 4, cx - bw / 2));
          bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(cb.y * stageEl.clientHeight)}px) translateY(-100%)`;
          bubble.style.setProperty('--tail', `${Math.round(Math.max(12, Math.min(bw - 12, cx - left)))}px`);
        }
      }
      if (cursorRef.current) cursorRef.current.style.left = `${sim.timing.cursor * 100}%`;
      if (zoneRef.current) {
        const tm = sim.timing;
        zoneRef.current.classList.toggle('is-hot', Math.abs(tm.cursor - tm.zoneCenter) <= tm.zoneWidth / 2);
      }

      if (sim.phase !== prevPhase) setPhase(sim.phase);
      if (now - lastHud >= HUD_INTERVAL_MS || sim.phase !== prevPhase) {
        lastHud = now;
        kiteAudio.setWind(sim.phase === 'step2' ? sim.windStrength : 0.15);
        const myAlt = rendererRef.current?.camera.alt ?? 0;
        setHud({
          timeLeft: sim.phase === 'step1' ? Math.max(0, STEP1.DURATION - sim.phaseTime) : sim.phase === 'countdown' ? STEP1.DURATION : 0,
          gauge: sim.gauge,
          hits: sim.timing.hits,
          zoneCenter: sim.timing.zoneCenter,
          zoneWidth: sim.timing.zoneWidth,
          judge: sim.timing.last,
          judgeId: judgeIdRef.current,
          height: heightMeters(sim.altitude),
          maxHeight: sim.phase === 'step2' ? heightMeters(sim.maxAltitude) : sim.record,
          flightLeft: sim.phase === 'step2' ? timeLeft(sim) : 0,
          countdown: Math.max(1, Math.ceil((COUNTDOWN_DURATION - sim.phaseTime) / (COUNTDOWN_DURATION / 3))),
          phaseTime: sim.phaseTime,
          chip: sim.phase === 'step2' ? chipFor(sim) : null,
          endHeight: sim.endHeight,
          combo: sim.combo.combo,
          ghosts: sim.phase === 'step2' || sim.phase === 'crash' || sim.phase === 'timeup' ? toTags(ghosts, myAlt) : [],
          othersFlying: ghosts.length,
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ───────── 탭 비활성화·포커스 이탈 시 자동 일시정지 ─────────
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      kiteAudio.setHidden(hidden);
      kiteBgm.setHidden(hidden);
      if (hidden) pause();
    };
    const onBlur = () => pause();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onBlur);
    };
  }, [pause]);

  // ───────── 입력 ─────────
  const registerTap = useCallback(() => {
    const sim = simRef.current;
    if (sim.paused) return;
    if (sim.phase === 'step1' || sim.phase === 'step2') {
      pendingTapsRef.current += 1;
      setTapPulse((n) => n + 1);
    }
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (simRef.current.paused) return;
    kiteAudio.unlock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 실패해도 up/cancel 이벤트로 정리된다 */
    }
    pointersRef.current.add(e.pointerId);
    setPressed(true);
    registerTap();
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointersRef.current.delete(e.pointerId);
    setPressed(pointersRef.current.size > 0 || keyHeldRef.current);
  };

  useEffect(() => {
    const isTapKey = (k: string) => k === ' ' || k === 'ArrowUp' || k === 'Enter';
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (simRef.current.paused) {
          setLeaveAsk(false);
          resume();
        } else pause();
        return;
      }
      if (!isTapKey(e.key)) return;
      const phaseNow = simRef.current.phase;
      if (phaseNow !== 'step1' && phaseNow !== 'step2') return;
      e.preventDefault();
      if (e.repeat) return;
      kiteAudio.unlock();
      keyHeldRef.current = true;
      setPressed(true);
      registerTap();
    };
    const up = (e: KeyboardEvent) => {
      if (!isTapKey(e.key)) return;
      keyHeldRef.current = false;
      setPressed(pointersRef.current.size > 0);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [pause, resume, registerTap]);

  // ───────── 화면 ─────────
  const playing = phase === 'step1' || phase === 'step2';
  const canPause = isActivePhase(phase);
  const best = stats.bestHeight;
  // 오른쪽 위: 이번 판의 지금 높이와 이번 판 최고 높이 (판이 끝나면 확정된 기록)
  const ended = phase === 'crash' || phase === 'result' || phase === 'timeup' || phase === 'clear';
  // 판이 끝나면(결과 화면 포함) 끝난 순간의 높이를 그대로 보여 준다 (추락 연출로 0m가 되지 않게)
  const nowHeight = phase === 'step2' ? hud.height : ended ? hud.endHeight : 0;
  const runBest = phase === 'step2' ? hud.maxHeight : ended ? outcome?.height ?? 0 : 0;
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const buttonLabel =
    // 비행 중 얼레 아래 '꾹 누르기' 글자는 뺀다 (수정 요청 2026-12-21)
    phase === 'countdown' ? '준비' : phase === 'launch' ? '슝!' : '';
  const showHint = phase === 'step2' && hud.phaseTime < 3.2;
  // 판정 문구(GOOD·PERFECT·MISS) 자리: 내 연 바로 아래, 연을 따라 움직인다.
  // 화면 왼쪽 끝·오른쪽 게이지·아래 조작 영역에 걸리지 않게 안쪽으로 붙잡는다.
  const layout = rendererRef.current?.uiLayout() ?? null;
  const gaugeLeft = layout ? layout.gauge.x0 : 0.82;
  const judgeAt = layout
    ? {
        left: Math.min(Math.max((layout.kite.x0 + layout.kite.x1) / 2, 0.2), gaugeLeft - 0.17),
        top: Math.min(Math.max(layout.kite.y1 + 0.035, 0.18), 0.8),
      }
    : { left: 0.5, top: 0.6 };
  const clearMessage = phase === 'clear' && hud.phaseTime >= CLEAR_SCENE.BANNER;
  // 상태 칩: 그 이벤트의 안내 카드가 떴던 자리 (카드 없이 시작된 경우엔 지금 비어 있는 가운데 자리)
  // 위쪽 막대의 높이 기록은 실제 게임이 시작된 뒤에만 (시작 화면·게임 방법·카운트다운·결과 창에서는 숨김)
  const showScores = phase === 'step1' || phase === 'launch' || phase === 'step2' || phase === 'crash' || phase === 'timeup' || phase === 'clear';
  /** 오른쪽 위 [나가기]: 게임 중이면 멈추고 한 번 묻고, 아니면 바로 마을로 */
  const onExit = () => {
    if (isActivePhase(simRef.current.phase)) {
      pause();
      setLeaveAsk(true);
    } else backToVillage();
  };
  const chipAt = hud.chip && slotRef.current?.key === hud.chip.key ? slotRef.current : pickCardSlot(layout);

  return (
    <div className="kite-root" onContextMenu={(e) => e.preventDefault()}>
      {/* 위쪽 막대: 왼쪽 톱니바퀴(설정) · 게임 이름 / 오른쪽 기록 · [나가기] — 가로형 게임과 같은 틀 */}
      <header className={`kite-hud v-topbar${showScores ? ' has-scores' : ''}`}>
        <GearButton
          disabled={(playing && !canPause && !paused) || leaveAsk}
          onClick={() => {
            if (paused) return;
            if (playing) pause();
            else setSettingsOpen(true);
          }}
        />
        <h1 className="kite-title">연날리기</h1>
        {showScores && (
          <dl className="kite-scores">
            {phase === 'step2' && (
              <div className={hud.flightLeft <= 20 ? 'is-hurry' : ''}>
                <dt>남은 시간</dt>
                <dd>{mmss(hud.flightLeft)}</dd>
              </div>
            )}
            <div>
              <dt>현재 높이</dt>
              <dd>{formatMeters(nowHeight)}</dd>
            </div>
            <div>
              <dt>최고 높이</dt>
              <dd>{formatMeters(runBest)}</dd>
            </div>
          </dl>
        )}
        <ExitButton onClick={onExit} />
      </header>

      <div className="kite-stage" ref={stageRef}>
        <canvas ref={canvasRef} className="kite-canvas" aria-label="눈 내리는 한옥마을에서 연을 날리는 장면" />
        <div className="cheer-bubble" ref={cheerRef} hidden aria-live="polite">
          <span />
        </div>

        {phase === 'step1' && (
          <div className="v-panel step1-panel">
            <div className="step1-row">
              <span className="tag">STEP 1. 연 띄우기</span>
              <span className="timing-pips" role="img" aria-label={`${STEP1.TARGET_HITS}번 중 ${hud.hits}번 성공`}>
                {Array.from({ length: STEP1.TARGET_HITS }, (_, i) => (
                  <i key={i} className={i < hud.hits ? 'is-on' : ''} />
                ))}
              </span>
              <span className="step1-time">{hud.timeLeft.toFixed(1)}초</span>
            </div>
            {/* 타이밍 게이지 (STEP 2 게이지와 같은 디자인): 금색 막대가 초록 구간에 들어올 때 누르기 */}
            <div
              key={hud.judgeId}
              className={`pixel-gauge pixel-gauge--h timing-bar${hud.judge === 'hit' ? ' is-hit' : hud.judge === 'miss' ? ' is-miss' : ''}`}
              aria-hidden
            >
              <div className="pixel-gauge__track">
                <div
                  ref={zoneRef}
                  className="pixel-gauge__zone"
                  style={{ left: `${(hud.zoneCenter - hud.zoneWidth / 2) * 100}%`, width: `${hud.zoneWidth * 100}%` }}
                />
                <div className="pixel-gauge__bar timing-bar__cursor" ref={cursorRef} />
              </div>
            </div>
            <div className="step1-row step1-row--small">
              <span>{hud.judge === 'miss' ? '아깝다! -1칸' : '초록 구간에서 터치!'}</span>
            </div>
          </div>
        )}

        {showHint && (
          <div className="v-panel hint-panel">
            <b>STEP 2. 높이 날리기</b>
            <span>초록 구간을 유지하세요!</span>
          </div>
        )}

        {phase === 'step2' && (
          <FlightHud
            card={card}
            chip={hud.chip}
            chipAt={chipAt}
            popup={popup}
            ghosts={hud.ghosts}
            judgeAt={judgeAt}
          />
        )}

        {phase === 'countdown' && (
          <div className="center-pop" key={hud.countdown}>
            <span className="center-pop__num">{hud.countdown}</span>
          </div>
        )}

        {clearMessage && (
          <div className="clear-message" role="status">
            <span className="clear-message__sub">달까지 도착!</span>
            <b>달토끼에게 연을 선물했어요!</b>
          </div>
        )}

        {phase === 'launch' && <div className="banner">연이 떴다!</div>}
        {phase === 'timeup' && <div className="banner">시간 종료!</div>}
        {phase === 'crash' && <div className="banner">연이 떨어졌어요!</div>}

        {phase === 'idle' && (
          <div className="overlay">
            <div className="v-card start-card">
              <p className="card-eyebrow">눈꽃마을</p>
              <h2 className="card-title">연날리기</h2>
              <p className="card-text">3분 안에 달까지 날려 보자!</p>
              <KiteSelectButton kite={kite} onOpen={openPicker} />
              <div className="card-actions card-actions--row start-actions">
                <button type="button" className="v-btn" onClick={() => setTutorialOpen(true)}>
                  게임 방법
                </button>
                <button type="button" className="v-btn v-btn--main" onClick={start}>
                  게임 시작
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'fail' && (
          <div className="overlay overlay--top">
            <div className="v-card">
              <h2 className="card-title">연 띄우기 실패!</h2>
              <p className="fail-count">
                {failHits}/{STEP1.TARGET_HITS}
              </p>
              <p className="card-text">초록 구간에서 터치해 보세요!</p>
              <div className="card-actions">
                <button type="button" className="v-btn v-btn--main" onClick={start}>
                  재도전
                </button>
                <div className="card-actions--row card-actions--two">
                  <button type="button" className="v-btn" onClick={goHome}>
                    처음으로
                  </button>
                  <button type="button" className="v-btn" onClick={backToVillage}>
                    마을로
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {phase === 'result' && outcome && (
          <ResultCard outcome={outcome} best={best} rank={rankInfo} onRetry={start} onHome={goHome} onVillage={backToVillage} />
        )}

        {tutorialOpen && (
          <Tutorial
            onClose={() => setTutorialOpen(false)}
            onStart={() => {
              setTutorialOpen(false);
              start();
            }}
          />
        )}

        {pickerOpen && <KitePicker options={kiteOpts} selected={kite} onPick={pickKite} onClose={() => setPickerOpen(false)} />}

        {import.meta.env.DEV && (
          <DevAltitude
            onJump={(m) => {
              devJumpTo(simRef.current, m);
              if (rendererRef.current) rendererRef.current.camera.alt = Math.min(m, 1000);
              setPhase('step2');
            }}
            onHold={(on) => {
              devHoldRef.current = on;
            }}
          />
        )}

        {(paused || settingsOpen) && !leaveAsk && (
          <SettingsPanel
            settings={settings}
            onChange={changeSettings}
            onResume={() => (paused ? resume() : setSettingsOpen(false))}
            onHome={paused ? goHome : undefined}
          />
        )}

        {leaveAsk && (
          <LeaveConfirm
            onLeave={backToVillage}
            onStay={() => {
              setLeaveAsk(false);
              resume();
            }}
          />
        )}
      </div>

      <footer className="kite-controls">
        <div className={`tap-wrap${pressed ? ' is-pressed' : ''}${playing && !paused ? '' : ' is-idle'}`}>
          <button
            type="button"
            className="tap-btn"
            ref={tapBtnRef}
            aria-label="연 조작 버튼"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onLostPointerCapture={onPointerEnd}
          >
            {/* 얼레는 누를 때마다 새로 그리지 않는다 (감긴 실 양을 이어 가게) */}
            <ReelFace state={reelRef} />
            <span className="tap-face" key={tapPulse}>
              {buttonLabel && <span className="tap-label">{buttonLabel}</span>}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}
