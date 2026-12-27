// Takes out of an answer what the facts do not carry. Nothing is rewritten. This
// is only a second net: a wrong sentence in good words still gets through, so the
// app shows all of it as suspected by the AI, apart from what was calculated.
const guard = /\b(relief valve|safety valve|rupture disc|interlock|trip|alarm|shutdown system)\w*/i;
const measure = /\b(one|two|three|four|five|six|ten|several|a few) (seconds?|minutes?|hours?|days?|degrees?|bar)\b/i;
const escape = (s) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

export function check(facts, answer) {
  const names = [...facts.machines, ...facts.valves].map((x) => x.name), known = new Set([...names, ...facts.instruments, ...facts.from_outside]);
  const longest = [...known, ...facts.facts.map((f) => f.id)].sort((a, b) => b.length - a.length).map((k) => new RegExp(`(?<![\\w-])${escape(k)}(?!\\w|-\\w)`, 'g'));
  // With all known names taken out no digit may be left: no number, no invented part.
  const clean = (t) => { const s = longest.reduce((x, r) => x.replace(r, ''), t); return !/\d|%/.test(s) && !measure.test(s); };
  const invents = (t) => t.split(/(?<=[.?!])\s+/).some((s) => guard.test(s) && !/\?|not drawn|no .{0,30}drawn/i.test(s));
  const ids = new Set(facts.facts.map((f) => f.id)), seen = new Set(), struck = [];
  const drop = (why) => { struck.push(why); return false; };
  const picks = answer.picks.filter((p) => (ids.has(p.fact) && !seen.has(p.fact) ? seen.add(p.fact) : drop('unknown or double fact'))).slice(0, 5).map((p) => ({
    ...p, suspicions: p.suspicions.filter((s) => {
      if (!clean(s.text) || !clean(s.check)) return drop('a number or an unknown part');
      if (invents(s.text)) return drop('a safety device that is not listed');
      if (!s.rests_on.length || s.rests_on.some((n) => !known.has(n))) return drop('rests on nothing known');
      if (!/\b(could|can|may|might)\b/i.test(s.text)) return drop('written as a fact');
      return s.check.includes('?') || drop('no question to check');
    }),
  }));
  return { picks, doubts: answer.doubts.filter((d) => (ids.has(d.fact) && clean(d.why) && !invents(d.why)) || drop('doubt without a fact')), struck: struck.length };
}
