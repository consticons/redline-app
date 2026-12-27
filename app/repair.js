// Several parts are down: which of them matter, and which standby helps next?
// A standby is judged as if its machine ran again, because it is just as strong.
// out(down) says what the plant still delivers with these parts down.
const EPS = 0.005;
const without = (down, up) => new Set([...down].filter((t) => !up.includes(t)));

// The fewest of the given parts that have to run again for the best output they
// can bring together. Those that failed first are kept if several would do.
function enough(left, down, tags) {
  const out = (up) => left(without(down, up)), best = out(tags); let list = [...tags];
  if (best < out([]) + EPS) return [];
  for (const t of [...tags].reverse()) { const less = list.filter((x) => x !== t); if (out(less) > best - EPS) list = less; }
  return list;
}

// Parts that still hold the output back.
export const blockers = (out, down) => enough(out, down, [...down]);

// The part that should get a standby next, or null if none would help. can(tag)
// says whether there is one, ready(tag) whether it is there without a wait.
export function nextFix(out, down, can, ready = () => false) {
  const need = blockers(out, down); if (!need.length) return null;
  const list = enough(out, down, need.every(can) ? need : [...down].filter(can));
  return list.find(ready) ?? list[0] ?? null;
}
