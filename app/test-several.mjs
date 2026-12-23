// Several parts down at the same time: the numbers, the red pipes, and the way
// back with one standby after the other.
import fs from 'fs';
import { toPlant } from './adapter.js'; import { derive } from './dependencies.js'; import { model } from './model.js';
import { suggestStandby, dropStandby, keepStandby, withStandby } from './standby.js'; import { nextFix, blockers } from './repair.js';
import * as sim from '../src/engine/sim.js'; import { reasons } from '../src/failure.js';

let bad = 0; const check = (ok, text) => { if (!ok && bad++ < 40) console.log('  !', text); }, near = (a, b) => Math.abs(a - b) < 0.002;
const load = (id) => derive(JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`))).graph, ids = fs.readdirSync('fixtures').sort();
const out = (g, tags, fixed) => sim.solve(model(g), new Set(tags), fixed).out;
let seed = 11; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };

// 1. One standby in a group of several: it replaces one partner, not all, and it
// does not make the rest of the plant stronger.
{
  const bare = dropStandby(load('cooling')), s = suggestStandby(bare, 'CH-101'), kept = keepStandby(s.graph), again = derive(kept).graph, C = s.tag;
  for (const [name, g, fixed] of [['proposed', s.graph, true], ['kept', kept, false], ['kept and derived again', again, false]]) {
    const is = (tags, want) => check(near(out(g, tags, fixed), want), `cooling, ${C} ${name}: ${tags} leaves ${out(g, tags, fixed)}, expected ${want}`);
    is([], 1); is(['CH-101'], 1); is(['CH-102'], 1); is([C], 1);
    is(['CH-101', 'CH-102'], 0.6); is(['CH-101', C], 0.6); is(['CH-101', 'CH-102', C], 0);
    is(['CT-101'], out(bare, ['CT-101'])); is(['CT-101', 'CH-101'], out(bare, ['CT-101'])); // a third chiller does not cool the water for the others
    is(['P-101A', 'P-101B'], 0); is(['P-101A'], 1);
  }
  const p = suggestStandby(bare, 'P-201'), second = suggestStandby(keepStandby(p.graph), p.tag).graph.equipment.at(-1); check(out(p.graph, ['P-201', p.tag], true) === 0, 'a pump and its standby are both down, the plant must stop');
  check(!/standby standby/i.test(second.name), `a standby for a standby is called ${second.name}`);
}

// 2. One more failure never brings more output, one more standby never less.
let sets = 0;
for (const id of ids) {
  let g = dropStandby(load(id)); const plain = model(g);
  for (let k = 0; k < 5; k++) { const r = sim.rank(model(g)).filter((x) => x.lost > 0.005), s = r.length && suggestStandby(g, r[rnd(r.length)].tag); if (s) g = keepStandby(s.graph); }
  const m = model(g), tags = [...g.equipment, ...g.valves].filter((x) => x.tag).map((x) => x.tag), old = new Set([...plain.eq, ...plain.valves].map((x) => x.tag));
  for (let i = 0; i < 1500; i++) {
    const down = new Set(); let last = 1;
    for (let k = 0; k < 4; k++) { down.add(tags[rnd(tags.length)]); const o = sim.solve(m, down).out; sets++; check(o <= last + 1e-6, `${id}: ${[...down]} leaves ${o}, one less leaves ${last}`); last = o; }
    const before = sim.solve(plain, new Set([...down].filter((t) => old.has(t)))).out; check(last > before - 1e-6, `${id}: with standbys ${[...down]} leaves ${last}, without ${before}`);
  }
}

// 3. What is red is exactly what stands still, after every step in any order.
let steps = 0;
for (const id of ids) {
  const P = toPlant(withStandby(load(id))).plant, tags = [...P.eq.filter((e) => !e.hidden), ...P.valves.filter((v) => v.listed)].map((x) => x.tag);
  for (let i = 0; i < 60; i++) {
    const fixed = i % 2 > 0, can = tags.filter((t) => fixed || !P.by[t]?.fix), down = new Set(); let c = sim.standing(P, null), r = null;
    for (let k = 0; k < 6; k++) {
      c = sim.standing(P, c, k % 3 ? Infinity : 0.3, r); r = null;
      const t = down.size && k > 2 ? [...down][rnd(down.size)] : can[rnd(can.length)];
      if (down.has(t)) { down.delete(t); const sol = sim.solve(P, down, fixed); r = sim.revive(P, down, c, undefined, { from: t, sol }); }
      else { down.add(t); c = sim.join(c, sim.cascade(P, t, sim.solve(P, down, fixed), undefined, fixed)); }
      const sol = sim.solve(P, down, fixed), here = `${id} ${fixed ? 'with standby ' : ''}step ${k}, down ${[...down]}`; steps++;
      for (const q of P.pipes) if (fixed || !q.fix) { const red = !!c.pipes[q.id] && !r?.pipes[q.id], dead = sol.svc[q.svc] < 0.05; check(red === dead, `${here}: pipe ${q.id} is ${red ? '' : 'not '}red`); }
      for (const e of P.eq) if (fixed || !e.fix) { const red = c.eq[e.tag] !== undefined && r?.eq[e.tag] === undefined; check(red === (sol.eq[e.tag] < 0.05), `${here}: ${e.tag} is ${red ? '' : 'not '}red`); }
      for (const v of P.valves) if (v.listed) check((c.eq[v.tag] !== undefined && r?.eq[v.tag] === undefined) === down.has(v.tag), `${here}: valve ${v.tag}`);
      check(Number.isFinite(c.end) && c.end >= 0 && sim.begin(c) > -20, `${here}: the clock runs from ${sim.begin(c)} to ${c.end}`);
    }
  }
}

// 4. Any two parts down: one standby after the other until the plant runs again,
// or the parts without a second machine are named.
let pairs = 0, most = 0;
for (const id of ids) {
  const g0 = dropStandby(load(id)), tags = [...g0.equipment, ...g0.valves].filter((x) => x.tag).map((x) => x.tag);
  for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) {
    const down = new Set([tags[i], tags[j]]); let g = g0, n = 0, t; pairs++;
    while ((t = nextFix(model(g), down, false, (x) => !!suggestStandby(g, x)))) { const was = out(g, down); g = keepStandby(suggestStandby(g, t).graph); check(out(g, down) > was - 1e-9, `${id} ${[...down]}: worse with a standby for ${t}`); if (++n > 2) break; }
    const left = blockers(model(g), down, false); most = Math.max(most, n);
    check(n <= 2, `${id} ${[...down]}: ${n} standbys and no end`);
    check(left.length ? left.some((x) => !suggestStandby(g, x)) : near(out(g, down), 1), `${id} ${[...down]}: ends at ${out(g, down)}, still down: ${left}`);
  }
}
console.log(`${sets} sets of failures, ${steps} steps on screen, ${pairs} pairs repaired with at most ${most} standbys`);
// Every machine that stops in a drawing without named flows says what it waits for: a part
// that is down, never itself, and never a name that two machines share.
let said = 0;
for (const id of ids) {
  const g = load(id); for (const s of Object.values(g.services)) s.name = 'Flow from somewhere';
  const twin = g.equipment.find((e) => e.tag !== g.equipment[0].tag); twin.name = g.equipment[0].name;
  const m = model(g), tags = m.eq.map((e) => e.tag);
  for (const a of tags) for (const b of tags) {
    const down = new Set([a, b]), sol = sim.solve(m, down);
    for (const t of tags) if (!down.has(t) && sol.eq[t] < 0.05) {
      const why = reasons(m, sol, down, t); said++;
      check(why.startsWith('Waits for ') && [...down].some((d) => why.endsWith(d) || why.slice(10).toLowerCase() === m.by[d].name.toLowerCase()), `${id}, ${a} and ${b} down: ${t} says "${why}"`);
      check(why.slice(10).toLowerCase() !== m.by[t].name.toLowerCase(), `${id}: ${t} waits for itself`);
    }
  }
}
check(said > 1000, `only ${said} reasons looked at`);

console.log(bad ? `${bad} problems` : 'several failures pass'); process.exit(bad ? 1 : 0);
