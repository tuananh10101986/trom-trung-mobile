export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY' | 'GAME_OVER';

export type ObstacleKind = 'fence' | 'coop' | 'crate' | 'wall';

export interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: ObstacleKind;
}

export interface Point {
  x: number;
  y: number;
}

export type EggTier = 'speckled' | 'golden' | 'crown';

export interface EggSpawn {
  id: string;
  x: number;
  y: number;
  tier: EggTier;
  points: number;
}

export type GuardKind = 'hen' | 'goose';

export interface GuardSpawn {
  id: string;
  kind: GuardKind;
  waypoints: Point[];
  speed: number;
  visionRange: number;
  visionAngle: number; // radians
  pauseAtWaypoints?: number; // seconds
}

export interface DogSpawn {
  id: string;
  x: number;
  y: number;
  hearRadius: number;
  facing: number;
}

export interface LanternSpawn {
  id: string;
  x: number;
  y: number;
  range: number;
  fov: number;
  startAngle: number;
  sweepSpan: number; // radians; 2*Math.PI for full 360 rotation
  speed: number; // rad/sec
}

export interface PortalSpawn {
  id: string;
  pairId: string;
  x: number;
  y: number;
  color: string;
  label: string;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  parTime: number;
  requiredEggs: number;
  startingDecoys: number;
  burrow: Point;
  playerStart: Point;
  obstacles: Obstacle[];
  haystacks: Point[];
  eggs: EggSpawn[];
  guards: GuardSpawn[];
  dogs: DogSpawn[];
  lanterns: LanternSpawn[];
  portals: PortalSpawn[];
}

export interface LevelProgress {
  unlocked: boolean;
  stars: number; // 0-3
  bestScore: number;
  bestTime: number | null;
}

export interface SaveData {
  levels: Record<number, LevelProgress>;
  totalEggsStolen: number;
  muted: boolean;
  chainDashMode: boolean;
}

export interface HudSnapshot {
  bankedEggs: number;
  totalEggs: number;
  requiredEggs: number;
  carryingEgg: EggTier | null;
  score: number;
  elapsedTime: number;
  decoysLeft: number;
  dashCharges: number;
  maxDashCharges: number;
  dashRechargeRatio: number; // 0 = full/idle, 0..1 = progress remaining for next charge
  dashCombo: number;
  stunCooldownRatio: number; // 0 = ready, 1 = just used
  stunnedCount: number;
  isHidden: boolean;
  isSneaking: boolean;
  atBurrow: boolean;
  alertLevel: 'CALM' | 'SUSPICIOUS' | 'ALERT';
  statusHint: string;
}
