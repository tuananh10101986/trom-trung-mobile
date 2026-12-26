import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import {
  GameActionsRef,
  GameCanvas,
  MAX_DASH_CHARGES,
  STUN_COOLDOWN,
} from './components/GameCanvas';
import { TouchPad } from './components/TouchPad';
import { LEVELS } from './data/levels';
import { getDefaultSaveData, loadSaveData, persistSaveData } from './storage/saveData';
import { GameState, HudSnapshot, SaveData } from './types/game';


const INITIAL_HUD: HudSnapshot = {
  bankedEggs: 0,
  totalEggs: 3,
  requiredEggs: 2,
  carryingEgg: null,
  score: 0,
  elapsedTime: 0,
  decoysLeft: 2,
  dashCharges: MAX_DASH_CHARGES,
  maxDashCharges: MAX_DASH_CHARGES,
  dashRechargeRatio: 0,
  dashCombo: 0,
  stunCooldownRatio: 0,
  stunnedCount: 0,
  isHidden: false,
  isSneaking: false,
  atBurrow: false,
  alertLevel: 'CALM',
  statusHint: '',
};

export default function App() {
  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const [resetToken, setResetToken] = useState<number>(0);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [roundResult, setRoundResult] = useState<{
    score: number;
    time: number;
    bankedEggs: number;
    totalEggs: number;
    stars: number;
  } | null>(null);
  const [caughtReason, setCaughtReason] = useState<string>('');

  const actionsRef = useRef<GameActionsRef | null>(null);

  useEffect(() => {
    soundEngine.setMuted(saveData.muted);
    persistSaveData(saveData);
  }, [saveData]);

  const currentLevel = useMemo(
    () => LEVELS.find((l) => l.id === currentLevelId) ?? LEVELS[0],
    [currentLevelId]
  );

  const highestUnlockedId = useMemo(() => {
    let highest = 1;
    for (const lvl of LEVELS) {
      if (saveData.levels[lvl.id]?.unlocked) {
        highest = lvl.id;
      }
    }
    return highest;
  }, [saveData]);

  const totalStarsEarned = useMemo(() => {
    return LEVELS.reduce((acc, lvl) => acc + (saveData.levels[lvl.id]?.stars ?? 0), 0);
  }, [saveData]);

  const startLevel = useCallback(
    (levelId: number) => {
      const maxCharges = saveData.chainDashMode ? MAX_DASH_CHARGES : 1;
      setCurrentLevelId(levelId);
      setRoundResult(null);
      setCaughtReason('');
      setHud({
        ...INITIAL_HUD,
        totalEggs: LEVELS.find((l) => l.id === levelId)?.eggs.length ?? 3,
        requiredEggs: LEVELS.find((l) => l.id === levelId)?.requiredEggs ?? 2,
        decoysLeft: LEVELS.find((l) => l.id === levelId)?.startingDecoys ?? 2,
        dashCharges: maxCharges,
        maxDashCharges: maxCharges,
      });
      setResetToken((t) => t + 1);
      setGameState('PLAYING');
    },
    [saveData.chainDashMode]
  );

  const handleRestartLevel = useCallback(() => {
    setRoundResult(null);
    setCaughtReason('');
    setResetToken((t) => t + 1);
    setGameState('PLAYING');
  }, []);

  const handleTogglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSaveData((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleSetChainDashMode = useCallback((enabled: boolean) => {
    setSaveData((prev) => ({ ...prev, chainDashMode: enabled }));
    setHud((prev) => ({
      ...prev,
      maxDashCharges: enabled ? MAX_DASH_CHARGES : 1,
      dashCharges: enabled ? prev.dashCharges : Math.min(1, prev.dashCharges),
      dashCombo: enabled ? prev.dashCombo : 0,
    }));
  }, []);

  const handleResetProgress = useCallback(() => {
    const fresh = getDefaultSaveData();
    fresh.muted = saveData.muted;
    fresh.chainDashMode = saveData.chainDashMode;
    setSaveData(fresh);
  }, [saveData.muted, saveData.chainDashMode]);

  const handleLevelComplete = useCallback(
    (stats: {
      score: number;
      time: number;
      bankedEggs: number;
      totalEggs: number;
      stars: number;
    }) => {
      setRoundResult(stats);
      setGameState('ROUND_SUMMARY');
      setSaveData((prev) => {
        const prevEntry = prev.levels[currentLevelId] ?? {
          unlocked: true,
          stars: 0,
          bestScore: 0,
          bestTime: null,
        };
        const updatedLevels = {
          ...prev.levels,
          [currentLevelId]: {
            unlocked: true,
            stars: Math.max(prevEntry.stars, stats.stars),
            bestScore: Math.max(prevEntry.bestScore, stats.score),
            bestTime:
              prevEntry.bestTime === null
                ? stats.time
                : Math.min(prevEntry.bestTime, stats.time),
          },
        };
        const nextId = currentLevelId + 1;
        if (nextId <= LEVELS.length) {
          updatedLevels[nextId] = {
            ...(updatedLevels[nextId] ?? {
              unlocked: true,
              stars: 0,
              bestScore: 0,
              bestTime: null,
            }),
            unlocked: true,
          };
        }
        return {
          ...prev,
          levels: updatedLevels,
          totalEggsStolen: prev.totalEggsStolen + stats.bankedEggs,
        };
      });
    },
    [currentLevelId]
  );

  const handlePlayerCaught = useCallback((reason: string) => {
    setCaughtReason(reason);
    setGameState('GAME_OVER');
  }, []);

  const hasNextLevel = currentLevelId < LEVELS.length;

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] flex flex-col">
      {/* Three-Zone Top Bar Contract — only shown on the title menu to save vertical space in-game on phones */}
      {gameState === 'TITLE_MENU' && (
      <header className="border-b border-white/10 bg-[#0E1629]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setGameState('TITLE_MENU');
            }}
            className="font-display text-xl font-bold tracking-tight text-amber-300 whitespace-nowrap shrink-0"
          >
            Trộm Trứng
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a
              href="#levels"
              onClick={(e) => {
                if (gameState !== 'TITLE_MENU') {
                  e.preventDefault();
                  setGameState('TITLE_MENU');
                }
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Màn Chơi
            </a>
            <a
              href="#guide"
              onClick={(e) => {
                if (gameState !== 'TITLE_MENU') {
                  e.preventDefault();
                  setGameState('TITLE_MENU');
                }
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Hướng Dẫn
            </a>
            <button
              type="button"
              onClick={handleToggleMute}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saveData.muted ? 'Tắt Tiếng' : 'Bật Tiếng'}
            </button>
          </nav>

          <div className="shrink-0">
            {gameState === 'TITLE_MENU' ? (
              <button
                type="button"
                onClick={() => startLevel(highestUnlockedId)}
                className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Bắt Đầu
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="rounded-lg border border-white/15 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Chọn Màn
              </button>
            )}
          </div>
        </div>
      </header>
      )}

      {/* TITLE MENU — minimal: logo, one big Start button, then level grid. No marketing copy. */}
      {gameState === 'TITLE_MENU' && (
        <main id="top" className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col items-center px-6 py-8 space-y-8">
          <section className="flex w-full flex-col items-center space-y-4 text-center">
            <span className="font-display text-3xl font-bold tracking-tight text-amber-300 sm:text-4xl">
              Trộm Trứng
            </span>
            <span className="font-mono-tabular text-xs text-slate-400">
              {totalStarsEarned}/{LEVELS.length * 3} Sao Đạt Được
            </span>
            <button
              type="button"
              onClick={() => startLevel(highestUnlockedId)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-10 py-4 text-lg font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              <Play className="h-5 w-5 fill-current" />
              {highestUnlockedId > 1
                ? `Tiếp Tục Màn ${highestUnlockedId}`
                : 'Bắt Đầu'}
            </button>
            {saveData.totalEggsStolen > 0 && (
              <button
                type="button"
                onClick={handleResetProgress}
                className="text-xs font-medium text-slate-500 hover:text-slate-300 underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Đặt Lại Tiến Trình
              </button>
            )}
          </section>

          {/* Level Select Section */}
          <section id="levels" className="w-full space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {LEVELS.map((lvl) => {
                const prog = saveData.levels[lvl.id];
                const unlocked = prog?.unlocked ?? lvl.id === 1;
                const stars = prog?.stars ?? 0;

                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => startLevel(lvl.id)}
                    className={`group flex flex-col justify-between rounded-xl border p-5 text-left transition-all ${
                      unlocked
                        ? 'border-white/10 bg-[#131C2E] hover:border-amber-400/50 hover:bg-[#172338] cursor-pointer'
                        : 'border-white/5 bg-[#0F1624] opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-mono-tabular">Màn {lvl.id}</span>
                        {!unlocked ? (
                          <Lock className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <div className="flex items-center gap-0.5" aria-label={`${stars} stars`}>
                            {[1, 2, 3].map((idx) => (
                              <Star
                                key={idx}
                                className={`h-3.5 w-3.5 ${
                                  idx <= stars
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-600'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                      <h3 className="font-display text-lg font-semibold text-white group-hover:text-amber-300 transition-colors">
                        {lvl.name}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-400 line-clamp-2">
                        {lvl.subtitle}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-300 font-mono-tabular">
                      <span>
                        {lvl.requiredEggs}/{lvl.eggs.length} Trứng
                      </span>
                      <span>
                        {prog?.bestScore ? `${prog.bestScore} điểm` : `Chuẩn ${lvl.parTime}s`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </main>
      )}

      {/* ACTIVE GAMEPLAY / PAUSE / SUMMARY / GAME OVER */}
      {gameState !== 'TITLE_MENU' && (
        <main className="fixed inset-0 z-10 flex flex-col bg-[#0B1120] p-1 lg:static lg:mx-auto lg:w-full lg:max-w-[1080px] lg:flex-1 lg:justify-center lg:p-2">
          {/* Unobtrusive Top Game HUD */}
          <div className="mb-1.5 sm:mb-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-xl border border-white/10 bg-[#131C2E] px-3 py-1.5 sm:px-4 sm:py-2.5">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-display font-semibold text-white">
                Màn {currentLevel.id}: {currentLevel.name}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  hud.alertLevel === 'ALERT'
                    ? 'text-red-400'
                    : hud.alertLevel === 'SUSPICIOUS'
                    ? 'text-orange-400'
                    : hud.isHidden
                    ? 'text-emerald-400'
                    : 'text-slate-300'
                }`}
              >
                {hud.alertLevel === 'ALERT' ? (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5" />
                    BÁO ĐỘNG
                  </>
                ) : hud.alertLevel === 'SUSPICIOUS' ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    NGHI NGỜ
                  </>
                ) : hud.isHidden ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    ẨN NÁU
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    LÉN LÚT
                  </>
                )}
              </span>
            </div>

            {/* Tabular Game Metrics */}
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-300 font-mono-tabular">
              <span>
                Trứng:{' '}
                <strong className="text-amber-300">
                  {hud.bankedEggs}/{hud.totalEggs}
                </strong>{' '}
                <span className="text-slate-400">(Cần {hud.requiredEggs})</span>
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>
                Tay:{' '}
                <strong className={hud.carryingEgg ? 'text-amber-300' : 'text-slate-200'}>
                  {hud.carryingEgg === 'crown'
                    ? 'Trứng Vương Miện'
                    : hud.carryingEgg === 'golden'
                    ? 'Trứng Vàng'
                    : hud.carryingEgg === 'speckled'
                    ? 'Trứng'
                    : 'Trống'}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>
                Điểm: <strong className="text-white">{hud.score}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>
                Thời gian: <strong className="text-white">{hud.elapsedTime.toFixed(1)}s</strong>
              </span>
            </div>

            {/* Action Affordances */}
            <div className="flex items-center gap-2">
              {hud.atBurrow && hud.bankedEggs >= hud.requiredEggs && (
                <button
                  type="button"
                  onClick={() => actionsRef.current?.triggerExtractOrDrop()}
                  className="hidden lg:inline-flex rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Rút Lui Ngay (E)
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSetChainDashMode(!saveData.chainDashMode)}
                className={`hidden lg:inline-flex rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  saveData.chainDashMode
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-white/10 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
                title="Chuyển đổi giữa Lướt Liên Hoàn (3 lượt) và Lướt Đơn (1 lượt)"
              >
                {saveData.chainDashMode ? 'Lướt Liên Hoàn: Bật' : 'Lướt Liên Hoàn: Tắt'}
              </button>
              <button
                type="button"
                onClick={() => actionsRef.current?.triggerStun()}
                disabled={hud.stunCooldownRatio > 0 || gameState !== 'PLAYING'}
                className="hidden lg:inline-flex rounded-lg border border-sky-400/30 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {hud.stunCooldownRatio > 0
                  ? `Choáng (${(hud.stunCooldownRatio * STUN_COOLDOWN).toFixed(1)}s)`
                  : 'Choáng (F)'}
              </button>
              <button
                type="button"
                onClick={() => actionsRef.current?.triggerDecoy()}
                disabled={hud.decoysLeft <= 0 || gameState !== 'PLAYING'}
                className="hidden lg:inline-flex rounded-lg border border-white/10 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Đá dụ ({hud.decoysLeft})
              </button>
              <button
                type="button"
                aria-label={saveData.muted ? 'Bật Âm Thanh' : 'Tắt Âm Thanh'}
                onClick={handleToggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                {saveData.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                aria-label="Tạm Dừng"
                onClick={handleTogglePause}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Canvas Arena Wrapper — fills all remaining screen space */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
            <GameCanvas
              level={currentLevel}
              gameState={gameState}
              chainDashMode={saveData.chainDashMode}
              resetToken={resetToken}
              actionsRef={actionsRef}
              onHudUpdate={setHud}
              onLevelComplete={handleLevelComplete}
              onPlayerCaught={handlePlayerCaught}
              onTogglePause={handleTogglePause}
            />

            {/* PAUSED MODAL */}
            {gameState === 'PAUSED' && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/75 backdrop-blur-xs p-4">
                <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#131C2E] p-6 text-center shadow-2xl space-y-5">
                  <h2 className="font-display text-2xl font-bold text-white">Tạm Dừng Phi Vụ</h2>
                  <p className="text-sm text-slate-300">
                    Nghỉ lấy hơi trong bóng tối trước khi tiếp tục nước đi tiếp theo.
                  </p>
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
                    >
                      Tiếp Tục Chơi
                    </button>
                    <button
                      type="button"
                      onClick={handleRestartLevel}
                      className="w-full rounded-lg border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      Chơi Lại Màn
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameState('TITLE_MENU')}
                      className="w-full rounded-lg px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      Về Danh Sách Màn
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* LEVEL COMPLETE MODAL */}
            {gameState === 'ROUND_SUMMARY' && roundResult && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/80 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-xl border border-amber-400/30 bg-[#131C2E] p-6 text-center shadow-2xl space-y-5">
                  <div className="flex items-center justify-center gap-2">
                    {[1, 2, 3].map((idx) => (
                      <Star
                        key={idx}
                        className={`h-8 w-8 ${
                          idx <= roundResult.stars
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl font-bold text-white">
                      Hoàn Thành Phi Vụ!
                    </h2>
                    <p className="text-sm text-slate-300">
                      Đã hoàn thành {currentLevel.name} một cách hoàn hảo.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 rounded-lg border border-white/10 bg-[#0E1629] p-4 text-center font-mono-tabular">
                    <div>
                      <div className="text-xs text-slate-400">Trứng</div>
                      <div className="mt-1 text-lg font-semibold text-amber-300">
                        {roundResult.bankedEggs}/{roundResult.totalEggs}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Thời Gian</div>
                      <div className="mt-1 text-lg font-semibold text-white">
                        {roundResult.time.toFixed(1)}s
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Điểm</div>
                      <div className="mt-1 text-lg font-semibold text-emerald-400">
                        {roundResult.score}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    {hasNextLevel && (
                      <button
                        type="button"
                        onClick={() => startLevel(currentLevelId + 1)}
                        className="flex-1 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Màn Tiếp Theo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleRestartLevel}
                      className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        hasNextLevel
                          ? 'border border-white/15 bg-slate-800 text-white hover:bg-slate-700'
                          : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      Chơi Lại
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGameState('TITLE_MENU')}
                    className="text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                  >
                    Về Danh Sách Màn
                  </button>
                </div>
              </div>
            )}

            {/* GAME OVER / CAUGHT MODAL */}
            {gameState === 'GAME_OVER' && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/80 backdrop-blur-xs p-4">
                <div className="w-full max-w-sm rounded-xl border border-red-500/30 bg-[#131C2E] p-6 text-center shadow-2xl space-y-5">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400">
                    <ShieldAlert className="h-6 w-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-display text-2xl font-bold text-white">Bị Bắt!</h2>
                    <p className="text-sm text-slate-300">{caughtReason}</p>
                  </div>
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={handleRestartLevel}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Chơi Lại
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameState('TITLE_MENU')}
                      className="w-full rounded-lg border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      Chọn Màn
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Touch controls: drag anywhere to move, tap the floating button to extract/drop */}
          <TouchPad
            actionsRef={actionsRef}
            canExtract={hud.atBurrow && hud.bankedEggs >= hud.requiredEggs}
            isCarrying={Boolean(hud.carryingEgg)}
          />
        </main>
      )}
    </div>
  );
}
