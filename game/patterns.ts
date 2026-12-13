import type { MissionId, Mode } from "./catalog";

export const WIDTH = 360;
export const SHIP_MARGIN = 26;
export const SHIP_SPEED = 372;
export const LANES = [30, 90, 150, 210, 270, 330];
export const HULL = [
  [0, -26], [7, -20], [12, -9], [13, 4], [20, 13], [20, 21],
  [10, 18], [7, 21], [-7, 21], [-10, 18], [-20, 21], [-20, 13],
  [-13, 4], [-12, -9], [-7, -20],
] as const;

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const lerp = (a: number, b: number, n: number) => a + (b - a) * n;

export type Wave = { lane: number; safeX: number; rocks: number[]; drifting: boolean };

export function zoneAt(mode: Mode, elapsed: number): MissionId {
  if (mode !== "endless") return mode;
  if (elapsed >= 46) return "deep";
  return elapsed >= 21 ? "belt" : "earth";
}

export function waveAt(zone: MissionId, index: number, priorLane: number, elapsed: number, random = Math.random): Wave {
  // Each wave reserves two lanes. Neighboring waypoints are at most 60 px apart.
  const lane = index === 0 ? priorLane : clamp(priorLane + Math.floor(random() * 3) - 1, 1, 4);
  const gap = lane - (index % 2);
  const left = LANES.slice(0, gap);
  const right = LANES.slice(gap + 2);
  const available = [...left, ...right];
  let rocks: number[];
  if (zone === "earth") {
    const start = Math.floor(random() * available.length);
    rocks = [available[start]];
    if (elapsed > 6 && index % 3 === 2) rocks.push(available[(start + 2) % available.length]);
  } else if (zone === "belt") {
    const [first, second] = index % 2 ? [left, right] : [right, left];
    rocks = (first.length >= 2 ? first : second).slice(0, elapsed > 12 ? 3 : 2);
  } else {
    rocks = index % 3 === 0 ? available : available.filter((_, i) => i % 2 === index % 2);
  }
  return { lane, rocks, drifting: zone === "deep", safeX: LANES[lane] };
}

export function pacing(mode: Mode, elapsed: number, height: number) {
  const progress = clamp(elapsed / (mode === "endless" ? 84 : 32), 0, 1);
  const initial = mode === "belt" ? 182 : mode === "deep" ? 190 : 153;
  return {
    speed: lerp(initial, mode === "endless" ? 298 : 268, progress) * clamp(height / 415, .66, 1),
    // A 208 px minimum spacing leaves at least .35s to move 60 px after a row clears.
    spacing: lerp(mode === "endless" ? 244 : 226, 208, progress),
  };
}
