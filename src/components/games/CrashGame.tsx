import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Volume2,
  VolumeX,
  Plus,
  X,
  Users,
  Coins,
  Briefcase,
} from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { formatEgp } from '../../utils/format';
import { calculateCrashMultiplierAtTime } from '../../game/rules';
import { isSoundMuted, setSoundMuted, sfx } from '../../game/sound';
import { ScriptButton } from '../ScriptButton';
import { ScriptModal } from '../ScriptModal';
import type { PublicUser, ScriptOutcome } from '../../types';

interface CrashGameProps {
  user: PublicUser | null;
  scriptEnabled: boolean;
  onBack: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onBalanceChange: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface CrashApiState {
  roundNumber: number;
  roundCode: string;
  phase: 'betting' | 'flying' | 'crashed';
  elapsedMs: number;
  countdownRemainingMs: number;
  currentMultiplier: number;
  crashPoint: number | null;
  history: Array<{ roundCode: string; crashPoint: number; timestamp: number }>;
  userBets: Array<{
    slot: 0 | 1;
    amount: number;
    autoCashout: number | null;
    cashedOut: boolean;
    cashoutMultiplier: number;
    payout: number;
  }>;
  bettors: Array<{ username: string; odds: number; bet: number; win: number; isUser?: boolean }>;
  stats: { totalBettors: number; totalBetsAmount: number; totalWinAmount: number };
  balance: number;
  scriptEnabled: boolean;
}

interface FlightAnchor {
  phase: 'betting' | 'flying' | 'crashed';
  roundNumber: number;
  elapsedMs: number;
  countdownRemainingMs: number;
  crashPoint: number | null;
  receivedAt: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'fire' | 'smoke' | 'spark';
}

const QUICK_BETS = [10, 50, 100, 400, 1000, 5000];
const STARS = Array.from({ length: 28 }, (_, i) => ({
  rx: ((i * 37 + 13) % 97) / 100,
  ry: ((i * 53 + 7) % 62) / 100,
  r: (i % 3) * 0.55 + 0.9,
  phase: i * 1.13,
}));

export function CrashGame({
  user,
  scriptEnabled,
  onBack,
  onOpenAuth,
  onOpenDeposit,
  onBalanceChange,
  onNotify,
}: CrashGameProps) {
  const [state, setState] = useState<CrashApiState | null>(null);
  const [activeTab, setActiveTab] = useState<'history' | 'rules'>('history');
  const [muted, setMuted] = useState(isSoundMuted());
  const [shaking, setShaking] = useState(false);

  // Two bet slots matching reference screenshot
  const [betAmounts, setBetAmounts] = useState<[string, string]>(['20', '20']);
  const [autoEnabled, setAutoEnabled] = useState<[boolean, boolean]>([false, false]);
  const [autoTargets, setAutoTargets] = useState<[string, string]>(['2.00', '3.00']);
  const [showSecondSlot, setShowSecondSlot] = useState(true);
  const [busySlot, setBusySlot] = useState<number | null>(null);

  // SCRIPT overlay
  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [scriptOutcome, setScriptOutcome] = useState<ScriptOutcome | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 640, h: 280, dpr: 1 });
  const anchorRef = useRef<FlightAnchor | null>(null);
  const multiplierElRef = useRef<HTMLDivElement | null>(null);
  const countdownElRef = useRef<HTMLDivElement | null>(null);
  const cashoutLabelRefs = useRef<[HTMLSpanElement | null, HTMLSpanElement | null]>([null, null]);
  const userBetsRef = useRef<CrashApiState['userBets']>([]);
  const prevPhaseRef = useRef<string>('');
  const particlesRef = useRef<Particle[]>([]);
  const explosionPosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastBalanceSyncRef = useRef<string>('');
  const lastUiKeyRef = useRef<string>('');
  const shakeTimerRef = useRef<number | null>(null);

  userBetsRef.current = state?.userBets || [];

  const spawnExplosion = () => {
    const { w, h } = sizeRef.current;
    const pos = explosionPosRef.current
      ? { ...explosionPosRef.current, time: performance.now() }
      : { x: w * 0.65, y: h * 0.34, time: performance.now() };
    explosionPosRef.current = pos;

    const particles: Particle[] = [];
    const fireColors = ['#fef08a', '#fbbf24', '#f97316', '#ef4444'];
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 175;
      particles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.5,
        size: 3 + Math.random() * 6,
        color: fireColors[i % fireColors.length],
        kind: i % 3 === 0 ? 'spark' : 'fire',
      });
    }
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 15 + Math.random() * 65;
      particles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 18,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.7,
        size: 9 + Math.random() * 14,
        color: i % 2 === 0 ? '#334155' : '#64748b',
        kind: 'smoke',
      });
    }
    particlesRef.current = particles;
  };

  // Authoritative server sync with in-flight guard & zero overlapping requests
  useEffect(() => {
    let alive = true;
    let inFlight = false;
    let timerId = 0;
    let lastRound = -1;

    const poll = async () => {
      if (!alive || inFlight) return;
      inFlight = true;
      try {
        const data = await apiRequest<CrashApiState>('/api/games/crash/state');
        if (!alive) return;

        // Ignore stale out-of-order responses
        if (data.roundNumber < lastRound) return;
        lastRound = data.roundNumber;

        const now = performance.now();
        anchorRef.current = {
          phase: data.phase,
          roundNumber: data.roundNumber,
          elapsedMs: data.elapsedMs,
          countdownRemainingMs: data.countdownRemainingMs,
          crashPoint: data.crashPoint,
          receivedAt: now,
        };

        const prev = prevPhaseRef.current;
        if (prev === 'flying' && data.phase === 'crashed') {
          sfx.crashBoom();
          setShaking(true);
          if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
          shakeTimerRef.current = window.setTimeout(() => setShaking(false), 520);
          spawnExplosion();
          if (user) onBalanceChange();
        }
        prevPhaseRef.current = data.phase;

        const betKey = data.userBets
          .map((b) => `${b.slot}:${b.amount}:${b.cashedOut}:${b.payout}`)
          .join('|');
        if (user && betKey !== lastBalanceSyncRef.current) {
          lastBalanceSyncRef.current = betKey;
          onBalanceChange();
        }

        // Only re-render React when discrete UI fields change (not every multiplier tick!)
        const uiKey = [
          data.roundNumber,
          data.phase,
          betKey,
          data.history[0]?.roundCode || '',
          data.stats.totalBettors,
          data.stats.totalWinAmount,
          data.scriptEnabled ? 1 : 0,
        ].join('#');

        if (uiKey !== lastUiKeyRef.current) {
          lastUiKeyRef.current = uiKey;
          setState(data);
        }
      } catch {
        // silent backoff retry on next tick
      } finally {
        inFlight = false;
        if (alive) {
          // Slightly slower polling during flight since local interpolation runs smoothly at 60fps
          const nextDelay = anchorRef.current?.phase === 'flying' ? 500 : 650;
          timerId = window.setTimeout(poll, nextDelay);
        }
      }
    };

    poll();
    return () => {
      alive = false;
      window.clearTimeout(timerId);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Build cached static backdrop canvas on mount & resize (zero static redraw overhead per frame)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const backdrop = document.createElement('canvas');
    backdropRef.current = backdrop;

    const rebuildBackdrop = (w: number, h: number, dpr: number) => {
      backdrop.width = Math.max(1, Math.round(w * dpr));
      backdrop.height = Math.max(1, Math.round(h * dpr));
      const bctx = backdrop.getContext('2d');
      if (!bctx) return;
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep night mountain sky gradient
      const sky = bctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0b1630');
      sky.addColorStop(0.58, '#15254d');
      sky.addColorStop(1, '#1e2e5a');
      bctx.fillStyle = sky;
      bctx.fillRect(0, 0, w, h);

      // Subtle dashed grid lines
      bctx.strokeStyle = 'rgba(255,255,255,0.075)';
      bctx.lineWidth = 1;
      bctx.setLineDash([4, 7]);
      for (let i = 1; i <= 5; i++) {
        const y = (h - 30) * (i / 6);
        bctx.beginPath();
        bctx.moveTo(24, y);
        bctx.lineTo(w - 14, y);
        bctx.stroke();
      }
      bctx.setLineDash([]);

      // Back mountain ridge
      bctx.fillStyle = '#18264e';
      bctx.beginPath();
      bctx.moveTo(0, h - 20);
      bctx.lineTo(w * 0.14, h * 0.56);
      bctx.lineTo(w * 0.28, h * 0.72);
      bctx.lineTo(w * 0.45, h * 0.48);
      bctx.lineTo(w * 0.62, h * 0.68);
      bctx.lineTo(w * 0.79, h * 0.44);
      bctx.lineTo(w, h * 0.62);
      bctx.lineTo(w, h);
      bctx.lineTo(0, h);
      bctx.closePath();
      bctx.fill();

      // Foreground darker ridge for depth
      bctx.fillStyle = '#111d3f';
      bctx.beginPath();
      bctx.moveTo(0, h);
      bctx.lineTo(0, h * 0.78);
      bctx.lineTo(w * 0.2, h * 0.68);
      bctx.lineTo(w * 0.38, h * 0.82);
      bctx.lineTo(w * 0.58, h * 0.64);
      bctx.lineTo(w * 0.82, h * 0.78);
      bctx.lineTo(w, h * 0.69);
      bctx.lineTo(w, h);
      bctx.closePath();
      bctx.fill();

      // Axis dots & subtle multiplier scale labels on the left
      bctx.fillStyle = 'rgba(255,255,255,0.34)';
      const yLabels = ['10x', '5x', '3x', '2x', '1.5x', '1x'];
      bctx.font = '700 10px "Chakra Petch", sans-serif';
      bctx.textAlign = 'left';
      bctx.textBaseline = 'middle';
      for (let i = 0; i < 6; i++) {
        const y = 22 + ((h - 52) / 5) * i;
        bctx.fillStyle = 'rgba(255,255,255,0.34)';
        bctx.beginPath();
        bctx.arc(10, y, 2, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = 'rgba(186,230,253,0.42)';
        bctx.fillText(yLabels[i], 17, y);
      }
      bctx.fillStyle = 'rgba(255,255,255,0.34)';
      for (let i = 0; i < 6; i++) {
        bctx.beginPath();
        bctx.arc(46 + ((w - 78) / 5) * i, h - 12, 2.2, 0, Math.PI * 2);
        bctx.fill();
      }
    };

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 640));
      const h = Math.max(180, Math.round(rect.height || 280));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (sizeRef.current.w !== w || sizeRef.current.h !== h || sizeRef.current.dpr !== dpr) {
        sizeRef.current = { w, h, dpr };
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        rebuildBackdrop(w, h, dpr);
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);

    let rafId = 0;
    let lastTs = performance.now();
    let lastTextMult = '';
    let lastTextCd = '';

    const render = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const { w, h, dpr } = sizeRef.current;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (backdropRef.current) {
        ctx.drawImage(backdropRef.current, 0, 0);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Lightweight twinkling stars
      ctx.fillStyle = '#e0f2fe';
      for (let i = 0; i < STARS.length; i++) {
        const s = STARS[i];
        ctx.globalAlpha = 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(ts * 0.002 + s.phase));
        ctx.beginPath();
        ctx.arc(s.rx * w, s.ry * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const anchor = anchorRef.current;
      if (anchor?.phase === 'betting') {
        const remMs = Math.max(0, anchor.countdownRemainingMs - (ts - anchor.receivedAt));
        const cdStr = `${Math.ceil(remMs / 1000)}s`;
        if (cdStr !== lastTextCd && countdownElRef.current) {
          countdownElRef.current.textContent = cdStr;
          lastTextCd = cdStr;
        }
        // Crisp runway glow pad + waiting airplane ready for takeoff
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.beginPath();
        ctx.ellipse(72, h - 29, 44, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(72, h - 46 + Math.sin(ts * 0.005) * 2.2);
        ctx.rotate(-0.08);
        drawBiplane(ctx, ts, 1.18, false);
        ctx.restore();
      } else if (anchor?.phase === 'flying') {
        const elapsedSec = Math.max(0, (anchor.elapsedMs + (ts - anchor.receivedAt)) / 1000);
        const liveMult = calculateCrashMultiplierAtTime(elapsedSec);
        const clampedMult =
          anchor.crashPoint !== null ? Math.min(liveMult, anchor.crashPoint) : liveMult;

        // Smooth DOM text update without triggering React re-renders
        const multStr = `${clampedMult.toFixed(2)}x`;
        if (multStr !== lastTextMult && multiplierElRef.current) {
          multiplierElRef.current.textContent = multStr;
          lastTextMult = multStr;
        }

        // Update active cashout button payouts smoothly
        const bets = userBetsRef.current;
        for (let i = 0; i < bets.length; i++) {
          const b = bets[i];
          const el = cashoutLabelRefs.current[b.slot];
          if (el && !b.cashedOut) {
            el.textContent = `سحب ${formatEgp(b.amount * clampedMult)} ج.م`;
          }
        }

        const progress = Math.min(1, Math.log(Math.max(1, clampedMult)) / 2.65);
        const startX = 32;
        const startY = h - 32;
        const endX = startX + (w - 115) * Math.max(0.08, progress);
        const endY = startY - (h - 92) * Math.pow(Math.max(0.05, progress), 0.78);
        const cpX = startX + (endX - startX) * 0.56;
        const cpY = startY;
        explosionPosRef.current = { x: endX, y: endY, time: 0 };

        // Area under curve
        const areaGrad = ctx.createLinearGradient(0, endY, 0, startY);
        areaGrad.addColorStop(0, 'rgba(249, 115, 22, 0.36)');
        areaGrad.addColorStop(1, 'rgba(249, 115, 22, 0.02)');
        ctx.fillStyle = areaGrad;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(cpX, cpY, endX, endY);
        ctx.lineTo(endX, startY);
        ctx.closePath();
        ctx.fill();

        // Fast layered trail glow (zero expensive shadowBlur!)
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.28)';
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(cpX, cpY, endX, endY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(cpX, cpY, endX, endY);
        ctx.stroke();

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(cpX, cpY, endX, endY);
        ctx.stroke();

        // Golden propeller airplane smoothly angled with subtle pitch bob
        const angle = -0.2 - progress * 0.3 + Math.sin(ts * 0.012) * 0.018;
        ctx.save();
        ctx.translate(endX, endY);
        ctx.rotate(angle);
        drawBiplane(ctx, ts, 1.24, true);
        ctx.restore();
      } else if (anchor?.phase === 'crashed' && explosionPosRef.current) {
        const exp = explosionPosRef.current;
        const age = (ts - exp.time) / 1000;
        if (age < 1.15) {
          ctx.strokeStyle = `rgba(251,191,36,${Math.max(0, 1 - age * 1.1)})`;
          ctx.lineWidth = Math.max(1, 6.5 * (1 - age));
          ctx.beginPath();
          ctx.arc(exp.x, exp.y, 14 + age * 110, 0, Math.PI * 2);
          ctx.stroke();

          if (age < 0.42) {
            const flash = ctx.createRadialGradient(exp.x, exp.y, 2, exp.x, exp.y, 58 * (1 + age));
            flash.addColorStop(0, `rgba(255,255,255,${Math.max(0, 1 - age * 2.3)})`);
            flash.addColorStop(0.45, `rgba(249,115,22,${Math.max(0, 0.88 - age * 2)})`);
            flash.addColorStop(1, 'rgba(239,68,68,0)');
            ctx.fillStyle = flash;
            ctx.beginPath();
            ctx.arc(exp.x, exp.y, 64 * (1 + age), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Advance explosion particles cleanly
      if (particlesRef.current.length > 0) {
        const alive: Particle[] = [];
        for (let i = 0; i < particlesRef.current.length; i++) {
          const p = particlesRef.current[i];
          p.life += dt;
          if (p.life >= p.maxLife) continue;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind !== 'smoke') p.vy += 120 * dt;
          const alpha = Math.max(0, 1 - p.life / p.maxLife);
          ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.48 : alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(
            p.x,
            p.y,
            p.size * (p.kind === 'smoke' ? 1 + p.life * 1.15 : 1 - (p.life / p.maxLife) * 0.4),
            0,
            Math.PI * 2
          );
          ctx.fill();
          alive.push(p);
        }
        ctx.globalAlpha = 1;
        particlesRef.current = alive;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const fetchScript = async () => {
    setScriptLoading(true);
    setScriptError('');
    try {
      const res = await apiRequest<{ outcome: ScriptOutcome }>('/api/games/crash/script');
      setScriptOutcome(res.outcome);
    } catch (err) {
      setScriptError((err as Error).message);
    } finally {
      setScriptLoading(false);
    }
  };

  const handleOpenScript = () => {
    setScriptOpen(true);
    fetchScript();
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const handlePlaceBet = async (slot: 0 | 1) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const amt = Number(betAmounts[slot]);
    if (!Number.isFinite(amt) || amt < 1) {
      onNotify('error', 'الحد الأدنى للرهان هو 1 ج.م.');
      return;
    }
    if (user.balance < amt) {
      onNotify('error', 'رصيدك غير كافٍ. قم بالإيداع للمتابعة.');
      return;
    }
    setBusySlot(slot);
    try {
      await apiRequest('/api/games/crash/bet', {
        method: 'POST',
        body: JSON.stringify({
          slot,
          amount: amt,
          autoCashout: autoEnabled[slot] ? Number(autoTargets[slot]) : null,
        }),
      });
      sfx.click();
      onBalanceChange();
      onNotify('success', `تم تسجيل رهان ${formatEgp(amt)} ج.م.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusySlot(null);
    }
  };

  const handleCashout = async (slot: 0 | 1) => {
    setBusySlot(slot);
    try {
      const res = await apiRequest<{ payout: number; multiplier: number }>(
        '/api/games/crash/cashout',
        {
          method: 'POST',
          body: JSON.stringify({ slot }),
        }
      );
      sfx.cashout();
      onBalanceChange();
      onNotify(
        'success',
        `تم السحب عند x${res.multiplier.toFixed(2)} بربح ${formatEgp(res.payout)} ج.م!`
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusySlot(null);
    }
  };

  const isScriptAllowed = state ? state.scriptEnabled : scriptEnabled;
  const countdownSec = state ? Math.ceil(state.countdownRemainingMs / 1000) : 0;

  return (
    <div className="min-h-[100dvh] bg-[#0f1733] text-white pb-24 lg:pb-10">
      {/* Sticky Game Top Bar so SCRIPT stays always crisp & accessible */}
      <div className="sticky top-0 z-20 bg-white text-[#0c2d52] border-b border-[#d8e3f0]">
        <div className="max-w-5xl mx-auto px-3 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة للألعاب"
              className="w-9 h-9 rounded-xl bg-[#eef3f9] hover:bg-[#e1eaf4] flex items-center justify-center shrink-0"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <span className="font-black text-base truncate" dir="ltr">
              Crash
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isScriptAllowed && <ScriptButton onClick={handleOpenScript} variant="light" />}

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="w-9 h-9 rounded-xl bg-[#eef3f9] hover:bg-[#e1eaf4] flex items-center justify-center text-[#0e3c6e]"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={user ? onOpenDeposit : onOpenAuth}
              className="flex items-center gap-1.5 bg-[#eef3f9] px-2.5 h-9 rounded-xl text-xs font-extrabold tabular"
            >
              <span className="w-5 h-5 rounded-md bg-[#31b854] text-white flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span>{user ? `${formatEgp(user.balance)} ج.م` : 'دخول'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-3 pt-3 space-y-3">
        {/* Top orange/outlined tabs */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`h-10 rounded-full text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'history'
                ? 'bg-gradient-to-l from-[#e1554c] to-[#f28a2e] text-white shadow'
                : 'border border-[#e6732d] text-[#f29d4b]'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>السجل</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`h-10 rounded-full text-sm font-extrabold transition-all ${
              activeTab === 'rules'
                ? 'bg-gradient-to-l from-[#e1554c] to-[#f28a2e] text-white shadow'
                : 'border border-[#e6732d] text-[#f29d4b]'
            }`}
          >
            الأحكام والشروط
          </button>
        </div>

        {/* Recent crash multipliers bar */}
        {activeTab === 'history' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" dir="ltr">
            {(state?.history || []).slice(0, 14).map((h, i) => (
              <span
                key={`${h.roundCode}-${i}`}
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold tabular shrink-0 ${
                  h.crashPoint >= 5
                    ? 'bg-[#f59e0b]/20 text-[#fbbf24] border border-[#f59e0b]/45'
                    : h.crashPoint >= 2
                    ? 'bg-[#10b981]/20 text-[#34d399] border border-[#10b981]/45'
                    : 'bg-[#ef4444]/20 text-[#fca5a5] border border-[#ef4444]/45'
                }`}
              >
                {h.crashPoint.toFixed(2)}x
              </span>
            ))}
          </div>
        ) : (
          <div className="bg-[#182346] border border-[#2c3c6b] rounded-xl p-3 text-xs text-white/85 leading-relaxed">
            راقب ارتفاع الطائرة واسحب ربحك قبل لحظة الانفجار. يمكنك مشاهدة الجولات بشكل طبيعي حتى
            لو كان رصيدك 0 دون أي خصم أو إيداع.
          </div>
        )}

        {/* Flight Canvas Stage */}
        <div
          className={`relative rounded-2xl overflow-hidden border border-[#283a69] shadow-xl bg-[#0b1630] ${
            shaking ? 'animate-crash-shake' : ''
          }`}
        >
          <canvas
            ref={canvasRef}
            data-testid="crash-canvas"
            className="w-full h-[250px] sm:h-[325px] block"
          />

          {/* Live Overlay Readout (updated directly via refs for zero-lag 60fps smoothness) */}
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
            {state?.phase === 'betting' && (
              <div className="text-center">
                <p className="text-xs sm:text-sm font-bold text-[#93c5fd] mb-1">
                  الجولة القادمة تبدأ خلال
                </p>
                <div
                  ref={countdownElRef}
                  className="text-5xl sm:text-6xl font-black text-white tabular drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)]"
                  style={{ fontFamily: '"Chakra Petch", sans-serif' }}
                >
                  {countdownSec}s
                </div>
                {(!user || user.balance === 0) && (
                  <p className="text-[11px] font-bold text-[#fbbf24] mt-2">
                    وضع المشاهدة مفتوح بدون رصيد
                  </p>
                )}
              </div>
            )}

            {state?.phase === 'flying' && (
              <div
                ref={multiplierElRef}
                data-testid="crash-multiplier"
                className="text-5xl sm:text-7xl font-black text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.7)] tabular"
                style={{ fontFamily: '"Chakra Petch", sans-serif' }}
                dir="ltr"
              >
                {state.currentMultiplier.toFixed(2)}x
              </div>
            )}

            {state?.phase === 'crashed' && (
              <div className="text-center">
                <p className="text-sm sm:text-base font-extrabold text-[#fca5a5] mb-1">
                  انفجرت الطائرة!
                </p>
                <div
                  data-testid="crash-multiplier"
                  className="text-5xl sm:text-7xl font-black text-[#ef4444] drop-shadow-[0_4px_20px_rgba(239,68,68,0.55)] tabular"
                  style={{ fontFamily: '"Chakra Petch", sans-serif' }}
                  dir="ltr"
                >
                  {(state.crashPoint ?? state.currentMultiplier).toFixed(2)}x
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bet Panels (2 Slots) */}
        <div className="space-y-2.5">
          {([0, 1] as const).map((slot) => {
            if (slot === 1 && !showSecondSlot) return null;
            const myBet = state?.userBets.find((b) => b.slot === slot);
            const canCashout = state?.phase === 'flying' && myBet && !myBet.cashedOut;
            const canBet = state?.phase === 'betting' && !myBet;

            return (
              <div
                key={slot}
                className="bg-[#182346] border border-[#2a3b6a] rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    {slot === 1 && (
                      <button
                        type="button"
                        onClick={() => setShowSecondSlot(false)}
                        aria-label="إخفاء خانة الرهان الثانية"
                        className="w-8 h-8 rounded-lg bg-[#273664] hover:bg-[#344880] flex items-center justify-center shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setAutoEnabled((prev) =>
                          slot === 0 ? [!prev[0], prev[1]] : [prev[0], !prev[1]]
                        )
                      }
                      className={`flex-1 h-9 rounded-lg text-xs font-extrabold border transition-colors ${
                        autoEnabled[slot]
                          ? 'border-[#f28a2e] bg-[#f28a2e]/20 text-[#fbbf24]'
                          : 'border-[#e6732d] text-[#f29d4b] hover:bg-[#f28a2e]/10'
                      }`}
                    >
                      {autoEnabled[slot]
                        ? `سحب تلقائي عند x${autoTargets[slot]}`
                        : 'تمكين التشغيل التلقائي'}
                    </button>
                    {autoEnabled[slot] && (
                      <input
                        type="number"
                        step="0.1"
                        min="1.1"
                        value={autoTargets[slot]}
                        onChange={(e) =>
                          setAutoTargets((prev) =>
                            slot === 0 ? [e.target.value, prev[1]] : [prev[0], e.target.value]
                          )
                        }
                        aria-label="معامل السحب التلقائي"
                        className="w-16 h-9 px-2 rounded-lg bg-[#0f1733] border border-[#e6732d] text-xs font-bold text-center tabular"
                      />
                    )}
                  </div>

                  {canCashout ? (
                    <button
                      type="button"
                      disabled={busySlot === slot}
                      onClick={() => handleCashout(slot)}
                      className="h-14 rounded-xl bg-gradient-to-b from-[#34d399] to-[#16a34a] hover:brightness-105 text-white font-black text-base shadow-lg transition-transform active:scale-[0.98]"
                    >
                      <span
                        ref={(el) => {
                          cashoutLabelRefs.current[slot] = el;
                        }}
                        className="tabular"
                      >
                        سحب {formatEgp(myBet.amount * (state?.currentMultiplier || 1))} ج.م
                      </span>
                    </button>
                  ) : myBet?.cashedOut ? (
                    <div className="h-14 rounded-xl bg-[#065f46] border border-[#10b981] flex items-center justify-center text-sm font-extrabold text-[#a7f3d0] tabular">
                      تم السحب x{myBet.cashoutMultiplier.toFixed(2)} (+{formatEgp(myBet.payout)} ج.م)
                    </div>
                  ) : myBet ? (
                    <div className="h-14 rounded-xl bg-[#273664] border border-[#3d5291] flex items-center justify-center text-sm font-extrabold text-[#93c5fd] tabular">
                      رهانك النشط: {formatEgp(myBet.amount)} ج.م
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canBet || busySlot === slot}
                      onClick={() => handlePlaceBet(slot)}
                      className={`h-14 rounded-xl font-black text-base transition-all ${
                        canBet
                          ? 'bg-gradient-to-l from-[#c95328] to-[#e67a2e] hover:brightness-110 active:scale-[0.98] text-white shadow'
                          : 'bg-[#6c4437]/70 text-white/60 cursor-not-allowed'
                      }`}
                    >
                      {!user
                        ? 'وضع الرهان (دخول)'
                        : state?.phase === 'betting'
                        ? 'وضع الرهان'
                        : 'انتظر الجولة القادمة'}
                    </button>
                  )}
                </div>

                {/* Amount Input + Quick Presets */}
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={betAmounts[slot]}
                      onChange={(e) =>
                        setBetAmounts((prev) =>
                          slot === 0 ? [e.target.value, prev[1]] : [prev[0], e.target.value]
                        )
                      }
                      aria-label={`مبلغ الرهان للخانة ${slot + 1}`}
                      className="w-full h-9 px-3 pl-9 rounded-lg bg-[#74829c] text-white placeholder-white/70 font-black text-sm tabular focus:outline-none focus:ring-2 focus:ring-[#f28a2e]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBetAmounts((prev) => (slot === 0 ? ['20', prev[1]] : [prev[0], '20']))
                      }
                      aria-label="إعادة تعيين المبلغ"
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {QUICK_BETS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() =>
                          setBetAmounts((prev) =>
                            slot === 0 ? [String(q), prev[1]] : [prev[0], String(q)]
                          )
                        }
                        className={`h-8 rounded-lg text-xs font-extrabold tabular transition-colors ${
                          Number(betAmounts[slot]) === q
                            ? 'bg-[#e67a2e] text-white shadow-sm'
                            : 'bg-[#23325f] hover:bg-[#314580] text-white'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}

          {!showSecondSlot && (
            <button
              type="button"
              onClick={() => setShowSecondSlot(true)}
              className="w-full h-11 rounded-xl bg-[#273664] hover:bg-[#334680] text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة رهان</span>
            </button>
          )}
        </div>

        {/* Orange Summary Strip */}
        <div className="rounded-xl overflow-hidden bg-[#182346] border border-[#2a3b6a]">
          <div className="grid grid-cols-3 bg-gradient-to-l from-[#e1554c] to-[#f28a2e] text-white py-2.5 px-2 text-center">
            <div>
              <p className="text-[11px] font-bold opacity-90">عدد الرهانات</p>
              <p className="text-sm sm:text-base font-black flex items-center justify-center gap-1 tabular">
                <Users className="w-4 h-4" />
                <span>{state?.stats.totalBettors ?? 0}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold opacity-90">مجموع الرهانات</p>
              <p className="text-sm sm:text-base font-black flex items-center justify-center gap-1 tabular">
                <Coins className="w-4 h-4" />
                <span>{formatEgp(state?.stats.totalBetsAmount ?? 0)}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold opacity-90">مجموع الربح</p>
              <p className="text-sm sm:text-base font-black flex items-center justify-center gap-1 tabular">
                <Briefcase className="w-4 h-4" />
                <span>{formatEgp(state?.stats.totalWinAmount ?? 0)}</span>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center">
              <thead>
                <tr className="text-white/60 border-b border-[#253563]">
                  <th className="py-2 font-bold">اسم المستخدم</th>
                  <th className="py-2 font-bold">الفرص</th>
                  <th className="py-2 font-bold">الرهان</th>
                  <th className="py-2 font-bold">الأرباح</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#212f57] tabular">
                {(state?.bettors || []).map((b, idx) => (
                  <tr key={idx} className={b.isUser ? 'bg-[#31b854]/15 font-extrabold' : ''}>
                    <td className="py-2 text-white/90" dir="ltr">
                      {b.username}
                    </td>
                    <td
                      className={`py-2 font-bold ${b.odds > 0 ? 'text-[#34d399]' : 'text-white/60'}`}
                      dir="ltr"
                    >
                      x{b.odds > 0 ? b.odds.toFixed(2) : '0'}
                    </td>
                    <td className="py-2 text-white/90">{formatEgp(b.bet)} EGP</td>
                    <td
                      className={`py-2 font-bold ${b.win > 0 ? 'text-[#34d399]' : 'text-white/60'}`}
                    >
                      {formatEgp(b.win)} EGP
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ScriptModal
        open={scriptOpen}
        gameTitle="Crash"
        outcome={scriptOutcome}
        loading={scriptLoading}
        error={scriptError}
        onRefresh={fetchScript}
        onClose={() => setScriptOpen(false)}
      />
    </div>
  );
}

function drawBiplane(
  ctx: CanvasRenderingContext2D,
  ts: number,
  scale = 1.18,
  inFlight = true
): void {
  ctx.save();
  ctx.scale(scale, scale);

  const pulse = 0.9 + Math.sin(ts * 0.03) * 0.1;

  // Soft warm coral-gold ambient aura matching the Crash cover artwork (zero shadowBlur)
  const aura = ctx.createRadialGradient(0, -1, 4, 0, -1, inFlight ? 34 : 26);
  aura.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
  aura.addColorStop(0.5, 'rgba(249, 115, 22, 0.22)');
  aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -1, inFlight ? 34 : 26, 0, Math.PI * 2);
  ctx.fill();

  // Luminous white-gold contrail flare emerging from tail while flying
  if (inFlight) {
    const flareLen = 28 * pulse;
    const tailGlow = ctx.createRadialGradient(-24, 2, 1, -24, 2, 16 * pulse);
    tailGlow.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    tailGlow.addColorStop(0.45, 'rgba(254, 240, 138, 0.65)');
    tailGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = tailGlow;
    ctx.beginPath();
    ctx.arc(-24, 2, 16 * pulse, 0, Math.PI * 2);
    ctx.fill();

    const trailGrad = ctx.createLinearGradient(-22, 2, -22 - flareLen, 2);
    trailGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    trailGrad.addColorStop(0.45, 'rgba(254, 240, 138, 0.7)');
    trailGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = trailGrad;
    ctx.beginPath();
    ctx.moveTo(-20, -2.5);
    ctx.quadraticCurveTo(-22 - flareLen * 0.55, -1, -24 - flareLen, 2.2);
    ctx.quadraticCurveTo(-22 - flareLen * 0.55, 5.2, -20, 6.2);
    ctx.closePath();
    ctx.fill();
  }

  // Horizontal stabilizer wing behind tail
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, 2);
  ctx.quadraticCurveTo(-26, 3.5, -28.5, 6.8);
  ctx.quadraticCurveTo(-25, 8.2, -16, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Chunky rounded vertical tail fin with subtle cream stripes matching cover image
  const finGrad = ctx.createLinearGradient(-25, -15, -14, 2);
  finGrad.addColorStop(0, '#fef08a');
  finGrad.addColorStop(0.55, '#facc15');
  finGrad.addColorStop(1, '#d97706');
  ctx.fillStyle = finGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(-23.5, 1.5);
  ctx.lineTo(-26, -10.5);
  ctx.quadraticCurveTo(-26, -14.2, -22, -14.5);
  ctx.quadraticCurveTo(-17.5, -14.5, -14.5, -9.5);
  ctx.lineTo(-10.5, -1.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Light rib stripes on tail fin
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-24, -10.2);
  ctx.lineTo(-15.5, -10.8);
  ctx.moveTo(-24.2, -6.5);
  ctx.lineTo(-14.2, -7.2);
  ctx.moveTo(-23.6, -2.8);
  ctx.lineTo(-13.4, -3.5);
  ctx.stroke();

  // Subtle back wing tip peeking behind cockpit
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(4, -5.5);
  ctx.quadraticCurveTo(-2, -11, -5.5, -10);
  ctx.quadraticCurveTo(-6, -7.5, -1, -4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Small rounded wheel fairing / landing gear bump tucked under front belly
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(9.5, 11.2, 4.4, 2.9, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.ellipse(9.2, 10.6, 2.8, 1.5, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Chunky rounded vintage golden-yellow fuselage
  const bodyGrad = ctx.createLinearGradient(0, -10, 0, 12);
  bodyGrad.addColorStop(0, '#fef08a');
  bodyGrad.addColorStop(0.35, '#facc15');
  bodyGrad.addColorStop(0.75, '#f59e0b');
  bodyGrad.addColorStop(1, '#c2410c');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-24, 1.2);
  ctx.bezierCurveTo(-14, -4.5, -2, -7.5, 13, -8);
  ctx.quadraticCurveTo(16.5, -8, 17, -4.5);
  ctx.lineTo(17, 7);
  ctx.quadraticCurveTo(16.5, 10, 12, 10.2);
  ctx.bezierCurveTo(-1, 10.5, -15, 8.2, -24, 5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle sunny top-spine sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-2, -3.6, 11, 1.6, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Raised domed cockpit canopy matching the rounded glass bubble in cover artwork
  const canopyGrad = ctx.createLinearGradient(-4, -15, 6, -4);
  canopyGrad.addColorStop(0, '#fef9c3');
  canopyGrad.addColorStop(0.55, '#fde047');
  canopyGrad.addColorStop(1, '#eab308');
  ctx.fillStyle = canopyGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-8.5, -4.8);
  ctx.bezierCurveTo(-6.5, -14.2, 6.5, -14.5, 9.5, -7.2);
  ctx.quadraticCurveTo(2, -4.5, -8.5, -4.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Canopy window frame divider lines & soft glass reflection
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(0.2, -12.6);
  ctx.quadraticCurveTo(1.2, -8.5, 0.4, -5.3);
  ctx.moveTo(-4.4, -10.8);
  ctx.quadraticCurveTo(-3.2, -8, -4.0, -5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(3.6, -10.2, 2.8, 1.15, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Warm orange-red radial engine cowling at the front nose
  const cowlGrad = ctx.createLinearGradient(12, -8.5, 12, 10);
  cowlGrad.addColorStop(0, '#fdba74');
  cowlGrad.addColorStop(0.32, '#f97316');
  cowlGrad.addColorStop(0.75, '#ea580c');
  cowlGrad.addColorStop(1, '#9a3412');
  ctx.fillStyle = cowlGrad;
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(11.5, -8.2);
  ctx.quadraticCurveTo(18.5, -8.5, 20.5, -4.5);
  ctx.quadraticCurveTo(21.6, 1, 20.2, 6.8);
  ctx.quadraticCurveTo(18, 10.2, 11.5, 10.1);
  ctx.quadraticCurveTo(13, 1, 11.5, -8.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle vertical cooling rib lines on engine cowling
  ctx.strokeStyle = 'rgba(124, 45, 18, 0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(15.2, -6.5);
  ctx.quadraticCurveTo(16.2, 1, 15.1, 8.3);
  ctx.stroke();

  // Foreground stubby rounded golden wing sloping cleanly downward
  const wingGrad = ctx.createLinearGradient(0, 1, -10, 13);
  wingGrad.addColorStop(0, '#fef08a');
  wingGrad.addColorStop(0.5, '#facc15');
  wingGrad.addColorStop(1, '#d97706');
  ctx.fillStyle = wingGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(8, 2.2);
  ctx.quadraticCurveTo(9, 7, 3.5, 8.5);
  ctx.lineTo(-10.5, 11.6);
  ctx.quadraticCurveTo(-15.5, 12.2, -16.5, 9.2);
  ctx.quadraticCurveTo(-17, 6.5, -12, 4.2);
  ctx.lineTo(1.5, 1.5);
  ctx.quadraticCurveTo(6.5, 0.8, 8, 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Soft highlight along wing leading edge
  ctx.fillStyle = 'rgba(255, 251, 235, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-2.5, 4.2, 7.5, 1.2, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // Spinning golden-cream propeller blur disc (when flying)
  if (inFlight) {
    ctx.fillStyle = 'rgba(254, 249, 195, 0.24)';
    ctx.beginPath();
    ctx.ellipse(22.2, 1, 2.2, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spinning two-blade wooden-cream propeller
  const bladeLen = inFlight ? 12 + Math.sin(ts * 0.055) * 4.5 : 13.5;
  const bladeTilt = inFlight ? 0.14 + Math.cos(ts * 0.055) * 0.08 : -0.18;
  ctx.save();
  ctx.translate(22, 1);
  ctx.rotate(bladeTilt);
  ctx.fillStyle = '#fef3c7';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, -bladeLen * 0.55, 2.1, bladeLen * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, bladeLen * 0.55, 2.1, bladeLen * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Pointed golden propeller spinner nose cone
  const spinGrad = ctx.createLinearGradient(20, -3.5, 20, 5.5);
  spinGrad.addColorStop(0, '#fef08a');
  spinGrad.addColorStop(0.55, '#f59e0b');
  spinGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = spinGrad;
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(20, -3.2);
  ctx.quadraticCurveTo(26.8, -0.5, 27.2, 1);
  ctx.quadraticCurveTo(26.8, 2.5, 20, 5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

