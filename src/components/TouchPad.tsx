import React, { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { GameActionsRef } from './GameCanvas';

interface TouchPadProps {
  actionsRef: React.MutableRefObject<GameActionsRef | null>;
  decoysLeft: number;
  dashCharges: number;
  maxDashCharges: number;
  stunCooldownRatio: number;
  canExtract: boolean;
  isCarrying: boolean;
}

export const TouchPad: React.FC<TouchPadProps> = ({
  actionsRef,
  decoysLeft,
  dashCharges,
  maxDashCharges,
  stunCooldownRatio,
  canExtract,
  isCarrying,
}) => {
  const [sneakActive, setSneakActive] = useState(false);

  const setDir = (dx: number, dy: number) => {
    actionsRef.current?.setTouchMove(dx, dy);
  };

  const toggleSneak = () => {
    const next = !sneakActive;
    setSneakActive(next);
    actionsRef.current?.setTouchSneak(next);
  };

  return (
    <div className="mt-1.5 sm:mt-3 flex flex-wrap items-center justify-between gap-2 sm:gap-4 rounded-xl border border-white/10 bg-[#131C2E] px-3 py-2 sm:px-4 sm:py-3 lg:hidden touch-manipulation select-none">
      {/* Directional Pad */}
      <div className="grid grid-cols-3 gap-1.5">
        <div />
        <button
          type="button"
          aria-label="Di chuyển lên"
          onPointerDown={() => setDir(0, -1)}
          onPointerUp={() => setDir(0, 0)}
          onPointerLeave={() => setDir(0, 0)}
          className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-slate-100 active:bg-amber-500 active:text-slate-950"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
        <div />
        <button
          type="button"
          aria-label="Di chuyển trái"
          onPointerDown={() => setDir(-1, 0)}
          onPointerUp={() => setDir(0, 0)}
          onPointerLeave={() => setDir(0, 0)}
          className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-slate-100 active:bg-amber-500 active:text-slate-950"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Di chuyển xuống"
          onPointerDown={() => setDir(0, 1)}
          onPointerUp={() => setDir(0, 0)}
          onPointerLeave={() => setDir(0, 0)}
          className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-slate-100 active:bg-amber-500 active:text-slate-950"
        >
          <ArrowDown className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Di chuyển phải"
          onPointerDown={() => setDir(1, 0)}
          onPointerUp={() => setDir(0, 0)}
          onPointerLeave={() => setDir(0, 0)}
          className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-slate-100 active:bg-amber-500 active:text-slate-950"
        >
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleSneak}
          className={`min-h-[44px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            sneakActive
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          {sneakActive ? 'Đang lén' : 'Lén lút'}
        </button>
        <button
          type="button"
          disabled={dashCharges <= 0}
          onPointerDown={() => {
            if (maxDashCharges > 1) {
              actionsRef.current?.setTouchDashHold(true);
            }
            actionsRef.current?.triggerDash();
          }}
          onPointerUp={() => actionsRef.current?.setTouchDashHold(false)}
          onPointerLeave={() => actionsRef.current?.setTouchDashHold(false)}
          onPointerCancel={() => actionsRef.current?.setTouchDashHold(false)}
          className="min-h-[44px] rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 active:bg-amber-400 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          {maxDashCharges > 1 ? `Lướt (${dashCharges}/${maxDashCharges})` : 'Lướt'}
        </button>
        <button
          type="button"
          disabled={stunCooldownRatio > 0}
          onClick={() => actionsRef.current?.triggerStun()}
          className="min-h-[44px] rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          Choáng
        </button>
        <button
          type="button"
          disabled={decoysLeft <= 0}
          onClick={() => actionsRef.current?.triggerDecoy()}
          className="min-h-[44px] rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          Đá dụ ({decoysLeft})
        </button>
        {(canExtract || isCarrying) && (
          <button
            type="button"
            onClick={() => actionsRef.current?.triggerExtractOrDrop()}
            className="min-h-[44px] rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0"
          >
            {canExtract ? 'Rút lui' : 'Bỏ xuống'}
          </button>
        )}
      </div>
    </div>
  );
};
