// The failure model. A plant is a set of services (cooling water, air, feed…).
// Each service is a chain of groups in series; the members of a group work in
// parallel and add up. A service delivers as much as its weakest group, and
// equipment only runs if the services it needs run. A service also stops when
// every service it runs into has stopped: the flow has nowhere to go.
const HOURS = 8760;
export const LIMIT = { water: 3, gas: 25 }; // usual design velocity in m/s

export function solve(pl, down = new Set(), fixed = false) {
  const S = pl.services, svc = {}, eq = {}, died = {}; let order = 0; for (const k in S) svc[k] = 1; for (const e of pl.eq) eq[e.tag] = down.has(e.tag) ? 0 : 1; for (const v of pl.valves) if (v.listed) eq[v.tag] = down.has(v.tag) ? 0 : 1;
  for (let it = 0; it < 200; it++) { let ch = false;
    for (const e of pl.eq) if (!down.has(e.tag)) { const n = pl.needs[e.tag]; const f = n ? Math.min(...n.map((s) => svc[s])) : 1; const st = pl.stops?.[e.tag]; const c = f < 0.05 || (st && st.some((s) => svc[s] < 0.05)) ? 0 : Math.min(1, f); if (Math.abs(c - eq[e.tag]) > 1e-9) { eq[e.tag] = c; ch = true; } }
    for (const k in S) { let c = Infinity; for (const g of S[k].groups) { let sum = 0; const m = fixed && g.fix ? { ...g.m, ...g.fix } : g.m; for (const t in m) sum += m[t] * (eq[t] ?? svc[t] ?? 1); // a branch with several machines is a service itself
      if (g.bypass) sum = Math.max(sum, 1); c = Math.min(c, sum); } for (const u of [S[k].upstream || []].flat()) c = Math.min(c, svc[u]); const blocked = c >= 0.05 && !!S[k].into?.every((t) => svc[t] < 0.05); if (blocked) c = 0; if (S[k].follows) c = svc[S[k].follows]; c = Math.min(1, c); if (Math.abs(c - svc[k]) > 1e-9) { svc[k] = c; ch = true; if (c < 0.05) died[k] ??= { order: order++, blocked }; } }
    if (!ch) break; }
  return { svc, eq, died, out: svc[pl.product] };
}
export const mtbfOf = (pl, tag) => pl.by[tag]?.mtbf || pl.by[tag]?.cat.mtbf || 8;
export const pFail = (mtbf, years = 1) => 1 - Math.exp(-years / mtbf);

// Take every part out once and see what is left of the output.
export function rank(pl, fixed = false) {
  const base = solve(pl, new Set(), fixed).out, list = []; const tags = [...pl.eq.filter((e) => !e.hidden && (!e.fix || fixed)).map((e) => e.tag), ...pl.valves.filter((v) => v.listed).map((v) => v.tag)];
  for (const t of tags) { const m = mtbfOf(pl, t); if (!m || (pl.by[t] && !pl.by[t].cat.mtbf)) continue; const lost = base - solve(pl, new Set([t]), fixed).out, p = pFail(m); list.push({ tag: t, name: nameOf(pl, t), lost, p, mtbf: m, score: p * lost }); }
  return list.sort((a, b) => b.score - a.score || b.p - a.p);
}
export const nameOf = (pl, t) => pl.by[t]?.name || pl.valves.find((v) => v.tag === t)?.name || t;

export function velocities(pl, demand = 1) {
  return pl.pipes.filter((q) => pl.services[q.svc]?.flow && !q.fix && q.main).map((q) => { const s = pl.services[q.svc], share = q.share ?? 1, A = (Math.PI / 4) * (q.dn / 1000) ** 2, v = (s.flow * share * demand) / 3600 / A; return { id: q.id, dn: q.dn, v, limit: LIMIT[s.medium], use: v / LIMIT[s.medium], medium: s.medium }; });
}
export function bottleneck(pl, fixed = false) { // equipment group or pipe with the least headroom
  let best = null; for (const k in pl.services) { const s = pl.services[k]; for (const g of s.groups) { if (g.bypass) continue; const M = fixed && g.fix ? { ...g.m, ...g.fix } : g.m, sum = Object.values(M).reduce((a, b) => a + b, 0); if (!best || sum < best.cap) best = { kind: 'group', name: g.name, tags: Object.keys(M), cap: sum }; } }
  const q = velocities(pl).filter((x) => x.id === pl.limitPipe)[0]; if (q && 1 / q.use < best.cap) return { kind: 'pipe', id: q.id, dn: q.dn, v: q.v, limit: q.limit, cap: 1 / q.use, tags: [] }; return best; }
export const unprotected = (pl) => pl.eq.filter((e) => e.cat.vessel && !e.o.psv).map((e) => e.tag);

// Walk the failure through the piping: which pipe turns red, from where, when.
export function cascade(pl, tag, sol, speed = 9, fixed = false) { const on = (x) => fixed || !x.fix; // with fixed, the standby parts are there and can fail too
 
  const hitEq = (t) => (sol.eq[t] ?? 1) < 0.05, pipes = {}, eq = {}; const dead = (q) => { const s = sol.svc[q.svc]; return s !== undefined && s < 0.05; }; const heap = [];
  const push = (t, fn) => { heap.push([t, fn]); heap.sort((a, b) => a[0] - b[0]); };
  const ignEq = (t, time) => { if (!t || eq[t] !== undefined) return; if (t !== tag && !hitEq(t)) { const e = pl.by[t]; if (e && !on(e)) return; eq[t] ??= undefined; if (!pl.pipes.some((q) => (q.from === t || q.to === t) && dead(q))) return; } if (t === tag || hitEq(t)) eq[t] = time; else (passed[t] ??= time); for (const q of pl.pipes) if (on(q) && dead(q)) { if (q.from === t) push(time + 0.15, () => ignPipe(q, 0, time + 0.15)); if (q.to === t) push(time + 0.15, () => ignPipe(q, 1, time + 0.15)); } };
  const passed = {};
  const ignPipe = (q, s, time) => { if (pipes[q.id]) return; pipes[q.id] = { s, t: time }; const at = (x) => time + (Math.abs(x - s) * q.len) / speed; for (const [E, x, j] of [[q.from, 0, q.ja], [q.to, 1, q.jb]]) { if (E && passed[E] === undefined) push(at(x), () => ignEq(E, at(x))); if (j && dead(pl.pb[j.id])) push(at(x), () => ignPipe(pl.pb[j.id], j.s, at(x))); } for (const o of pl.pipes) if (on(o) && dead(o)) { if (o.ja?.id === q.id) push(at(o.ja.s), () => ignPipe(o, 0, at(o.ja.s))); if (o.jb?.id === q.id) push(at(o.jb.s), () => ignPipe(o, 1, at(o.jb.s))); } };
  const v = pl.valves.find((x) => x.tag === tag && x.listed); if (v) { eq[tag] = 0; const q = pl.pb[v.on]; if (dead(q)) push(0, () => ignPipe(q, v.s, 0)); } else ignEq(tag, 0);
  let end = 0; while (heap.length) { const [t, f] = heap.shift(); end = Math.max(end, t); f(); }
  const tail = () => Math.max(end, ...Object.values(pipes).map((p) => p.t), 0);
  for (const e of pl.eq) if (hitEq(e.tag) && eq[e.tag] === undefined) eq[e.tag] = tail() + 0.4; for (const q of pl.pipes) if (on(q) && dead(q) && !pipes[q.id]) pipes[q.id] = { s: 0, t: tail() * 0.6 };
  for (const id in pipes) end = Math.max(end, pipes[id].t + pl.pb[id].len / speed * Math.max(pipes[id].s, 1 - pipes[id].s)); return { pipes, eq: Object.fromEntries(Object.entries(eq).filter(([, t]) => t !== undefined)), end };
}

// The way back: a standby machine starts and the flow returns from there.
export function revive(pl, tag, c, speed = 9) {
  const fix = pl.eq.find((e) => e.fix).tag, dead = (id) => c.pipes[id] !== undefined, pipes = {}, eq = {}, seen = {}, heap = []; const push = (t, f) => { heap.push([t, f]); heap.sort((a, b) => a[0] - b[0]); };
  const goEq = (t, time) => { if (seen[t] !== undefined || t === tag) return; seen[t] = time; if (c.eq[t] !== undefined) eq[t] = time; for (const q of pl.pipes) if (dead(q.id) || (t === fix && q.fix)) { if (q.from === t) push(time + 0.1, () => goPipe(q, 0, time + 0.1)); if (q.to === t) push(time + 0.1, () => goPipe(q, 1, time + 0.1)); } };
  const goPipe = (q, s, time) => { if (pipes[q.id]) return; pipes[q.id] = { s, t: time }; const at = (x) => time + (Math.abs(x - s) * q.len) / speed; for (const [E, x, j] of [[q.from, 0, q.ja], [q.to, 1, q.jb]]) { if (E) push(at(x), () => goEq(E, at(x))); if (j && dead(j.id)) push(at(x), () => goPipe(pl.pb[j.id], j.s, at(x))); } for (const o of pl.pipes) if (dead(o.id)) { if (o.ja?.id === q.id) push(at(o.ja.s), () => goPipe(o, 0, at(o.ja.s))); if (o.jb?.id === q.id) push(at(o.jb.s), () => goPipe(o, 1, at(o.jb.s))); } };
  goEq(fix, 0); let end = 0; while (heap.length) { const [t, f] = heap.shift(); end = Math.max(end, t); f(); }
  for (const id in c.pipes) pipes[id] ??= { s: 0, t: end }; for (const t in c.eq) if (t !== tag) eq[t] ??= end; for (const id in pipes) end = Math.max(end, pipes[id].t + (pl.pb[id].len / speed) * Math.max(pipes[id].s, 1 - pipes[id].s)); return { pipes, eq, end };
}
