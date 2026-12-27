// The controls beside the plant. From top to bottom: what the plant delivers, what
// has failed and what helps, a search with the weakest points or the part that was
// picked, what Redline decided itself, and saving.
// The panel only shows and asks. What a failure does is worked out in plant-view.js.
import './panel.css';
import { el, icon } from './ui.js';
import * as sim from '../src/engine/sim.js';
import { TYPES } from '../src/scene/types.js';
import { low } from '../src/names.js';
import { neighbours } from './neighbours.js';
import { decisionsOf, weigh, hangsOn } from './decisions.js';

const pct = (v) => Math.round(v * 100) + '%';
const ALL = 0.95, SOME = 0.005; // share of the output: from here a loss stops the plant, below it nobody notices
const FIRST = { all: 4, some: 3 }, FOUND = 8, ALIKE = 3; // rows before "Show all", hits of a search, equal decisions from which on they share one line

export class Panel {
  constructor(view) {
    Object.assign(this, { view, list: [], more: new Set() });
    this.outName = el('span'); this.outValue = el('b'); this.outBar = el('u'); this.meter = el('div', { class: 'meter big' }, this.outName, this.outValue, el('i', {}, this.outBar));
    this.why = el('button', { class: 'why', onclick: () => this.showReasons() }); this.hangs = el('div', { class: 'hangs' });
    this.wait = el('p', { class: 'wait', role: 'status', tabindex: -1 }, this.waits = el('span'), el('i', {}, this.fill = el('u')));
    this.now = el('div', { class: 'p-now' }, this.why, this.wait, this.actions = el('div', { class: 'actions' }), this.hangs);
    this.search = el('input', { type: 'search', placeholder: 'Find a part', 'aria-label': 'Find a part by its tag or name', autocomplete: 'off', spellcheck: 'false', oninput: () => this.drawRank(), onkeydown: (e) => { if (e.key === 'Enter') this.rank.querySelector('button')?.click(); if (e.key === 'Escape') { this.search.value = ''; this.drawRank(); } } });
    this.parts = el('div', { class: 'p-parts' }, el('label', { class: 'p-find' }, icon('M13.5 13.5L17.5 17.5M9 3.5A5.5 5.5 0 1 1 9 14.5A5.5 5.5 0 1 1 9 3.5'), this.search), this.rank = el('div', { id: 'rank' }));
    this.card = el('div', { class: 'p-card' });
    this.decided = el('details', { class: 'decided' }); this.said = el('p', { class: 'p-said', role: 'status' });
    this.keep = el('div', { class: 'keep' });
    this.node = el('div', { class: 'lab-r pan' }, this.meter, this.now, this.card, this.parts, this.said, this.decided, this.keep, el('p', { class: 'note' }, 'A demonstration, not a safety analysis. The plant is drawn from the plan, it is not to scale.'));
    this.reasons = el('dialog', { class: 'reasons', 'aria-label': 'Why the machines stand still' });
  }
  // uncertain: what the reading was not sure about. example: a prepared result, its goal is known.
  // decide(option): takes one of the options over. link(tag): where a part can be corrected.
  open({ uncertain = [], example = false, decide, link }) {
    Object.assign(this, { uncertain, example, decide, link, note: null, more: new Set() }); this.search.value = ''; this.decided.open = false; this.node.scrollTop = 0; this.look();
  }
  close() { this.weighing?.abort(); if (this.reasons.open) this.reasons.close(); this.keep.replaceChildren(); this.list = []; }

  // The plant or its doubts have changed: which decisions are left, and which of them matter?
  look() {
    this.weighing?.abort(); const { signal } = (this.weighing = new AbortController()), graph = this.view.drawn; this.weighed = false; this.list = decisionsOf(graph, this.uncertain, { example: this.example }); this.draw();
    (async () => { // in small steps, a large plant takes a moment
      for (const d of this.list) { await new Promise((r) => setTimeout(r)); if (signal.aborted) return; weigh(d, graph); }
      this.weighed = true; if (this.list.length) this.draw();
    })().catch((e) => console.warn(e));
  }

  output(value, bad) { this.outValue.textContent = pct(value); this.outBar.style.transform = `scaleX(${value})`; this.meter.classList.toggle('bad', bad); }
  progress(p) { this.fill.style.transform = `scaleX(${p})`; }

  draw() {
    const at = this.node.contains(document.activeElement) && document.activeElement, key = at?.dataset?.k, v = this.view; if (!v.plant || !this.link) return;
    const picked = v.sel && !v.building; v.hover = null; // its row may be gone

    this.card.hidden = !picked; this.parts.hidden = !!picked; this.node.classList.toggle('picked', !!picked);
    this.drawNow(!!picked); this.card.replaceChildren(...(picked ? this.about(v.sel) : [])); this.drawRank(); this.drawDecided(); this.drawSaid();
    if (at && !at.isConnected) ((key && [...this.node.querySelectorAll('[data-k]')].find((n) => n.dataset.k === key && n.offsetParent)) || (v.building ? this.wait : picked ? this.card.querySelector('button') : this.actions.querySelector('button')))?.focus({ preventScroll: true }); // the button was built again under the keyboard
  }

  // --- what is down, and what helps ---
  halted() { const v = this.view; return v.down.size ? v.plant.eq.filter((e) => !e.hidden && (!e.fix || v.fixed) && !v.down.has(e.tag) && v.solution.eq[e.tag] < 0.05).map((e) => e.tag) : []; }
  drawNow(picked) {
    const v = this.view, n = this.halted().length, btn = (text, k, onclick, ghost) => el('button', { class: ghost ? 'btn ghost' : 'btn', 'data-k': k, onclick }, ...[text].flat()), out = [];
    if (this.reasons.open) this.reasons.close();
    this.why.hidden = !n || picked; this.why.replaceChildren(el('span', {}, `${n} more ${n === 1 ? 'machine stands' : 'machines stand'} still`), el('b', {}, 'Why'));
    this.wait.hidden = !v.building; this.waits.textContent = v.waitText ?? ''; if (v.building && !this.busy) this.progress(0); this.busy = !!v.building;
    if (v.building || picked) { /* one thing at a time */ }
    else if (v.down.size) {
      const one = v.down.size === 1, [first] = v.down, next = v.next();
      if (next) out.push(btn(`Add a ${low(next.name)}`, 'fix', () => (next.ready ? v.setFixed(true, next.tag) : v.addStandby(next))));
      if (v.fixed && [...v.down].some((t) => v.covered(t))) out.push(btn(v.takeOut(), 'out', () => v.setFixed(false), true));
      out.push(one ? btn(['Start ', el('span', {}, first, ' '), 'again'], 'start', () => v.startAll(), true) : btn('Start all again', 'start', () => v.startAll(), true));
    } else {
      const weak = v.whole() > 0.05 && this.ranked().find((r) => r.lost > SOME);
      if (weak) out.push(btn('Stop the weakest point', 'weak', () => v.stop(weak.tag)));
      if (v.fixed) out.push(btn(v.takeOut(), 'out', () => v.setFixed(false), true));
    }
    const ghosts = out.filter((b) => b.classList.contains('ghost')); if (ghosts.length % 2) ghosts[0].classList.add('row'); // two side by side
    this.actions.hidden = !out.length; this.actions.replaceChildren(...out); this.drawHangs(picked || !!v.building);
  }
  // Does this result hang on something Redline decided or assumed? Then it says so right here.
  drawHangs(off) {
    const v = this.view, on = !off && v.down.size && !v.fixed, h = on && hangsOn(this.list, v.down, v.solution.out), f = on && !h && v.footing();
    this.hangs.hidden = !h && !f && (off || v.whole() > 0.05 || !!v.down.size); if (this.hangs.hidden) return this.hangs.replaceChildren();
    if (f) return this.hangs.replaceChildren(el('p', {}, el('b', {}, f.hand ? 'By hand. ' : 'This hangs on an assumption. '), f.hand ?? f.assumed));
    if (!h) return this.hangs.replaceChildren(el('p', {}, el('b', {}, 'Nothing reaches the output.'), ' A pipe may be missing or run the wrong way.'), el('a', { class: 'p-link', href: this.link('') }, 'Correct the drawing'));
    const mine = h.decision.options.find((o) => o.chosen);
    this.hangs.replaceChildren(el('p', {}, el('b', {}, 'This hangs on a decision. '), h.decision.text, mine ? ` Redline decided: ${mine.label}.` : ''),
      el('button', { class: 'p-link', 'data-k': 'hangs', onclick: () => this.take(h.decision, h.option) }, `${h.option.label}: then ${pct(h.would)} ${h.would < 0.995 ? 'remain' : 'stay'}`));
  }
  showReasons() {
    const v = this.view, P = v.plant, row = (t) => el('li', { class: v.down.has(t) ? 'failed' : null }, el('b', {}, t), el('span', {}, sim.nameOf(P, t)), el('em', {}, v.why(v.solution, t)));
    this.reasons.replaceChildren(el('div', { class: 'reasons-h' }, el('h2', {}, 'What stands still'), el('button', { onclick: () => this.reasons.close() }, 'Close')), el('ol', {}, [...v.down, ...this.halted()].map(row)));
    this.reasons.onclick = (e) => { const b = this.reasons.getBoundingClientRect(); if (e.target === this.reasons && (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right)) this.reasons.close(); }; // beside the list
    this.reasons.showModal();
  }

  // --- the parts ---
  // Every part that is shown and can fail, the weakest first.
  ranked() {
    const v = this.view, P = v.plant, shown = (t) => (P.by[t] ? !P.by[t].hidden : P.valves.some((x) => x.tag === t && x.listed));
    return v.calc.rank(v.fixed).filter((r) => shown(r.tag)).map((r) => ({ ...r, name: sim.nameOf(P, r.tag) }));
  }
  row(tag, name, extra, down) {
    const v = this.view; return el('li', {}, el('button', { class: down ? 'down' : null, 'data-k': `row ${tag}`, onclick: () => v.select(tag), onmouseenter: () => (v.hover = tag), onmouseleave: () => (v.hover = null) }, el('b', {}, tag), el('span', {}, name === tag ? '' : name), extra ? el('em', {}, extra) : null));
  }
  drawRank() {
    const v = this.view, P = v.plant, words = this.search.value.trim().toLowerCase(), flat = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!P) return; // still being built
    if (words) {
      const all = [...P.eq.filter((e) => !e.hidden && (!e.fix || v.fixed)), ...P.valves.filter((x) => x.listed && (!x.fix || v.fixed))], q = flat(words);
      const hits = all.filter((e) => (q && flat(e.tag).includes(q)) || e.name?.toLowerCase().includes(words)).sort((a, b) => flat(b.tag).startsWith(q) - flat(a.tag).startsWith(q));
      return this.rank.replaceChildren(hits.length ? el('ol', {}, hits.slice(0, FOUND).map((e) => this.row(e.tag, e.name || sim.nameOf(P, e.tag), v.down.has(e.tag) ? 'Failed' : '', v.down.has(e.tag)))) : el('p', { class: 'rank-n' }, 'No part has this tag or name.'), hits.length > FOUND ? el('p', { class: 'rank-n' }, `${hits.length - FOUND} more. Type a little more of the tag.`) : '');
    }
    const whole = v.whole() || 1, list = this.ranked(), down = [...v.down], rest = list.filter((r) => !v.down.has(r.tag)), group = (title, k, rows, extra) => {
      if (!rows.length) return null; const n = FIRST[k] ?? 0, open = this.more.has(k) || rows.length <= n + 1, shown = open ? rows : rows.slice(0, n);
      return el('section', {}, el('h2', {}, title, el('small', {}, String(rows.length))), el('ol', {}, shown.map((r) => this.row(r.tag, r.name, extra?.(r)))), open ? null : el('button', { class: 'p-more', 'data-k': `more ${k}`, onclick: () => { this.more.add(k); this.draw(); } }, n ? `Show all ${rows.length}` : 'Show them'));
    };
    const all = rest.filter((r) => r.lost / whole >= ALL), some = rest.filter((r) => r.lost / whole < ALL && r.lost > SOME), none = rest.filter((r) => r.lost <= SOME);
    this.rank.replaceChildren(...[
      down.length ? el('section', { class: 'p-down' }, el('h2', {}, 'Stopped by you'), el('ol', {}, down.map((t) => this.row(t, sim.nameOf(P, t), 'Failed', true)))) : null,
      v.whole() > 0.05 ? group('Stops the whole plant', 'all', all) : null, v.whole() > 0.05 ? group('Costs a part of the output', 'some', some.sort((a, b) => b.lost - a.lost), (r) => `−${pct(r.lost)}`) : null, v.whole() > 0.05 ? group('Can fail without a loss', 'none', none) : null,
    ].filter(Boolean));
  }

  // The part that was picked: what it is, what stands before and after it, what happens without it.
  about(tag) {
    const v = this.view, P = v.plant, e = P.by[tag], valve = P.valves.find((x) => x.tag === tag), g = v.fixed ? v.graph : v.base(), printed = (g.valves || []).find((x) => x.tag === tag), name = sim.nameOf(P, tag), kind = e ? (e.type === 'generic' ? 'Symbol not recognised' : TYPES[e.type].label) : printed?.kind === 'control' ? 'Control valve' : 'Valve';
    const { before, after } = neighbours(g, tag), isDown = v.down.has(tag), others = [...v.down].filter((t) => t !== tag), life = (e || valve) && sim.mtbfOf(P, tag);
    const ways = (title, list) => (list.length ? el('div', {}, el('dt', {}, title), el('dd', {}, list.slice(0, 6).map((x) => (x.tag ? el('button', { onclick: () => v.select(x.tag), onmouseenter: () => (v.hover = x.tag), onmouseleave: () => (v.hover = null) }, x.tag) : el('span', {}, x.label))), list.length > 6 ? el('span', {}, `and ${list.length - 6} more`) : null)) : null);
    const mine = this.list.filter((d) => d.about.includes(tag)), btn = (text, onclick, ghost) => el('button', { class: ghost ? 'btn ghost' : 'btn', 'data-k': `do ${ghost ? 2 : 1}`, onclick }, text);
    return [
      el('button', { class: 'p-back', 'data-k': 'back', onclick: () => v.select(null) }, icon('M12 4L6 10L12 16'), v.down.size ? 'Back to the failure' : 'All parts'),
      el('h2', {}, el('b', {}, tag), name === tag ? kind : name), name === tag || kind.toLowerCase() === name.toLowerCase() ? '' : el('p', { class: 'p-kind' }, kind),
      el('p', { class: 'p-effect' }, this.effect(tag, isDown, others)),
      el('div', { class: 'p-do' }, isDown ? [btn(others.length ? 'Start it again' : `Start ${tag} again`, () => v.start(tag))] : [btn(others.length ? 'Stop it too' : `Stop ${tag}`, () => v.stop(tag, { also: true })), others.length ? btn('Stop only this one', () => v.stop(tag), true) : null].filter(Boolean)),
      el('dl', {}, ways('Comes from', before), ways('Goes to', after), life ? el('div', {}, el('dt', {}, 'Fails about every'), el('dd', {}, el('span', {}, `${life} years, a typical value`))) : null),
      ...mine.map((d) => this.decision(d)),
      el('a', { class: 'p-link', href: this.link(e?.fix ? '' : tag) }, 'Something is wrong here? Correct it'),
    ].filter((x) => x !== '');
  }
  effect(tag, isDown, others) {
    const v = this.view, P = v.plant, whole = v.whole();
    if (isDown) return others.length ? 'It is stopped, together with ' + (others.length > 2 ? `${others.length} other parts.` : `${others.join(' and ')}.`) : `It is stopped. ${v.solution.out < 0.05 ? 'The whole plant stands still.' : v.solution.out > whole - SOME ? 'The output stays the same.' : `${pct(v.solution.out)} of the output remains.`}`;
    const now = v.down.size ? v.solution : v.solve(), still = now.eq[tag] < 0.05 && v.down.size ? `It stands still. ${v.why(v.solution, tag)}. ` : '';
    if (whole < 0.05) return 'Nothing reaches the output of this plant, so nothing can be lost.';
    const then = v.solve(new Set([...v.down, tag])), n = P.eq.filter((e) => !e.hidden && (!e.fix || v.fixed) && e.tag !== tag && !v.down.has(e.tag) && then.eq[e.tag] < 0.05 && now.eq[e.tag] >= 0.05).length, too = v.down.size ? 'If it stops too' : 'If it stops', more = n ? ` ${n} more ${n === 1 ? 'machine stands' : 'machines stand'} still.` : '';
    return still + (then.out > now.out - SOME ? `${too}, the output stays at ${pct(now.out)}.` : then.out < 0.05 ? `${too}, the whole plant stops.` : `${too}, ${pct(then.out)} of the output remains.${more}`);
  }

  // --- what Redline decided ---
  drawDecided() {
    const box = this.decided, top = this.list.filter((d) => d.impact && !d.usual).sort((a, b) => b.impact - a.impact), rest = this.list.filter((d) => !top.includes(d)), n = this.list.length; box.hidden = !n || !!this.view.sel || !!this.view.building; if (box.hidden) return;
    const same = new Map(); for (const d of rest) { const k = d.edit ? d.text : d.key; same.set(k, [...(same.get(k) ?? []), d]); }
    box.replaceChildren(el('summary', { 'data-k': 'decided' }, el('b', {}, `Redline decided ${n} ${n === 1 ? 'thing' : 'things'} itself`), el('small', {}, !this.weighed ? 'Working out which of them change the result' : !top.length ? 'Nothing here is known to change the result' : n === 1 ? 'It changes the result' : `${top.length} of them ${top.length === 1 ? 'changes' : 'change'} the result`)),
      el('p', { class: 'rank-n' }, 'The drawing does not say this, or not clearly. You do not have to answer. Change only what is wrong.'), ...top.map((d) => this.decision(d, true)), top.length && rest.length ? el('h2', {}, 'Less important') : '',
      ...[...same.values()].flatMap((all) => (all.length < ALIKE ? all.map((d) => this.decision(d, true)) : [el('div', { class: 'dec' }, el('p', {}, all[0].text), el('div', { class: 'dec-tags' }, all.map((d) => this.chip(d.about[0]))))])));
  }
  chip(tag) { const v = this.view, there = v.plant.by[tag] || v.plant.valves.some((x) => x.tag === tag); return there ? el('button', { class: 'dec-tag', onclick: () => v.select(tag), onmouseenter: () => (v.hover = tag), onmouseleave: () => (v.hover = null) }, tag) : el('a', { class: 'dec-tag', href: this.link(tag) }, tag); } // a pipe is shown on the drawing
  decision(d, named) {
    const named_ = named && d.about.filter((t) => !d.text.includes(t));
    return el('div', { class: 'dec' }, named_?.length ? el('div', { class: 'dec-tags' }, named_.slice(0, 4).map((t) => this.chip(t))) : null, el('p', {}, d.text, d.note ? el('small', {}, d.note) : null),
      d.options.length ? el('div', { class: 'dec-o', role: 'group', 'aria-label': d.text }, d.options.map((o, i) => el('button', { 'data-k': `${d.key} ${i}`, 'aria-pressed': String(o.chosen), title: o.chosen ? 'Decided by Redline. Click it if it is right.' : null, onclick: () => this.take(d, o) }, o.label)), d.edit ? el('a', { href: this.link(d.edit.tag) }, d.edit.label) : null) : d.edit ? el('div', { class: 'dec-o' }, el('a', { href: this.link(d.edit.tag) }, d.edit.label)) : null,
      d.impact && !d.usual ? el('small', { class: 'dec-i' }, `If this is wrong, results change by up to ${pct(d.impact)}.`) : null);
  }
  // The answer to a decision. say() tells what came of it, with a way back.
  async take(d, o) { if (this.view.building) return; await this.decide(o); }
  say(text, undo = null) { this.note = text ? { text, undo } : null; this.drawSaid(); }
  drawSaid() { const n = this.note; this.said.hidden = !n || !!this.view.building; this.said.replaceChildren(...(n ? [n.text, n.undo ? el('button', { class: 'p-link', 'data-k': 'undo', onclick: n.undo }, 'Undo') : ''] : [])); }
}
