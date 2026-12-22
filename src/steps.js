// The opening of the page: four steps, a few wheel clicks apart. Scrolling
// decides which step is on; the step itself plays by the clock.
import { clamp, ss, lin, mix } from './story.js';
export const STEPS = ['hero', 'scan', 'build', 'break'];
// Scroll distance in px at which each step starts. One wheel click counts as
// 100 px: the first click opens the drawing, then two clicks per step. Fingers
// travel further than wheels, so touch screens get longer steps.
const touch = matchMedia('(pointer:coarse)').matches;
export const AT = touch ? [0, 90, 430, 770] : [0, 60, 260, 460];
export const TAIL = touch ? 330 : 200; // px the last step stays before the page moves on
export const BACK = 40; // px above a step at which it hands back to the one before
export const DWELL = 650; // ms a step stays at least, however hard someone scrolls
export const RATE = { hero: 1.25, scan: 1.45, build: 1.4, break: 1.15 }; // how fast each step plays
export const FAIL = { hit: 0.95, spread: 2.1, out: 3.7, fix: 5.1, back: 5.7, done: 7.3 };
export const stepAt = (y, now) => { let i = 0; while (i < AT.length - 1 && y >= AT[i + 1] - (now > i ? BACK : 0)) i++; return i; };
const K = {
  hero: { sx: 0, sy: 0.115 }, scan: { az: 0, pol: 0, dist: 71, x: 0, y: 0, z: 0, sx: 0.14, sy: 0 }, build: { sx: 0.165, sy: 0.02 },
  break: { az: -36, pol: 66, dist: 71, x: 0, y: 4.6, z: 0, sx: 0.165, sy: 0.02 }, pump: { az: -47, pol: 66, dist: 33, x: -3.4, y: 2.0, z: 2.0, sx: 0.17, sy: 0.02 },
};
// how each plant likes to be looked at
export const VIEW = { cooling: { az: -32, pol: 60, dist: 63, x: 0.6, y: 1.4, z: 0 }, pharma: { az: -30, pol: 63, dist: 61, x: 0.4, y: 2.4, z: 0 }, distillation: { az: -36, pol: 66, dist: 80, x: 0, y: 6.7, z: 0 }, hydrogen: { az: -33, pol: 59, dist: 57.5, x: -0.6, y: 1.2, z: 1.0 } };
export function camOf(id, compact, plant) { const c = { ...(id === 'hero' || id === 'build' ? VIEW[plant] : {}), ...K[id] }; if (id === 'build') c.dist += 5; if (!compact) return c; c.sx = 0; c.sy = id === 'hero' ? 0.15 : -0.17; c.dist *= id === 'scan' ? 0.54 : 0.76; return c; }
const blend = (a, b, t) => { const o = {}; for (const k in b) o[k] = mix(a[k], b[k], t); return o; };
// t: seconds in this step, from: state when it began, back: arrived by scrolling up
export function play(id, t, { from, compact, split, back, swapped, plant }) {
  const k = camOf(id, compact, plant), o = { split: 0, morph: 1, scan: 2, trace: 0, hit: 0, fail: 0, standby: 0, heal: 0 }; const spin = swapped ? (1 - ss(0, 1.1, t)) * (back ? -20 : 20) : 0;
  if (id === 'hero') { if (swapped) return { ...o, cam: { ...k, az: k.az + spin }, split }; return { ...o, cam: blend(from.cam, k, ss(0, 1, t)), split: mix(from.split, split, ss(0.45, 1.05, t)), morph: mix(from.morph, 1, ss(0, 0.8, t)), trace: 1 - ss(0, 0.5, t) }; }
  if (id === 'scan') { const scan = swapped ? 2 : t < 0.8 ? -0.05 : lin(0.85, 1.9, t) >= 1 ? 2 : lin(0.85, 1.9, t) * 1.04; const c = swapped ? k : blend(from.cam, k, ss(0.05, 0.95, t)); if (compact) c.x = mix(from.cam.x, mix(-9, 9, swapped ? 0.4 : clamp(scan) * (1 - 0.6 * ss(2.0, 3.0, t))), ss(0.1, 0.9, t)); return { ...o, cam: c, split: swapped ? 1 : mix(from.split, 1, ss(0, 0.32, t)), morph: swapped ? 0 : mix(from.morph, 0, ss(0.15, 0.95, t)), scan, trace: swapped ? 1 : ss(1.9, 2.35, t) }; }
  if (id === 'build') { if (back) return { ...o, cam: { ...k, az: k.az + spin } }; return { ...o, cam: blend(camOf('scan', compact), k, ss(0.2, 1.3, t)), split: 1 - ss(0.9, 1.5, t), morph: ss(0.2, 1.1, t), trace: 1 - ss(0.15, 0.6, t) }; }
  // break: all is well, a pump fails, look closer, watch it spread, fix it
  const p = camOf('pump', compact), near = ss(FAIL.hit + 0.35, FAIL.hit + 1.15, t) * (1 - ss(FAIL.spread + 0.2, FAIL.spread + 1.4, t)) + ss(FAIL.fix - 0.4, FAIL.fix + 0.5, t) * (1 - ss(FAIL.back + 0.3, FAIL.back + 1.7, t));
  const c = blend(k, p, near); c.az += spin; return { ...o, cam: c, hit: t > FAIL.hit ? 1 : 0, fail: lin(FAIL.spread, FAIL.out, t), standby: ss(FAIL.fix, FAIL.fix + 0.3, t), heal: lin(FAIL.back, FAIL.done, t) };
}
