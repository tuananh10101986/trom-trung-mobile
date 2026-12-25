import { Obstacle, Point } from '../types/game';

/**
 * Ray-vs-AABB intersection returning distance along ray [0..maxDist], or maxDist if no hit.
 */
export function castRayAgainstObstacles(
  originX: number,
  originY: number,
  angle: number,
  maxDist: number,
  obstacles: Obstacle[],
  arenaW: number,
  arenaH: number,
  wallT: number
): Point {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let closest = maxDist;

  // Arena inner walls
  if (dx < -1e-6) {
    const t = (wallT - originX) / dx;
    if (t > 0 && t < closest) closest = t;
  } else if (dx > 1e-6) {
    const t = (arenaW - wallT - originX) / dx;
    if (t > 0 && t < closest) closest = t;
  }
  if (dy < -1e-6) {
    const t = (wallT - originY) / dy;
    if (t > 0 && t < closest) closest = t;
  } else if (dy > 1e-6) {
    const t = (arenaH - wallT - originY) / dy;
    if (t > 0 && t < closest) closest = t;
  }

  // Obstacles
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const tMinX = (o.x - originX) / (Math.abs(dx) < 1e-8 ? 1e-8 : dx);
    const tMaxX = (o.x + o.w - originX) / (Math.abs(dx) < 1e-8 ? 1e-8 : dx);
    const t1 = Math.min(tMinX, tMaxX);
    const t2 = Math.max(tMinX, tMaxX);

    const tMinY = (o.y - originY) / (Math.abs(dy) < 1e-8 ? 1e-8 : dy);
    const tMaxY = (o.y + o.h - originY) / (Math.abs(dy) < 1e-8 ? 1e-8 : dy);
    const t3 = Math.min(tMinY, tMaxY);
    const t4 = Math.max(tMinY, tMaxY);

    const tEnter = Math.max(t1, t3);
    const tExit = Math.min(t2, t4);

    if (tExit >= 0 && tEnter <= tExit && tEnter > 0 && tEnter < closest) {
      closest = tEnter;
    }
  }

  return {
    x: originX + dx * closest,
    y: originY + dy * closest,
  };
}

/**
 * Checks whether a point (targetX, targetY) is inside a guard/lantern cone AND unobstructed by obstacles.
 */
export function isPointVisibleInCone(
  originX: number,
  originY: number,
  facing: number,
  fov: number,
  range: number,
  targetX: number,
  targetY: number,
  obstacles: Obstacle[]
): boolean {
  const vx = targetX - originX;
  const vy = targetY - originY;
  const distSq = vx * vx + vy * vy;
  if (distSq > range * range) return false;

  const dist = Math.sqrt(distSq);
  if (dist < 4) return true;

  const angleToTarget = Math.atan2(vy, vx);
  let diff = angleToTarget - facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  if (Math.abs(diff) > fov * 0.5) return false;

  // Check obstacle occlusion along the ray
  const dx = vx / dist;
  const dy = vy / dist;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const tMinX = (o.x - originX) / (Math.abs(dx) < 1e-8 ? 1e-8 : dx);
    const tMaxX = (o.x + o.w - originX) / (Math.abs(dx) < 1e-8 ? 1e-8 : dx);
    const t1 = Math.min(tMinX, tMaxX);
    const t2 = Math.max(tMinX, tMaxX);

    const tMinY = (o.y - originY) / (Math.abs(dy) < 1e-8 ? 1e-8 : dy);
    const tMaxY = (o.y + o.h - originY) / (Math.abs(dy) < 1e-8 ? 1e-8 : dy);
    const t3 = Math.min(tMinY, tMaxY);
    const t4 = Math.max(tMinY, tMaxY);

    const tEnter = Math.max(t1, t3);
    const tExit = Math.min(t2, t4);

    if (tExit >= 0 && tEnter <= tExit && tEnter > 0 && tEnter < dist - 4) {
      return false;
    }
  }

  return true;
}

/**
 * Generates polygon points for a wall-occluded vision cone.
 */
export function buildVisionConePolygon(
  originX: number,
  originY: number,
  facing: number,
  fov: number,
  range: number,
  obstacles: Obstacle[],
  arenaW: number,
  arenaH: number,
  wallT: number,
  steps = 26
): Point[] {
  const points: Point[] = [{ x: originX, y: originY }];
  const startAngle = facing - fov * 0.5;
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (fov * i) / steps;
    points.push(
      castRayAgainstObstacles(originX, originY, a, range, obstacles, arenaW, arenaH, wallT)
    );
  }
  return points;
}

/**
 * Smooth circle-vs-AABB collision resolution.
 */
export function resolveCircleRectCollision(
  cx: number,
  cy: number,
  radius: number,
  rect: Obstacle
): Point {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: cx, y: cy };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 1e-5) {
    const overlap = radius - dist;
    return {
      x: cx + (dx / dist) * overlap,
      y: cy + (dy / dist) * overlap,
    };
  }

  // Center is inside rect; push out along shallowest axis
  const leftPen = cx - rect.x;
  const rightPen = rect.x + rect.w - cx;
  const topPen = cy - rect.y;
  const bottomPen = rect.y + rect.h - cy;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
  if (minPen === leftPen) return { x: rect.x - radius, y: cy };
  if (minPen === rightPen) return { x: rect.x + rect.w + radius, y: cy };
  if (minPen === topPen) return { x: cx, y: rect.y - radius };
  return { x: cx, y: rect.y + rect.h + radius };
}
