import React, { useRef, useState } from 'react';
import { GameActionsRef } from './GameCanvas';

interface TouchPadProps {
  actionsRef: React.MutableRefObject<GameActionsRef | null>;
  canExtract: boolean;
  isCarrying: boolean;
}

const MAX_RADIUS = 56; // px — how far the stick can be dragged from its origin
const DEADZONE = 10; // px — ignore tiny jitters near the center
const SNEAK_RATIO = 0.55; // dragging less than this fraction of MAX_RADIUS = sneak (slow, quiet)

/**
 * Full-area virtual joystick: touch down anywhere to plant the stick, drag to move.
 * A small drag = sneaking (slow + quiet), a full drag = running — this keeps the
 * sneak mechanic alive without a dedicated button. Only one extra control remains:
 * the Extract/Drop button, since the player needs that to actually finish a level.
 */
export const TouchPad: React.FC<TouchPadProps> = ({ actionsRef, canExtract, isCarrying }) => {
  const [stick, setStick] = useState<{ localX: number; localY: number; knobX: number; knobY: number } | null>(
    null
  );
  const originRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const resetStick = () => {
    pointerIdRef.current = null;
    originRef.current = null;
    setStick(null);
    actionsRef.current?.setTouchMove(0, 0);
    actionsRef.current?.setTouchSneak(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    originRef.current = { clientX: e.clientX, clientY: e.clientY };
    setStick({
      localX: e.clientX - rect.left,
      localY: e.clientY - rect.top,
      knobX: 0,
      knobY: 0,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId || !originRef.current) return;
    const origin = originRef.current;
    let dx = e.clientX - origin.clientX;
    let dy = e.clientY - origin.clientY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    if (dist > 0.001) {
      dx = (dx / dist) * clamped;
      dy = (dy / dist) * clamped;
    }
    setStick((prev) => (prev ? { ...prev, knobX: dx, knobY: dy } : prev));

    if (dist < DEADZONE) {
      actionsRef.current?.setTouchMove(0, 0);
      actionsRef.current?.setTouchSneak(false);
      return;
    }
    actionsRef.current?.setTouchMove(dx / MAX_RADIUS, dy / MAX_RADIUS);
    actionsRef.current?.setTouchSneak(dist < MAX_RADIUS * SNEAK_RATIO);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    resetStick();
  };

  return (
    <>
      {/* Drag anywhere in this layer to move. Short drag = sneak, long drag = run. */}
      <div
        className="absolute inset-0 z-10 touch-none select-none lg:hidden"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {stick && (
          <div
            className="pointer-events-none absolute"
            style={{ left: stick.localX, top: stick.localY }}
          >
            <div className="h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/20 bg-white/5" />
            <div
              className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full border border-amber-200/70 bg-amber-400/70"
              style={{ transform: `translate(calc(-50% + ${stick.knobX}px), calc(-50% + ${stick.knobY}px))` }}
            />
          </div>
        )}
      </div>

      {(canExtract || isCarrying) && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            actionsRef.current?.triggerExtractOrDrop();
          }}
          className="absolute bottom-5 right-5 z-20 min-h-[56px] min-w-[104px] rounded-full bg-emerald-500 px-5 text-sm font-bold text-slate-950 shadow-xl shadow-black/30 active:bg-emerald-400 touch-manipulation lg:hidden"
        >
          {canExtract ? 'Rút Lui' : 'Bỏ Xuống'}
        </button>
      )}
    </>
  );
};
