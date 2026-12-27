// How much of its usual flow every part still has, for a network from net.js.
//
// Two numbers stand at every pipe, both as a share of what usually flows there.
// `offer`: how much could arrive, if the pipe behind took everything. `room`: how
// much could leave, if enough arrived. The smaller one flows. Offers are worked out
// from the supplies forwards, room from the product backwards, in turn until both
// stand still. Each time they start at 1 and only sink, so a ring of water runs
// until something in it is missing. Then every item loses what its other side, its
// drive or its power no longer give, and all of it runs again.
export const DEAD = 0.05;
const EPS = 1e-6, SWEEPS = 3000, TURNS = 100, ROUNDS = 40;

// `amount` is poured over several places that take at most `most[i]` each, weighed
// by `weight[i]`. All rise together, whoever is full stays behind. Returns how high
// it rises: what place `own` could get, if it took everything.
function level(amount, weight, most, own) {
  let rest = amount, open = 0; const list = [];
  for (let i = 0; i < weight.length; i++) { const m = i === own ? 1 : most[i]; list.push([m, weight[i]]); open += weight[i]; }
  list.sort((a, b) => a[0] - b[0]); let at = 0;
  for (const [m, w] of list) { if ((m - at) * open >= rest) return Math.min(1, at + rest / open); rest -= (m - at) * open; at = m; open -= w; }
  return 1;
}
const total = (bundle, of) => { let s = 0; for (const { e, w } of bundle.parts) s += w * of[e.i]; return Math.min(1, s); };
function sum(bundles, of, all) { // what comes together at a node
  let least = 1, s = 0, whole = 0; for (const b of bundles) { const v = total(b, of); if (!b.minor) { s += b.share * v; whole += b.share; } if (!b.aside) least = Math.min(least, v); }
  return all ? least : Math.min(1, s / whole);
}
// What pipe k of bundle b gets of `amount`, or may bring of it.
function part(bundles, b, k, amount, of, all) {
  const own = bundles[b]; let mine = amount;
  if (bundles.length > 1) { if (all) { for (const o of bundles) if (o !== own && !o.aside) mine = Math.min(mine, total(o, of)); } else mine = level(amount, bundles.map((x) => x.share), bundles.map((x) => total(x, of)), b); }
  return own.parts.length === 1 ? mine : level(mine, own.parts.map((x) => x.w), own.parts.map((x) => of[x.e.i]), k);
}

// cut     Map node index -> what it can still do by itself, 0 to 1
// pipes   the same for edges, leaks: what is left behind a hole in one
// gone    supplies that have failed without being an item, `power` or `instrument-air`
// base    the solution of the plant as it usually runs. Without it only the pipes count
export function solve(net, { cut = new Map(), pipes = new Map(), leaks = new Map(), gone = new Set(), base = null } = {}) {
  const N = net.nodes.length, E = net.edges.length, order = (net.order ??= orderOf(net)), back = (net.back ??= [...order].reverse());
  const room = new Float64Array(E).fill(1), offer = new Float64Array(E).fill(1), flow = new Float64Array(E), cap = new Float64Array(N).fill(1), through = new Float64Array(N), out = new Float64Array(N), got = new Float64Array(N);
  for (const [i, v] of cut) cap[i] = v; const own = Float64Array.from(cap), pipe = (e) => pipes.get(e.i) ?? 1; let by = [];
  // One direction, with the other one held still.
  const pass = (list, values, still, from, to, all, allTo) => {
    let moved = 0; const old = Float64Array.from(values); values.fill(1);
    for (let s = 0; s < SWEEPS; s++) { let change = 0;
      for (const n of list) { const ends = n[to]; if (!ends.length) continue; const have = Math.min(cap[n.i], n[from].length ? sum(n[from], values, n[all]) : 1);
        for (let b = 0; b < ends.length; b++) for (let k = 0; k < ends[b].parts.length; k++) { const { e } = ends[b].parts[k], v = Math.min(part(ends, b, k, have, still, n[allTo]), pipe(e)) * (values === offer ? leaks.get(e.i) ?? 1 : 1); change = Math.max(change, Math.abs(values[e.i] - v)); values[e.i] = v; } }
      if (change < EPS) break; }
    for (let i = 0; i < E; i++) moved = Math.max(moved, Math.abs(old[i] - values[i])); return moved;
  };
  for (let round = 0; round < ROUNDS; round++) {
    for (let t = 0; t < TURNS; t++) { const a = pass(order, offer, room, 'needs', 'empties', 'all', 'allOut'), b = pass(back, room, offer, 'empties', 'needs', 'allOut', 'all'); if (t && Math.max(a, b) < 1e-4) break; }
    for (let i = 0; i < E; i++) flow[i] = Math.min(offer[i], room[i]);
    for (const n of net.nodes) { got[n.i] = sum(n.needs, n.needs.length ? offer : flow, n.all); out[n.i] = n.empties.length ? sum(n.empties, room, n.allOut) : 1; if (!n.needs.length) got[n.i] = 1;
      through[n.i] = Math.min(cap[n.i], n.needs.length ? sum(n.needs, flow, n.all) : 1, n.empties.length ? sum(n.empties, flow, false) : 1, out[n.i]); }
    if (!base) break; // the plant as it usually runs
    const next = links(net, base, through, own, gone); by = next.by; let moved = false;
    for (let i = 0; i < N; i++) { const v = round > ROUNDS / 2 ? Math.min(cap[i], next.cap[i]) : next.cap[i]; if (Math.abs(v - cap[i]) > 1e-4) { cap[i] = v; moved = true; } }
    if (!moved) break;
  }
  return { room, flow, offer, cap, through, out, got, by };
}

// What the parts take from each other without a pipe: the other side of the same
// item, the drive, power and air.
function links(net, base, through, own, gone) {
  const cap = Float64Array.from(own), by = [], rel = (n) => (base.through[n.i] > EPS ? Math.min(1, through[n.i] / base.through[n.i]) : 1);
  const lower = (n, v, why) => { if (v < cap[n.i] - EPS) { cap[n.i] = v; by[n.i] = why; } };
  const runs = (id) => Math.min(1, ...net.nodesOf(id).map((n) => Math.min(own[n.i], n.idle ? 1 : rel(n))));
  const given = (s) => Math.max(...s.from.map((f) => (net.items.has(f) ? runs(f) : gone.has(f) ? 0 : 1)));
  for (const n of net.nodes) for (const m of n.servedBy) lower(n, rel(m), { kind: 'side', from: m });
  for (const [id, list] of net.supply) for (const s of list) {
    const v = given(s); if (v > 1 - EPS) continue; const valve = net.items.get(id).kind === 'valve'; if (valve && (v >= DEAD || net.failsTo(id) !== 'closed')) continue;
    for (const n of net.nodesOf(id)) lower(n, valve ? 0 : v, { kind: s.kind === 'power' ? 'power' : 'air', supply: s.from[0] });
  }
  for (const [id, list] of net.drivenBy) for (const d of list) if (net.items.get(d).kind !== 'instrument') { const v = runs(d); for (const n of net.nodesOf(id)) lower(n, v, { kind: 'drive', drive: d }); }
  return { cap, by };
}

function orderOf(net) { // supplies first, so that most changes run through in one sweep
  const seen = new Set(), list = [], roots = [...net.nodes.filter((n) => !n.in.length), ...net.nodes];
  for (const r of roots) { if (seen.has(r)) continue; const stack = [[r, 0]]; seen.add(r); while (stack.length) { const top = stack[stack.length - 1], [n, k] = top; if (k < n.out.length) { top[1]++; const m = n.out[k].to; if (!seen.has(m)) { seen.add(m); stack.push([m, 0]); } } else { list.push(n); stack.pop(); } } }
  return list.reverse();
}
