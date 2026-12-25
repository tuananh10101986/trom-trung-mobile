import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { ARENA_HEIGHT, ARENA_WIDTH, WALL_THICKNESS } from '../data/levels';
import { buildVisionConePolygon, isPointVisibleInCone, resolveCircleRectCollision } from '../game/visibility';
import { EggTier, GameState, HudSnapshot, LevelConfig, Point } from '../types/game';

interface RuntimeEgg {
  id: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  tier: EggTier;
  points: number;
  collected: boolean;
  banked: boolean;
}

interface RuntimeGuard {
  id: string;
  kind: 'hen' | 'goose';
  x: number;
  y: number;
  facing: number;
  waypoints: Point[];
  waypointIndex: number;
  speed: number;
  visionRange: number;
  visionAngle: number;
  pauseAtWaypoints: number;
  pauseTimer: number;
  state: 'PATROL' | 'SUSPICIOUS' | 'ALERT' | 'STUNNED';
  suspicion: number; // 0..1
  investigateTarget: Point | null;
  investigateTimer: number;
  alertTimer: number;
  stunTimer: number;
  stunMaxDuration: number;
  bobPhase: number;
}

interface RuntimeDog {
  id: string;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  facing: number;
  homeFacing: number;
  hearRadius: number;
  state: 'SLEEPING' | 'ALERT' | 'RETURNING' | 'STUNNED';
  target: Point | null;
  alertTimer: number;
  stunTimer: number;
  stunMaxDuration: number;
  zzzPhase: number;
}

interface RuntimeLantern {
  id: string;
  x: number;
  y: number;
  range: number;
  fov: number;
  startAngle: number;
  sweepSpan: number;
  speed: number;
  angle: number;
  phase: number;
}

interface SoundRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface AfterImage {
  x: number;
  y: number;
  facing: number;
  alpha: number;
  color: string;
}

interface StunWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  hit: boolean;
}

export interface GameActionsRef {
  triggerDash: () => void;
  triggerStun: () => void;
  triggerDecoy: () => void;
  triggerExtractOrDrop: () => void;
  setTouchMove: (dx: number, dy: number) => void;
  setTouchSneak: (sneak: boolean) => void;
  setTouchDashHold: (hold: boolean) => void;
}

interface GameCanvasProps {
  level: LevelConfig;
  gameState: GameState;
  chainDashMode: boolean;
  resetToken: number;
  actionsRef: React.MutableRefObject<GameActionsRef | null>;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLevelComplete: (stats: {
    score: number;
    time: number;
    bankedEggs: number;
    totalEggs: number;
    stars: number;
  }) => void;
  onPlayerCaught: (reason: string) => void;
  onTogglePause: () => void;
}

const PLAYER_RADIUS = 13;
const GUARD_RADIUS = 15;
const HAYSTACK_RADIUS = 29;
const BURROW_RADIUS = 30;
const PORTAL_RADIUS = 22;
const PORTAL_COOLDOWN = 0.85;
const DASH_DURATION = 0.16;
export const MAX_DASH_CHARGES = 3;
export const DASH_CHARGE_RECHARGE = 1.55;
export const SINGLE_DASH_COOLDOWN = 1.65;
const DASH_CHAIN_GAP = 0.055;
const DASH_CHAIN_WINDOW = 0.72;
export const STUN_COOLDOWN = 4.5;
const STUN_RANGE = 92;
const HEN_STUN_DURATION = 4.0;
const GOOSE_STUN_DURATION = 3.2;
const DOG_STUN_DURATION = 3.5;
const PEBBLE_STUN_RADIUS = 38;
const PEBBLE_STUN_DURATION = 2.4;

export const GameCanvas: React.FC<GameCanvasProps> = ({
  level,
  gameState,
  chainDashMode,
  resetToken,
  actionsRef,
  onHudUpdate,
  onLevelComplete,
  onPlayerCaught,
  onTogglePause,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const chainDashModeRef = useRef<boolean>(chainDashMode);
  chainDashModeRef.current = chainDashMode;

  const callbacksRef = useRef({
    onHudUpdate,
    onLevelComplete,
    onPlayerCaught,
    onTogglePause,
  });
  callbacksRef.current = {
    onHudUpdate,
    onLevelComplete,
    onPlayerCaught,
    onTogglePause,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Input state
    const keys = new Set<string>();
    const pointerTarget: { x: number; y: number; active: boolean } = {
      x: level.playerStart.x,
      y: level.playerStart.y,
      active: false,
    };
    const touchState = { dx: 0, dy: 0, sneak: false, dashHold: false };

    // Player state
    const player = {
      x: level.playerStart.x,
      y: level.playerStart.y,
      facing: 0,
      carryingEggId: null as string | null,
      dashTimer: 0,
      dashChainGap: 0,
      dashBufferTimer: 0,
      dashChainWindow: 0,
      dashCharges: chainDashModeRef.current ? MAX_DASH_CHARGES : 1,
      dashRechargeTimer: 0,
      dashCombo: 0,
      stunCooldown: 0,
      portalCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      stepTimer: 0,
      tailPhase: 0,
      isHidden: false,
      isSneaking: false,
    };
    let screenShake = 0;

    let bankedEggs = 0;
    let score = 0;
    let elapsedTime = 0;
    let decoysLeft = level.startingDecoys;
    let levelFinished = false;
    let hudEmitTimer = 0;
    let statusHint = `Hãy trộm ít nhất ${level.requiredEggs} quả trứng rồi quay về hang.`;
    let statusHintTimer = 4.5;

    const eggs: RuntimeEgg[] = level.eggs.map((e) => ({
      ...e,
      originX: e.x,
      originY: e.y,
      collected: false,
      banked: false,
    }));

    const guards: RuntimeGuard[] = level.guards.map((g) => {
      const start = g.waypoints[0];
      const next = g.waypoints[1] ?? start;
      return {
        id: g.id,
        kind: g.kind,
        x: start.x,
        y: start.y,
        facing: Math.atan2(next.y - start.y, next.x - start.x),
        waypoints: g.waypoints,
        waypointIndex: 1 % g.waypoints.length,
        speed: g.speed,
        visionRange: g.visionRange,
        visionAngle: g.visionAngle,
        pauseAtWaypoints: g.pauseAtWaypoints ?? 0.3,
        pauseTimer: 0,
        state: 'PATROL',
        suspicion: 0,
        investigateTarget: null,
        investigateTimer: 0,
        alertTimer: 0,
        stunTimer: 0,
        stunMaxDuration: 1,
        bobPhase: Math.random() * Math.PI * 2,
      };
    });

    const dogs: RuntimeDog[] = level.dogs.map((d) => ({
      id: d.id,
      homeX: d.x,
      homeY: d.y,
      x: d.x,
      y: d.y,
      facing: d.facing,
      homeFacing: d.facing,
      hearRadius: d.hearRadius,
      state: 'SLEEPING',
      target: null,
      alertTimer: 0,
      stunTimer: 0,
      stunMaxDuration: 1,
      zzzPhase: Math.random() * Math.PI * 2,
    }));

    const lanterns: RuntimeLantern[] = level.lanterns.map((l) => ({
      ...l,
      angle: l.startAngle,
      phase: 0,
    }));

    const ripples: SoundRipple[] = [];
    const popups: FloatingPopup[] = [];
    const afterImages: AfterImage[] = [];
    const stunWaves: StunWave[] = [];

    const addPopup = (x: number, y: number, text: string, color: string) => {
      popups.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
    };

    const emitHud = (force = false) => {
      if (!force && hudEmitTimer < 0.08) return;
      hudEmitTimer = 0;
      const carried = eggs.find((e) => e.id === player.carryingEggId) ?? null;
      const atBurrow =
        Math.hypot(player.x - level.burrow.x, player.y - level.burrow.y) <= BURROW_RADIUS + 8;

      let alertLevel: 'CALM' | 'SUSPICIOUS' | 'ALERT' = 'CALM';
      if (
        guards.some((g) => g.state === 'ALERT') ||
        dogs.some((d) => d.state === 'ALERT')
      ) {
        alertLevel = 'ALERT';
      } else if (guards.some((g) => g.state === 'SUSPICIOUS')) {
        alertLevel = 'SUSPICIOUS';
      }

      const stunnedCount =
        guards.filter((g) => g.state === 'STUNNED').length +
        dogs.filter((d) => d.state === 'STUNNED').length;

      const isChain = chainDashModeRef.current;
      const maxCharges = isChain ? MAX_DASH_CHARGES : 1;
      const rechargeDuration = isChain ? DASH_CHARGE_RECHARGE : SINGLE_DASH_COOLDOWN;
      const displayCharges = Math.min(maxCharges, player.dashCharges);

      callbacksRef.current.onHudUpdate({
        bankedEggs,
        totalEggs: eggs.length,
        requiredEggs: level.requiredEggs,
        carryingEgg: carried ? carried.tier : null,
        score,
        elapsedTime,
        decoysLeft,
        dashCharges: displayCharges,
        maxDashCharges: maxCharges,
        dashRechargeRatio:
          displayCharges >= maxCharges
            ? 0
            : Math.max(0, Math.min(1, 1 - player.dashRechargeTimer / rechargeDuration)),
        dashCombo:
          isChain && (player.dashChainWindow > 0 || player.dashTimer > 0) ? player.dashCombo : 0,
        stunCooldownRatio: Math.max(0, Math.min(1, player.stunCooldown / STUN_COOLDOWN)),
        stunnedCount,
        isHidden: player.isHidden,
        isSneaking: player.isSneaking,
        atBurrow,
        alertLevel,
        statusHint: statusHintTimer > 0 ? statusHint : '',
      });
    };

    const completeHeist = () => {
      if (levelFinished) return;
      levelFinished = true;
      soundEngine.playLevelWin();
      const timeBonus = Math.max(0, Math.round((level.parTime - elapsedTime) * 8));
      const finalScore = score + timeBonus;
      let stars = 1;
      if (bankedEggs >= eggs.length && elapsedTime <= level.parTime * 1.15) {
        stars = 3;
      } else if (bankedEggs >= eggs.length || elapsedTime <= level.parTime) {
        stars = 2;
      }
      callbacksRef.current.onLevelComplete({
        score: finalScore,
        time: elapsedTime,
        bankedEggs,
        totalEggs: eggs.length,
        stars,
      });
    };

    const executeDash = () => {
      if (player.dashCharges <= 0) return false;

      let dx = 0;
      let dy = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
      if (dx === 0 && dy === 0 && (Math.abs(touchState.dx) > 0.1 || Math.abs(touchState.dy) > 0.1)) {
        dx = touchState.dx;
        dy = touchState.dy;
      }

      const len = Math.hypot(dx, dy);
      if (len > 0.05) {
        player.dashDirX = dx / len;
        player.dashDirY = dy / len;
      } else {
        player.dashDirX = Math.cos(player.facing);
        player.dashDirY = Math.sin(player.facing);
      }

      const isChain = chainDashModeRef.current;

      if (isChain && player.dashChainWindow > 0) {
        player.dashCombo = Math.min(5, player.dashCombo + 1);
      } else {
        player.dashCombo = 1;
      }

      player.dashCharges = Math.max(0, player.dashCharges - 1);
      player.dashTimer = DASH_DURATION;
      player.dashChainGap = isChain ? DASH_CHAIN_GAP : 0;
      player.dashChainWindow = isChain ? DASH_CHAIN_WINDOW : 0;
      player.dashBufferTimer = 0;

      soundEngine.playDash(player.dashCombo);

      if (isChain && player.dashCombo >= 2) {
        addPopup(
          player.x,
          player.y - 22,
          `Lướt x${player.dashCombo}!`,
          player.dashCombo >= 3 ? '#FDE047' : '#FBBF24'
        );
      }

      ripples.push({
        x: player.x,
        y: player.y,
        radius: 10,
        maxRadius: 92 + (isChain ? player.dashCombo * 12 : 0),
        alpha: 0.72,
        color:
          isChain && player.dashCombo >= 3
            ? 'rgba(253, 224, 71, 0.9)'
            : isChain && player.dashCombo === 2
            ? 'rgba(251, 191, 36, 0.85)'
            : 'rgba(249, 115, 22, 0.78)',
      });
      emitHud(true);
      return true;
    };

    const triggerDash = () => {
      if (gameStateRef.current !== 'PLAYING' || levelFinished) return;
      if (player.dashTimer > 0 || player.dashChainGap > 0) {
        // Buffer rapid taps only when continuous chain dash mode is enabled
        if (chainDashModeRef.current) {
          player.dashBufferTimer = 0.22;
        }
        return;
      }
      executeDash();
    };

    const triggerDecoy = () => {
      if (gameStateRef.current !== 'PLAYING' || levelFinished) return;
      if (decoysLeft <= 0) {
        statusHint = 'Hết đá dụ rồi!';
        statusHintTimer = 2;
        emitHud(true);
        return;
      }
      decoysLeft -= 1;

      let targetX = player.x + Math.cos(player.facing) * 145;
      let targetY = player.y + Math.sin(player.facing) * 145;

      if (pointerTarget.active) {
        const dx = pointerTarget.x - player.x;
        const dy = pointerTarget.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          const clampDist = Math.min(200, dist);
          targetX = player.x + (dx / dist) * clampDist;
          targetY = player.y + (dy / dist) * clampDist;
        }
      }

      targetX = Math.max(WALL_THICKNESS + 16, Math.min(ARENA_WIDTH - WALL_THICKNESS - 16, targetX));
      targetY = Math.max(WALL_THICKNESS + 16, Math.min(ARENA_HEIGHT - WALL_THICKNESS - 16, targetY));

      soundEngine.playDecoyClink();
      ripples.push({
        x: targetX,
        y: targetY,
        radius: 6,
        maxRadius: 190,
        alpha: 0.95,
        color: 'rgba(147, 197, 253, 0.9)',
      });
      addPopup(targetX, targetY - 12, 'Keng!', '#93C5FD');

      const stunnedList: string[] = [];
      for (const g of guards) {
        if (Math.hypot(g.x - targetX, g.y - targetY) <= PEBBLE_STUN_RADIUS) {
          g.state = 'STUNNED';
          g.stunTimer = PEBBLE_STUN_DURATION;
          g.stunMaxDuration = PEBBLE_STUN_DURATION;
          g.suspicion = 0;
          g.investigateTarget = null;
          addPopup(g.x, g.y - 26, 'BỐP! Choáng váng', '#38BDF8');
          stunnedList.push(g.id);
        }
      }
      for (const d of dogs) {
        if (Math.hypot(d.x - targetX, d.y - targetY) <= PEBBLE_STUN_RADIUS) {
          d.state = 'STUNNED';
          d.stunTimer = PEBBLE_STUN_DURATION;
          d.stunMaxDuration = PEBBLE_STUN_DURATION;
          d.target = null;
          addPopup(d.x, d.y - 26, 'BỐP! Choáng váng', '#38BDF8');
          stunnedList.push(d.id);
        }
      }
      if (stunnedList.length > 0) {
        soundEngine.playStun();
        screenShake = 0.16;
        statusHint = 'Trúng đích! Lính canh bị choáng bởi viên đá của bạn.';
        statusHintTimer = 2.6;
        emitHud(true);
        return;
      }

      let attracted = 0;
      for (const g of guards) {
        if (
          g.state !== 'ALERT' &&
          g.state !== 'STUNNED' &&
          Math.hypot(g.x - targetX, g.y - targetY) <= 245
        ) {
          g.state = 'SUSPICIOUS';
          g.suspicion = Math.max(g.suspicion, 0.45);
          g.investigateTarget = { x: targetX, y: targetY };
          g.investigateTimer = 2.8;
          attracted += 1;
        }
      }

      if (attracted > 0) {
        statusHint = 'Viên đá đã đánh lạc hướng một lính canh gần đó!';
        statusHintTimer = 2.4;
      }
      emitHud(true);
    };

    const triggerStun = () => {
      if (gameStateRef.current !== 'PLAYING' || levelFinished) return;
      if (player.stunCooldown > 0) return;

      player.stunCooldown = STUN_COOLDOWN;
      let hitAny = false;

      for (const g of guards) {
        const dist = Math.hypot(g.x - player.x, g.y - player.y);
        if (
          dist <= STUN_RANGE &&
          isPointVisibleInCone(
            player.x,
            player.y,
            0,
            Math.PI * 2,
            STUN_RANGE + 8,
            g.x,
            g.y,
            level.obstacles
          )
        ) {
          const duration = g.kind === 'goose' ? GOOSE_STUN_DURATION : HEN_STUN_DURATION;
          g.state = 'STUNNED';
          g.stunTimer = duration;
          g.stunMaxDuration = duration;
          g.suspicion = 0;
          g.investigateTarget = null;
          hitAny = true;
          addPopup(g.x, g.y - 26, 'CHOÁNG!', '#38BDF8');
        }
      }

      for (const d of dogs) {
        const dist = Math.hypot(d.x - player.x, d.y - player.y);
        if (
          dist <= STUN_RANGE &&
          isPointVisibleInCone(
            player.x,
            player.y,
            0,
            Math.PI * 2,
            STUN_RANGE + 8,
            d.x,
            d.y,
            level.obstacles
          )
        ) {
          d.state = 'STUNNED';
          d.stunTimer = DOG_STUN_DURATION;
          d.stunMaxDuration = DOG_STUN_DURATION;
          d.target = null;
          hitAny = true;
          addPopup(d.x, d.y - 26, 'CHOÁNG!', '#38BDF8');
        }
      }

      stunWaves.push({
        x: player.x,
        y: player.y,
        radius: 14,
        maxRadius: STUN_RANGE,
        alpha: 0.95,
        hit: hitAny,
      });

      if (hitAny) {
        soundEngine.playStun();
        screenShake = 0.2;
        score += 25;
        statusHint = 'Lính canh bị choáng! Lẻn qua trong lúc họ còn hoa mắt.';
        statusHintTimer = 2.6;
      } else {
        soundEngine.playStunMiss();
        statusHint = 'Ở quá xa—lại gần hơn để làm choáng lính canh!';
        statusHintTimer = 2.2;
      }

      emitHud(true);
    };

    const triggerExtractOrDrop = () => {
      if (gameStateRef.current !== 'PLAYING' || levelFinished) return;
      const atBurrow =
        Math.hypot(player.x - level.burrow.x, player.y - level.burrow.y) <= BURROW_RADIUS + 10;
      if (atBurrow && bankedEggs >= level.requiredEggs) {
        completeHeist();
        return;
      }

      if (player.carryingEggId) {
        const carried = eggs.find((e) => e.id === player.carryingEggId);
        if (carried) {
          carried.collected = false;
          carried.x = player.x;
          carried.y = player.y;
          player.carryingEggId = null;
          addPopup(player.x, player.y - 18, 'Đã bỏ trứng', '#CBD5E1');
          emitHud(true);
        }
      }
    };

    actionsRef.current = {
      triggerDash,
      triggerStun,
      triggerDecoy,
      triggerExtractOrDrop,
      setTouchMove: (dx, dy) => {
        touchState.dx = dx;
        touchState.dy = dy;
      },
      setTouchSneak: (sneak) => {
        touchState.sneak = sneak;
      },
      setTouchDashHold: (hold) => {
        touchState.dashHold = hold;
      },
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameStateRef.current === 'PLAYING' || gameStateRef.current === 'PAUSED') {
          e.preventDefault();
          callbacksRef.current.onTogglePause();
          return;
        }
      }
      if (gameStateRef.current !== 'PLAYING') return;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);

      if (e.code === 'Space' && !e.repeat) triggerDash();
      if (e.code === 'KeyF') triggerStun();
      if (e.code === 'KeyQ') triggerDecoy();
      if (e.code === 'KeyE') triggerExtractOrDrop();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = ARENA_WIDTH / rect.width;
      const scaleY = ARENA_HEIGHT / rect.height;
      pointerTarget.x = (e.clientX - rect.left) * scaleX;
      pointerTarget.y = (e.clientY - rect.top) * scaleY;
      pointerTarget.active = true;
    };

    const handleMouseLeave = () => {
      pointerTarget.active = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);

    emitHud(true);

    let lastTime = performance.now();
    let rafId = 0;

    const update = (dt: number) => {
      if (gameStateRef.current !== 'PLAYING' || levelFinished) return;

      elapsedTime += dt;
      hudEmitTimer += dt;
      if (statusHintTimer > 0) statusHintTimer -= dt;

      // 1. Player Movement
      let moveX = 0;
      let moveY = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

      if (moveX === 0 && moveY === 0) {
        moveX = touchState.dx;
        moveY = touchState.dy;
      }

      const inputLen = Math.hypot(moveX, moveY);
      const isMoving = inputLen > 0.05;
      const shiftHeld = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sneak;
      player.isSneaking = shiftHeld;

      const isChainMode = chainDashModeRef.current;
      const maxCharges = isChainMode ? MAX_DASH_CHARGES : 1;
      const rechargeDuration = isChainMode ? DASH_CHARGE_RECHARGE : SINGLE_DASH_COOLDOWN;

      // Sync cleanly if player toggles dash mode mid-level
      if (!isChainMode) {
        if (player.dashCharges > 1) player.dashCharges = 1;
        player.dashBufferTimer = 0;
        player.dashChainGap = 0;
        player.dashChainWindow = 0;
        player.dashCombo = 0;
        touchState.dashHold = false;
      }

      if (player.dashBufferTimer > 0) {
        player.dashBufferTimer = Math.max(0, player.dashBufferTimer - dt);
      }
      if (player.dashTimer <= 0 && player.dashChainGap > 0) {
        player.dashChainGap = Math.max(0, player.dashChainGap - dt);
      }
      if (player.dashTimer <= 0 && player.dashChainWindow > 0) {
        player.dashChainWindow = Math.max(0, player.dashChainWindow - dt);
        if (player.dashChainWindow === 0) {
          player.dashCombo = 0;
        }
      }

      // Recharge dash charges one by one (faster while standing still or sneaking in chain mode)
      if (player.dashCharges < maxCharges) {
        const rechargeSpeed =
          player.dashTimer > 0
            ? 0
            : isChainMode && (!isMoving || shiftHeld)
            ? 1.28
            : 1.0;
        player.dashRechargeTimer += dt * rechargeSpeed;
        if (player.dashRechargeTimer >= rechargeDuration) {
          player.dashRechargeTimer -= rechargeDuration;
          player.dashCharges = Math.min(maxCharges, player.dashCharges + 1);
          if (player.dashCharges === maxCharges) {
            player.dashRechargeTimer = 0;
          }
          emitHud(true);
        }
      } else {
        player.dashRechargeTimer = 0;
      }

      if (player.stunCooldown > 0) {
        player.stunCooldown = Math.max(0, player.stunCooldown - dt);
      }
      if (player.portalCooldown > 0) {
        player.portalCooldown = Math.max(0, player.portalCooldown - dt);
      }
      if (screenShake > 0) {
        screenShake = Math.max(0, screenShake - dt);
      }

      // Continuous auto-chain dash while Space/touch button is held or buffered (only in Chain mode)
      if (
        isChainMode &&
        player.dashTimer <= 0 &&
        player.dashChainGap <= 0 &&
        player.dashCharges > 0 &&
        (player.dashBufferTimer > 0 || keys.has('Space') || touchState.dashHold)
      ) {
        executeDash();
      }

      if (player.dashTimer > 0) {
        player.dashTimer = Math.max(0, player.dashTimer - dt);
        const comboBonus = Math.min(2, Math.max(0, player.dashCombo - 1));
        const dashSpeed = player.carryingEggId ? 405 + comboBonus * 35 : 475 + comboBonus * 42;
        player.x += player.dashDirX * dashSpeed * dt;
        player.y += player.dashDirY * dashSpeed * dt;
        player.facing = Math.atan2(player.dashDirY, player.dashDirX);
        if (Math.random() < 0.85) {
          afterImages.push({
            x: player.x,
            y: player.y,
            facing: player.facing,
            alpha: 0.62,
            color:
              player.dashCombo >= 3
                ? '#FDE047'
                : player.dashCombo === 2
                ? '#FBBF24'
                : '#F97316',
          });
        }
      } else if (isMoving) {
        const nx = moveX / inputLen;
        const ny = moveY / inputLen;
        let speed = shiftHeld ? 105 : 196;
        if (player.carryingEggId) speed *= 0.85;

        player.x += nx * speed * dt;
        player.y += ny * speed * dt;

        // Smooth facing angle interpolation
        const targetAngle = Math.atan2(ny, nx);
        let diff = targetAngle - player.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        player.facing += diff * Math.min(1, dt * 15);

        player.tailPhase += dt * (shiftHeld ? 7 : 14);
        player.stepTimer += dt;
        const stepInterval = shiftHeld ? 0.36 : 0.22;
        if (player.stepTimer >= stepInterval) {
          player.stepTimer = 0;
          soundEngine.playStep(shiftHeld);
          ripples.push({
            x: player.x,
            y: player.y,
            radius: 6,
            maxRadius: shiftHeld ? 26 : 64,
            alpha: shiftHeld ? 0.22 : 0.42,
            color: shiftHeld ? 'rgba(148, 163, 184, 0.5)' : 'rgba(248, 250, 252, 0.55)',
          });
        }
      }

      // Clamp to arena walls & resolve obstacle collisions
      player.x = Math.max(
        WALL_THICKNESS + PLAYER_RADIUS,
        Math.min(ARENA_WIDTH - WALL_THICKNESS - PLAYER_RADIUS, player.x)
      );
      player.y = Math.max(
        WALL_THICKNESS + PLAYER_RADIUS,
        Math.min(ARENA_HEIGHT - WALL_THICKNESS - PLAYER_RADIUS, player.y)
      );
      for (const obs of level.obstacles) {
        const res = resolveCircleRectCollision(player.x, player.y, PLAYER_RADIUS, obs);
        player.x = res.x;
        player.y = res.y;
      }

      // 1b. Check Teleportation Portals
      if (player.portalCooldown <= 0 && level.portals.length > 0) {
        for (const portal of level.portals) {
          if (Math.hypot(player.x - portal.x, player.y - portal.y) <= PORTAL_RADIUS - 2) {
            const partner = level.portals.find(
              (p) => p.pairId === portal.pairId && p.id !== portal.id
            );
            if (partner) {
              // Entry burst ripple
              ripples.push({
                x: portal.x,
                y: portal.y,
                radius: 6,
                maxRadius: 68,
                alpha: 0.9,
                color: portal.color,
              });

              player.x = partner.x;
              player.y = partner.y;
              player.portalCooldown = PORTAL_COOLDOWN;
              soundEngine.playTeleport();

              // Break direct guard chase locks cleanly unless spotted again
              for (const g of guards) {
                if (g.state === 'ALERT') {
                  g.state = 'SUSPICIOUS';
                  g.suspicion = 0.55;
                  g.investigateTarget = { x: portal.x, y: portal.y };
                  g.investigateTimer = 2.0;
                }
              }
              for (const d of dogs) {
                if (d.state === 'ALERT') {
                  d.target = { x: portal.x, y: portal.y };
                  d.alertTimer = Math.min(d.alertTimer, 1.4);
                }
              }

              // Exit burst ripple
              ripples.push({
                x: partner.x,
                y: partner.y,
                radius: 8,
                maxRadius: 78,
                alpha: 0.95,
                color: partner.color,
              });
              addPopup(partner.x, partner.y - 24, `Dịch chuyển ${partner.label}!`, partner.color);
              statusHint = `Đã dịch chuyển qua Cổng ${partner.label}!`;
              statusHintTimer = 2.0;
              emitHud(true);
              break;
            }
          }
        }
      }

      // 2. Check Haystack Stealth Camouflage
      let inHaystack = false;
      for (const h of level.haystacks) {
        if (Math.hypot(player.x - h.x, player.y - h.y) <= HAYSTACK_RADIUS) {
          inHaystack = true;
          break;
        }
      }
      // Hidden inside haystack if stationary, sneaking, or not dashing
      player.isHidden = inHaystack && player.dashTimer <= 0 && (!isMoving || shiftHeld);

      // 3. Egg Pickup & Banking at Burrow
      if (!player.carryingEggId) {
        for (const egg of eggs) {
          if (!egg.collected && !egg.banked) {
            if (Math.hypot(player.x - egg.x, player.y - egg.y) <= PLAYER_RADIUS + 15) {
              egg.collected = true;
              player.carryingEggId = egg.id;
              soundEngine.playPickupEgg(egg.tier !== 'speckled');
              addPopup(
                egg.x,
                egg.y - 18,
                egg.tier === 'crown' ? 'Trứng Vương Miện!' : egg.tier === 'golden' ? 'Trứng Vàng!' : 'Lấy được trứng!',
                '#FBBF24'
              );
              statusHint = 'Mang trứng về Hang Thoát Hiểm của bạn!';
              statusHintTimer = 3.5;
              emitHud(true);
              break;
            }
          }
        }
      } else {
        const distToBurrow = Math.hypot(player.x - level.burrow.x, player.y - level.burrow.y);
        if (distToBurrow <= BURROW_RADIUS) {
          const carried = eggs.find((e) => e.id === player.carryingEggId);
          if (carried) {
            carried.banked = true;
            player.carryingEggId = null;
            bankedEggs += 1;
            score += carried.points;
            soundEngine.playBankEgg();
            addPopup(level.burrow.x, level.burrow.y - 24, `+${carried.points} Đã cất!`, '#34D399');

            if (bankedEggs >= eggs.length) {
              completeHeist();
              return;
            } else if (bankedEggs >= level.requiredEggs) {
              statusHint = 'Đủ chỉ tiêu! Bấm E tại hang để rút lui, hoặc lấy nốt số trứng còn lại!';
              statusHintTimer = 5;
            } else {
              statusHint = `Cần thêm ${level.requiredEggs - bankedEggs} quả trứng nữa để rút lui.`;
              statusHintTimer = 3.5;
            }
            emitHud(true);
          }
        }
      }

      // 4. Sweeping Lanterns
      let caughtInLantern = false;
      for (const l of lanterns) {
        l.phase += dt * l.speed;
        if (l.sweepSpan >= Math.PI * 2 - 0.01) {
          l.angle = l.startAngle + l.phase;
        } else {
          l.angle = l.startAngle + Math.sin(l.phase) * (l.sweepSpan * 0.5);
        }

        if (
          !player.isHidden &&
          isPointVisibleInCone(l.x, l.y, l.angle, l.fov, l.range, player.x, player.y, level.obstacles)
        ) {
          caughtInLantern = true;
        }
      }

      // 5. Update Sleeping Dogs
      for (const dog of dogs) {
        dog.zzzPhase += dt * 2.2;

        if (dog.state === 'STUNNED') {
          dog.stunTimer -= dt;
          if (dog.stunTimer <= 0) {
            dog.stunTimer = 0;
            soundEngine.playStunRecover();
            const atHome = Math.hypot(dog.x - dog.homeX, dog.y - dog.homeY) < 8;
            dog.state = atHome ? 'SLEEPING' : 'RETURNING';
          }
          continue;
        }

        const distToPlayer = Math.hypot(player.x - dog.x, player.y - dog.y);

        // Loud footsteps or dashing inside hearRadius wakes dog!
        const makingNoise =
          (isMoving && !shiftHeld) || player.dashTimer > 0;
        if (dog.state === 'SLEEPING') {
          if (makingNoise && distToPlayer <= dog.hearRadius) {
            dog.state = 'ALERT';
            dog.target = { x: player.x, y: player.y };
            dog.alertTimer = 4.2;
            soundEngine.playAlert();
            addPopup(dog.x, dog.y - 22, 'GÂU!', '#EF4444');
            statusHint = 'Bạn đã đánh thức chó canh! Giữ Shift để rón rén im lặng.';
            statusHintTimer = 3.5;
          }
        } else if (dog.state === 'ALERT') {
          dog.alertTimer -= dt;
          if (distToPlayer <= dog.hearRadius * 1.45 && !player.isHidden) {
            dog.target = { x: player.x, y: player.y };
          }
          if (dog.target) {
            const dx = dog.target.x - dog.x;
            const dy = dog.target.y - dog.y;
            const d = Math.hypot(dx, dy);
            if (d > 8) {
              const chaseSpeed = 165;
              dog.x += (dx / d) * chaseSpeed * dt;
              dog.y += (dy / d) * chaseSpeed * dt;
              dog.facing = Math.atan2(dy, dx);
            }
          }
          for (const obs of level.obstacles) {
            const res = resolveCircleRectCollision(dog.x, dog.y, GUARD_RADIUS, obs);
            dog.x = res.x;
            dog.y = res.y;
          }
          if (Math.hypot(player.x - dog.x, player.y - dog.y) <= PLAYER_RADIUS + GUARD_RADIUS - 2) {
            levelFinished = true;
            soundEngine.playCaught();
            callbacksRef.current.onPlayerCaught('Bị chó canh đã thức bắt được!');
            return;
          }
          if (dog.alertTimer <= 0) {
            dog.state = 'RETURNING';
            dog.target = null;
          }
        } else if (dog.state === 'RETURNING') {
          const dx = dog.homeX - dog.x;
          const dy = dog.homeY - dog.y;
          const d = Math.hypot(dx, dy);
          if (d < 6) {
            dog.x = dog.homeX;
            dog.y = dog.homeY;
            dog.facing = dog.homeFacing;
            dog.state = 'SLEEPING';
          } else {
            dog.x += (dx / d) * 95 * dt;
            dog.y += (dy / d) * 95 * dt;
            dog.facing = Math.atan2(dy, dx);
          }
          for (const obs of level.obstacles) {
            const res = resolveCircleRectCollision(dog.x, dog.y, GUARD_RADIUS, obs);
            dog.x = res.x;
            dog.y = res.y;
          }
        }
      }

      // 6. Update Patrol Guards (Hens & Geese)
      for (const g of guards) {
        if (g.state === 'STUNNED') {
          g.bobPhase += dt * 11;
          g.stunTimer -= dt;
          if (g.stunTimer <= 0) {
            g.stunTimer = 0;
            g.state = 'PATROL';
            g.suspicion = 0.2;
            g.pauseTimer = 0.35;
            soundEngine.playStunRecover();
          }
          continue;
        }

        g.bobPhase += dt * (g.state === 'ALERT' ? 14 : 7);

        const seesPlayer =
          !player.isHidden &&
          isPointVisibleInCone(
            g.x,
            g.y,
            g.facing,
            g.visionAngle,
            g.visionRange,
            player.x,
            player.y,
            level.obstacles
          );

        if (seesPlayer || (caughtInLantern && Math.hypot(player.x - g.x, player.y - g.y) < 280)) {
          const prevState = g.state;
          const awarenessRate = caughtInLantern ? 2.4 : g.kind === 'goose' ? 2.1 : 1.65;
          g.suspicion = Math.min(1, g.suspicion + dt * awarenessRate);
          g.investigateTarget = { x: player.x, y: player.y };

          if (g.suspicion >= 1) {
            g.state = 'ALERT';
            g.alertTimer = 3.8;
            if (prevState !== 'ALERT') {
              soundEngine.playAlert();
              addPopup(g.x, g.y - 24, g.kind === 'goose' ? 'KÊU!' : 'CỤC CÁC!', '#EF4444');
            }
          } else if (g.suspicion > 0.15 && g.state === 'PATROL') {
            g.state = 'SUSPICIOUS';
            g.investigateTimer = 2.0;
            soundEngine.playSuspicious();
          }
        } else {
          if (g.state === 'ALERT') {
            g.alertTimer -= dt;
            if (g.alertTimer <= 0) {
              g.state = 'SUSPICIOUS';
              g.suspicion = 0.65;
              g.investigateTimer = 2.2;
            }
          } else {
            g.suspicion = Math.max(0, g.suspicion - dt * 0.45);
            if (g.state === 'SUSPICIOUS') {
              g.investigateTimer -= dt;
              if (g.investigateTimer <= 0 && g.suspicion <= 0.1) {
                g.state = 'PATROL';
                g.investigateTarget = null;
              }
            }
          }
        }

        // Guard movement
        if (g.state === 'ALERT' && g.investigateTarget) {
          const dx = g.investigateTarget.x - g.x;
          const dy = g.investigateTarget.y - g.y;
          const d = Math.hypot(dx, dy);
          if (d > 4) {
            const chaseSpeed = g.kind === 'goose' ? 172 : 155;
            g.x += (dx / d) * chaseSpeed * dt;
            g.y += (dy / d) * chaseSpeed * dt;
            g.facing = Math.atan2(dy, dx);
          }
        } else if (g.state === 'SUSPICIOUS' && g.investigateTarget) {
          const dx = g.investigateTarget.x - g.x;
          const dy = g.investigateTarget.y - g.y;
          const d = Math.hypot(dx, dy);
          const targetAngle = Math.atan2(dy, dx);
          let diff = targetAngle - g.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          g.facing += diff * Math.min(1, dt * 6);

          if (d > 22) {
            g.x += (dx / d) * (g.speed * 0.85) * dt;
            g.y += (dy / d) * (g.speed * 0.85) * dt;
          }
        } else {
          // Regular patrol
          if (g.pauseTimer > 0) {
            g.pauseTimer -= dt;
          } else {
            const wp = g.waypoints[g.waypointIndex];
            const dx = wp.x - g.x;
            const dy = wp.y - g.y;
            const d = Math.hypot(dx, dy);
            if (d <= g.speed * dt + 2) {
              g.x = wp.x;
              g.y = wp.y;
              g.waypointIndex = (g.waypointIndex + 1) % g.waypoints.length;
              g.pauseTimer = g.pauseAtWaypoints;
            } else {
              g.x += (dx / d) * g.speed * dt;
              g.y += (dy / d) * g.speed * dt;
              const targetAngle = Math.atan2(dy, dx);
              let diff = targetAngle - g.facing;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              g.facing += diff * Math.min(1, dt * 8);
            }
          }
        }

        // Keep guards out of walls/obstacles
        for (const obs of level.obstacles) {
          const res = resolveCircleRectCollision(g.x, g.y, GUARD_RADIUS, obs);
          g.x = res.x;
          g.y = res.y;
        }

        // Caught check
        if (
          !player.isHidden &&
          Math.hypot(player.x - g.x, player.y - g.y) <= PLAYER_RADIUS + GUARD_RADIUS - 3
        ) {
          levelFinished = true;
          soundEngine.playCaught();
          callbacksRef.current.onPlayerCaught(
            g.kind === 'goose'
              ? 'Bị ngỗng canh gác phát hiện và dồn vào góc!'
              : 'Bị gà mái tuần tra bắt quả tang!'
          );
          return;
        }
      }

      // 7. Update Ripples, Afterimages, Popups
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 5.5) + 45 * dt;
        r.alpha -= dt * 1.1;
        if (r.alpha <= 0 || r.radius >= r.maxRadius) ripples.splice(i, 1);
      }

      for (let i = afterImages.length - 1; i >= 0; i--) {
        afterImages[i].alpha -= dt * 3.2;
        if (afterImages[i].alpha <= 0) afterImages.splice(i, 1);
      }

      for (let i = popups.length - 1; i >= 0; i--) {
        popups[i].y -= dt * 26;
        popups[i].life -= dt;
        if (popups[i].life <= 0) popups.splice(i, 1);
      }

      for (let i = stunWaves.length - 1; i >= 0; i--) {
        const w = stunWaves[i];
        w.radius += (w.maxRadius - w.radius) * Math.min(1, dt * 14) + 95 * dt;
        w.alpha -= dt * 2.8;
        if (w.alpha <= 0) stunWaves.splice(i, 1);
      }

      emitHud();
    };

    const drawEggShape = (
      x: number,
      y: number,
      tier: EggTier,
      scale = 1
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // Glow for golden / crown eggs
      if (tier !== 'speckled') {
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
        glow.addColorStop(
          0,
          tier === 'crown' ? 'rgba(244, 63, 94, 0.42)' : 'rgba(251, 191, 36, 0.36)'
        );
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // Straw nest base
      ctx.fillStyle = '#B47B2B';
      ctx.beginPath();
      ctx.ellipse(0, 5, 13, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#EAB308';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Egg body
      ctx.beginPath();
      ctx.ellipse(0, -1, 7.5, 10, 0, 0, Math.PI * 2);
      if (tier === 'speckled') {
        ctx.fillStyle = '#FEF3C7';
      } else if (tier === 'golden') {
        const grad = ctx.createLinearGradient(-6, -10, 6, 8);
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.5, '#F59E0B');
        grad.addColorStop(1, '#B45309');
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createLinearGradient(-6, -10, 6, 8);
        grad.addColorStop(0, '#FDA4AF');
        grad.addColorStop(0.45, '#E11D48');
        grad.addColorStop(1, '#881337');
        ctx.fillStyle = grad;
      }
      ctx.fill();
      ctx.strokeStyle = tier === 'crown' ? '#FDE047' : '#78350F';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Detail spots or crown band
      if (tier === 'speckled') {
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(-2.5, -3, 1.3, 0, Math.PI * 2);
        ctx.arc(2.5, 1.5, 1.1, 0, Math.PI * 2);
        ctx.arc(-1, 3.5, 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else if (tier === 'crown') {
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-5, -2.5, 10, 2.5);
      }

      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-2.5, -5, 1.8, 3.2, -0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawStunEffects = (
      x: number,
      y: number,
      stunTimer: number,
      stunMaxDuration: number,
      now: number
    ) => {
      ctx.save();
      // Orbiting golden dizzy stars
      const orbitR = 14;
      for (let i = 0; i < 3; i++) {
        const angle = now * 0.0085 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(angle) * orbitR;
        const sy = y - 21 + Math.sin(angle) * 4.5;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.fillStyle = i === 0 ? '#FDE047' : '#38BDF8';
        ctx.beginPath();
        for (let p = 0; p < 8; p++) {
          const r = p % 2 === 0 ? 4.4 : 1.9;
          const a = (p * Math.PI) / 4;
          if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Stun duration countdown bar
      const ratio = Math.max(0, Math.min(1, stunTimer / Math.max(0.1, stunMaxDuration)));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x - 16, y - 34, 32, 4.5);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(x - 16, y - 34, 32 * ratio, 4.5);
      ctx.restore();
    };

    const render = (now: number) => {
      ctx.save();
      if (screenShake > 0) {
        const mag = screenShake * 24;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // 1. Moonlit Turf Background
      ctx.fillStyle = '#15251E';
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Subtle grass grid texture
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1;
      for (let gx = 48; gx < ARENA_WIDTH; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, WALL_THICKNESS);
        ctx.lineTo(gx, ARENA_HEIGHT - WALL_THICKNESS);
        ctx.stroke();
      }
      for (let gy = 48; gy < ARENA_HEIGHT; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(WALL_THICKNESS, gy);
        ctx.lineTo(ARENA_WIDTH - WALL_THICKNESS, gy);
        ctx.stroke();
      }

      // Moonlight diagonal tint
      const moonWash = ctx.createLinearGradient(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      moonWash.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
      moonWash.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
      ctx.fillStyle = moonWash;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // 2. Escape Burrow
      const bx = level.burrow.x;
      const by = level.burrow.y;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
      const burrowActive = Boolean(player.carryingEggId) || bankedEggs >= level.requiredEggs;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, BURROW_RADIUS + 4, 0, Math.PI * 2);
      ctx.fillStyle = '#3F2E21';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = burrowActive
        ? `rgba(251, 191, 36, ${0.55 + pulse * 0.45})`
        : 'rgba(148, 163, 184, 0.35)';
      ctx.stroke();

      // Inner dark tunnel
      ctx.beginPath();
      ctx.ellipse(bx, by + 2, 16, 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#090D16';
      ctx.fill();

      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = burrowActive ? '#FCD34D' : '#94A3B8';
      ctx.fillText(
        player.carryingEggId
          ? 'CẤT TẠI ĐÂY'
          : bankedEggs >= level.requiredEggs
          ? 'BẤM E: THOÁT'
          : 'HANG',
        bx,
        by - BURROW_RADIUS - 6
      );
      ctx.restore();

      // 2b. Paired Teleportation Portals
      if (level.portals.length > 0) {
        const activePortal = level.portals.find(
          (p) => Math.hypot(player.x - p.x, player.y - p.y) <= 105
        );

        // Draw faint destination link when player approaches a portal
        if (activePortal) {
          const partner = level.portals.find(
            (p) => p.pairId === activePortal.pairId && p.id !== activePortal.id
          );
          if (partner) {
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([7, 7]);
            ctx.lineDashOffset = -now * 0.04;
            ctx.moveTo(activePortal.x, activePortal.y);
            ctx.lineTo(partner.x, partner.y);
            ctx.strokeStyle = activePortal.color;
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }

        const cooldownRatio = Math.max(0, Math.min(1, player.portalCooldown / PORTAL_COOLDOWN));

        for (const p of level.portals) {
          const spin = now * 0.0028;
          ctx.save();
          ctx.translate(p.x, p.y);

          // Outer glow halo
          const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, PORTAL_RADIUS + 10);
          halo.addColorStop(0, `${p.color}44`);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, PORTAL_RADIUS + 10, 0, Math.PI * 2);
          ctx.fill();

          // Dark rift core
          ctx.beginPath();
          ctx.arc(0, 0, PORTAL_RADIUS - 3, 0, Math.PI * 2);
          ctx.fillStyle = '#090F1E';
          ctx.fill();

          // Swirling outer dashed ring
          ctx.save();
          ctx.rotate(spin);
          ctx.beginPath();
          ctx.arc(0, 0, PORTAL_RADIUS, 0, Math.PI * 2);
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = cooldownRatio > 0 ? '#64748B' : p.color;
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();

          // Counter-rotating inner arcs
          ctx.save();
          ctx.rotate(-spin * 1.6);
          ctx.strokeStyle = cooldownRatio > 0 ? 'rgba(148, 163, 184, 0.4)' : `${p.color}CC`;
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            const start = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(0, 0, PORTAL_RADIUS - 8, start, start + 1.05);
            ctx.stroke();
          }
          ctx.restore();

          // Cooldown arc when recharging
          if (cooldownRatio > 0) {
            ctx.beginPath();
            ctx.arc(
              0,
              0,
              PORTAL_RADIUS + 4,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * (1 - cooldownRatio)
            );
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Pair letter label
          ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = cooldownRatio > 0 ? '#94A3B8' : '#F8FAFC';
          ctx.fillText(p.label, 0, 0.5);

          ctx.restore();
        }
      }

      // 3. Sound Ripples & Stun Shockwaves
      for (const r of ripples) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = Math.max(0, r.alpha);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      for (const w of stunWaves) {
        ctx.save();
        const grad = ctx.createRadialGradient(w.x, w.y, 4, w.x, w.y, Math.max(10, w.radius));
        grad.addColorStop(0, w.hit ? 'rgba(56, 189, 248, 0.28)' : 'rgba(203, 213, 225, 0.16)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = Math.max(0, w.alpha);
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = w.hit ? '#38BDF8' : '#CBD5E1';
        ctx.lineWidth = w.hit ? 3.5 : 2;
        ctx.stroke();
        ctx.restore();
      }

      // 4. Sweeping Lantern Cones
      for (const l of lanterns) {
        const poly = buildVisionConePolygon(
          l.x,
          l.y,
          l.angle,
          l.fov,
          l.range,
          level.obstacles,
          ARENA_WIDTH,
          ARENA_HEIGHT,
          WALL_THICKNESS,
          24
        );
        ctx.save();
        ctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        const grad = ctx.createRadialGradient(l.x, l.y, 6, l.x, l.y, l.range);
        grad.addColorStop(0, 'rgba(251, 191, 36, 0.36)');
        grad.addColorStop(1, 'rgba(251, 191, 36, 0.04)');
        ctx.fillStyle = grad;
        ctx.fill();

        // Lantern post
        ctx.beginPath();
        ctx.arc(l.x, l.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#475569';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(l.x, l.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#FBBF24';
        ctx.fill();
        ctx.restore();
      }

      // 5. Guard Vision Cones
      for (const g of guards) {
        if (g.state === 'STUNNED') {
          // Blind/stunned indicator ring instead of active vision cone
          ctx.save();
          ctx.beginPath();
          ctx.arc(g.x, g.y, 24, 0, Math.PI * 2);
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
          continue;
        }
        const poly = buildVisionConePolygon(
          g.x,
          g.y,
          g.facing,
          g.visionAngle,
          g.visionRange,
          level.obstacles,
          ARENA_WIDTH,
          ARENA_HEIGHT,
          WALL_THICKNESS,
          26
        );
        ctx.save();
        ctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        const grad = ctx.createRadialGradient(g.x, g.y, 10, g.x, g.y, g.visionRange);
        if (g.state === 'ALERT') {
          grad.addColorStop(0, 'rgba(239, 68, 68, 0.38)');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0.06)');
        } else if (g.state === 'SUSPICIOUS') {
          grad.addColorStop(0, 'rgba(249, 115, 22, 0.32)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0.05)');
        } else {
          grad.addColorStop(0, 'rgba(253, 224, 71, 0.2)');
          grad.addColorStop(1, 'rgba(253, 224, 71, 0.03)');
        }
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      // 6. Sleeping Dog Hearing Rings
      for (const d of dogs) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.state === 'STUNNED' ? 25 : d.hearRadius, 0, Math.PI * 2);
        ctx.setLineDash(d.state === 'STUNNED' ? [4, 4] : [6, 6]);
        ctx.strokeStyle =
          d.state === 'STUNNED'
            ? 'rgba(56, 189, 248, 0.55)'
            : d.state === 'ALERT'
            ? 'rgba(239, 68, 68, 0.5)'
            : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // 7. Haystacks
      for (const h of level.haystacks) {
        const playerNear = Math.hypot(player.x - h.x, player.y - h.y) <= HAYSTACK_RADIUS;
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.beginPath();
        ctx.arc(0, 0, HAYSTACK_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = '#A16207';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-2, -2, HAYSTACK_RADIUS - 4, 0, Math.PI * 2);
        ctx.fillStyle = '#CA8A04';
        ctx.fill();

        // Straw cross wisps
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + 0.3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
          ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
          ctx.stroke();
        }

        if (playerNear && player.isHidden) {
          ctx.beginPath();
          ctx.arc(0, 0, HAYSTACK_RADIUS + 4, 0, Math.PI * 2);
          ctx.strokeStyle = '#34D399';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. Uncollected Eggs
      for (const egg of eggs) {
        if (!egg.collected && !egg.banked) {
          drawEggShape(egg.x, egg.y, egg.tier, 1);
        }
      }

      // 9. Obstacles & Arena Timber Walls
      ctx.fillStyle = '#3E2A1F';
      ctx.fillRect(0, 0, ARENA_WIDTH, WALL_THICKNESS);
      ctx.fillRect(0, ARENA_HEIGHT - WALL_THICKNESS, ARENA_WIDTH, WALL_THICKNESS);
      ctx.fillRect(0, 0, WALL_THICKNESS, ARENA_HEIGHT);
      ctx.fillRect(ARENA_WIDTH - WALL_THICKNESS, 0, WALL_THICKNESS, ARENA_HEIGHT);

      for (const obs of level.obstacles) {
        ctx.save();
        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
        ctx.fillRect(obs.x + 3, obs.y + 4, obs.w, obs.h);

        if (obs.kind === 'crate') {
          ctx.fillStyle = '#784A29';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
          ctx.strokeStyle = '#A1693F';
          ctx.lineWidth = 2;
          ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
          ctx.beginPath();
          ctx.moveTo(obs.x + 5, obs.y + 5);
          ctx.lineTo(obs.x + obs.w - 5, obs.y + obs.h - 5);
          ctx.moveTo(obs.x + obs.w - 5, obs.y + 5);
          ctx.lineTo(obs.x + 5, obs.y + obs.h - 5);
          ctx.stroke();
        } else if (obs.kind === 'coop') {
          ctx.fillStyle = '#4A3123';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
          ctx.strokeStyle = '#85583F';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
        } else {
          ctx.fillStyle = '#6B462B';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
          ctx.strokeStyle = '#9A6B46';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
        }
        ctx.restore();
      }

      // 10. Dash Afterimages
      for (const ai of afterImages) {
        ctx.save();
        ctx.translate(ai.x, ai.y);
        ctx.rotate(ai.facing);
        ctx.globalAlpha = ai.alpha * 0.6;
        ctx.fillStyle = ai.color;
        ctx.beginPath();
        ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 11. Player Fox Bandit
      ctx.save();
      ctx.translate(player.x, player.y);
      if (player.isHidden) ctx.globalAlpha = 0.52;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 13, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(player.facing);

      // Bushy Fox Tail
      const wag = Math.sin(player.tailPhase) * 0.22;
      ctx.save();
      ctx.rotate(wag);
      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.ellipse(-15, 0, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(-20, 0, 4, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Fox Body / Bandit Hood
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(-1, 0, 11, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fox Head & Snout
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(2, -9);
      ctx.lineTo(-4, 0);
      ctx.lineTo(2, 9);
      ctx.closePath();
      ctx.fill();

      // Ears
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.moveTo(1, -9);
      ctx.lineTo(-5, -12);
      ctx.lineTo(-4, -5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(1, 9);
      ctx.lineTo(-5, 12);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();

      // Nose tip
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(13, 0, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Carried Egg on Fox Back
      if (player.carryingEggId) {
        const carried = eggs.find((e) => e.id === player.carryingEggId);
        if (carried) {
          drawEggShape(0, -14, carried.tier, 0.72);
        }
      }

      if (player.isHidden) {
        ctx.globalAlpha = 1;
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#34D399';
        ctx.fillText('ẨN NÁU', 0, -20);
      }
      ctx.restore();

      // 12. Sleeping / Alert Dogs
      for (const d of dogs) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.facing);

        // Body
        ctx.fillStyle = d.state === 'ALERT' ? '#B91C1C' : '#92400E';
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Snout & floppy ears
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(11, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#451A03';
        ctx.beginPath();
        ctx.ellipse(6, -9, 5, 3, 0.3, 0, Math.PI * 2);
        ctx.ellipse(6, 9, 5, 3, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (d.state === 'STUNNED') {
          drawStunEffects(d.x, d.y, d.stunTimer, d.stunMaxDuration, now);
        } else if (d.state === 'SLEEPING') {
          const zOffset = Math.sin(d.zzzPhase) * 4;
          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#94A3B8';
          ctx.fillText('Zzz', d.x + 12, d.y - 16 + zOffset);
        } else if (d.state === 'ALERT') {
          ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#EF4444';
          ctx.fillText('!', d.x, d.y - 22);
        }
      }

      // 13. Patrol Guards (Hens & Geese)
      for (const g of guards) {
        ctx.save();
        ctx.translate(g.x, g.y);
        const wobble = Math.sin(g.bobPhase) * 0.08;
        ctx.rotate(g.facing + wobble);

        const isGoose = g.kind === 'goose';
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(0, 4, 14, 11, 0, 0, Math.PI * 2);
        ctx.fill();

        // Body
        ctx.fillStyle = isGoose ? '#E2E8F0' : '#D97706';
        ctx.beginPath();
        ctx.ellipse(0, 0, isGoose ? 15 : 13, isGoose ? 11 : 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isGoose ? '#94A3B8' : '#78350F';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Beak
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(isGoose ? 19 : 14, 0);
        ctx.lineTo(10, -4);
        ctx.lineTo(10, 4);
        ctx.closePath();
        ctx.fill();

        // Red comb on hens
        if (!isGoose) {
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.arc(3, 0, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Guard Suspicion / Alert / Stun Gauge
        if (g.state === 'STUNNED') {
          drawStunEffects(g.x, g.y, g.stunTimer, g.stunMaxDuration, now);
        } else if (g.state !== 'PATROL' || g.suspicion > 0.05) {
          ctx.save();
          ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = g.state === 'ALERT' ? '#EF4444' : '#F97316';
          ctx.fillText(g.state === 'ALERT' ? '!' : '?', g.x, g.y - 22);

          if (g.state === 'SUSPICIOUS') {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
            ctx.fillRect(g.x - 14, g.y - 19, 28, 4);
            ctx.fillStyle = '#F97316';
            ctx.fillRect(g.x - 14, g.y - 19, 28 * g.suspicion, 4);
          }
          ctx.restore();
        }
      }

      // 14. Floating Popups
      for (const p of popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      update(dt);
      render(now);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [level, resetToken, actionsRef]);

  return (
    <canvas
      ref={canvasRef}
      width={ARENA_WIDTH}
      height={ARENA_HEIGHT}
      className="block mx-auto w-full max-w-full rounded-xl border border-white/10 shadow-2xl bg-[#15251E] select-none touch-none"
      style={{
        aspectRatio: `${ARENA_WIDTH} / ${ARENA_HEIGHT}`,
        maxHeight: 'min(48dvh, 520px)',
        height: 'auto',
      }}
    />
  );
};
