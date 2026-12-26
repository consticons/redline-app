// Points and paths on a sheet. A path is a list of corners, both ends included.
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const length = (path) => path.slice(1).reduce((n, p, i) => n + dist(path[i], p), 0);

// The place on a path that is closest to a point: { at, d, part, along }.
// d is the distance, part the piece it lies on, along the way from the start.
export function nearest(path, p) {
  let best = null, run = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], L = dist(a, b), t = L ? Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L))) : 0;
    const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = dist(p, at);
    if (!best || d < best.d - 1e-9) best = { at, d, part: i - 1, along: run + L * t };
    run += L;
  }
  return best;
}
export function middle(path) { // half way along
  let rest = length(path) / 2;
  for (let i = 1; i < path.length; i++) { const L = dist(path[i - 1], path[i]); if (L && rest <= L) return [0, 1].map((k) => path[i - 1][k] + ((path[i][k] - path[i - 1][k]) * rest) / L); rest -= L; }
  return path[0];
}
export function cut(path, p) { // two paths that meet at the place closest to p
  const { at, part } = nearest(path, p), tidy = (list) => { const o = list.filter((q, i) => !i || dist(q, list[i - 1]) > 1e-9); return o.length > 1 ? o : [list[0], list.at(-1)]; };
  return [tidy([...path.slice(0, part + 1), at]), tidy([at, ...path.slice(part + 1)])];
}
