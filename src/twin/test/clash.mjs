// Checks a finished layout from outside: does any pipe run through another pipe or through
// a machine? Shares no code with route.js, so that a mistake there cannot hide itself.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], clamp = (v) => Math.min(1, Math.max(0, v));

// Shortest distance between two straight pieces.
export function gap(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s = 0, t = 0;
  if (a < 1e-12) t = e < 1e-12 ? 0 : clamp(f / e);
  else {
    const c = dot(d1, r); if (e < 1e-12) s = clamp(-c / a);
    else { const b = dot(d1, d2), den = a * e - b * b; s = den > 1e-9 ? clamp((b * f - c * e) / den) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); } }
  }
  const x = [0, 1, 2].map((k) => p1[k] + d1[k] * s - p2[k] - d2[k] * t); return Math.sqrt(dot(x, x));
}

// How deep a pipe point lies inside a machine, 0 outside. Round machines are round.
function inside(L, p, r) {
  const { size, foot, at } = L, x = Math.abs(p[0] - at[0]), z = Math.abs(p[2] - at[2]); if (p[1] - r > foot.h) return 0;
  if (size.form === 'standing' && (size.count || 1) === 1) { const top = size.h, over = size.d / 2 + r - Math.hypot(x, z); return p[1] - r < top ? Math.max(0, over) : 0; }
  return Math.max(0, Math.min(foot.w / 2 + r - x, foot.l / 2 + r - z, foot.h + r - p[1]));
}

// The parts of a straight piece that lie outside a ball.
function outside(a, b, c, R) {
  const d = sub(b, a), f = sub(a, c), A = dot(d, d), B = 2 * dot(f, d), C = dot(f, f) - R * R, D = B * B - 4 * A * C, at = (t) => a.map((v, k) => v + d[k] * t);
  if (A < 1e-12 || D <= 0) return C < 0 ? [] : [[a, b]];
  const t0 = (-B - Math.sqrt(D)) / (2 * A), t1 = (-B + Math.sqrt(D)) / (2 * A);
  if (t1 <= 0 || t0 >= 1) return [[a, b]];
  return [...(t0 > 0 ? [[a, at(t0)]] : []), ...(t1 < 1 ? [[at(t1), b]] : [])];
}

// Where two pipes are meant to touch: they end at the same branch or fitting.
function meet(plant, places, p, q) {
  const kind = new Map(plant.items.map((i) => [i.id, i.kind]));
  return [p.from.item, p.to.item].filter((id) => (id === q.from.item || id === q.to.item) && kind.get(id) !== 'equipment').map((id) => places.items[id]?.at).filter(Boolean);
}

export function clashes(plant, places, slack = 0.015) {
  const found = [], pieces = [], cell = 4, squares = new Map(), ends = new Map(plant.pipes.map((p) => [p.id, p]));
  for (const [id, L] of Object.entries(places.pipes)) for (let i = 1; i < L.path.length; i++) pieces.push({ id, run: L.run, r: L.radius, a: L.path[i - 1], b: L.path[i] });
  const over = (s, fn) => { const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - 0.5) / cell), x1 = Math.floor((Math.max(s.a[0], s.b[0]) + 0.5) / cell), z0 = Math.floor((Math.min(s.a[2], s.b[2]) - 0.5) / cell), z1 = Math.floor((Math.max(s.a[2], s.b[2]) + 0.5) / cell); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) fn(`${x} ${z}`); };
  const pairs = new Set();
  pieces.forEach((s, i) => over(s, (k) => { const list = squares.get(k) || squares.set(k, []).get(k); for (const j of list) { const o = pieces[j]; if (o.run === s.run || pairs.has(i * 1e6 + j)) continue; pairs.add(i * 1e6 + j); let mine = [[s.a, s.b]], theirs = [[o.a, o.b]]; for (const c of meet(plant, places, ends.get(s.id), ends.get(o.id))) { const R = 2 * (s.r + o.r) + 0.1; mine = mine.flatMap(([u, v]) => outside(u, v, c, R)); theirs = theirs.flatMap(([u, v]) => outside(u, v, c, R)); }
      let g = Infinity; for (const [u, v] of mine) for (const [w, x] of theirs) g = Math.min(g, gap(u, v, w, x) - s.r - o.r); if (g < -slack) found.push({ pipe: s.id, other: o.id, deep: -g }); } if (list.at(-1) !== i) list.push(i); }));
  const machines = Object.entries(places.items).filter(([, L]) => L.size);
  for (const s of pieces) { const len = Math.hypot(...sub(s.b, s.a)), n = Math.max(1, Math.ceil(len / 0.1)), p = ends.get(s.id), whole = places.pipes[s.id].path; for (const [id, L] of machines) { if (Math.min(s.a[0], s.b[0]) > L.at[0] + L.foot.w || Math.max(s.a[0], s.b[0]) < L.at[0] - L.foot.w || Math.min(s.a[2], s.b[2]) > L.at[2] + L.foot.l || Math.max(s.a[2], s.b[2]) < L.at[2] - L.foot.l) continue;
    // A pipe starts a little inside its own machine: that bit at its end does not count.
    const own = [p.from.item === id && whole[0], p.to.item === id && whole.at(-1)].filter(Boolean); let parts = [[s.a, s.b]]; for (const c of own) parts = parts.flatMap(([u, v]) => outside(u, v, c, s.r + 0.2));
    let deep = 0; for (const [u, v] of parts) for (let i = 0; i <= n; i++) deep = Math.max(deep, inside(L, u.map((x, k) => x + ((v[k] - x) * i) / n), s.r)); if (deep > slack) found.push({ pipe: s.id, machine: id, own: own.length > 0, deep }); } }
  for (let i = 0; i < machines.length; i++) for (let j = i + 1; j < machines.length; j++) { const [a, A] = machines[i], [b, B] = machines[j]; if (Math.abs(A.at[0] - B.at[0]) < (A.foot.w + B.foot.w) / 2 - slack && Math.abs(A.at[2] - B.at[2]) < (A.foot.l + B.foot.l) / 2 - slack) found.push({ machine: a, other: b, deep: 1 }); }
  return found;
}
