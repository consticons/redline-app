// Where pipes meet a machine. Every pipe gets a place of its own: a drawing often
// shows more connections than a machine has in any catalogue.
//
// Positions are those of the machine itself: its centre is at 0, y is the height above
// the ground and +z looks at the pipe rack.
const FLAT = new Set(['tank', 'silo', 'mixer', 'column', 'scrubber', 'flare', 'chimney']); // stand on the ground, not on legs
const TOP = /^(top|vent|vapour|light|gasOut|flue|suction|h2|o2)$/, LOW = /^(bottom|drain|heavy|blowdown|gasIn|waste|reject)$/;
const FROM_ABOVE = new Set(['compressor', 'blower', 'pump-vacuum', 'turbine', 'cooling-tower', 'centrifuge', 'mill', 'exchanger-air']);
const PUMPS = new Set(['pump', 'pump-displacement', 'ejector']);
const inset = 0.08; // pipes start a little inside the wall, so that no gap shows

// Places along a vessel: the usual ones, or evenly spaced if there are more pipes than those.
const along = (i, n, usual) => (n <= usual.length ? usual[i] : (i / (n - 1) - 0.5) * 0.76);

export const legs = (type, s) => (s.form === 'standing' ? (FLAT.has(type) ? 0.2 : Math.min(1.2, s.d * 0.3 + 0.3)) : s.form === 'lying' ? 0.8 : 0);

// pipes: [{ key, port, out, r, want }], want: where along the rack the pipe goes on.
// Returns key -> { p, d }: the place, and the direction the pipe leaves in.
export function nozzles(type, s, pipes) {
  const out = new Map(), n = pipes.length, foot = legs(type, s), list = pipes.slice().sort((a, b) => a.want - b.want);
  const across = (i, half) => (n < 2 ? 0 : (i / (n - 1) - 0.5) * 2 * Math.min(half, Math.max(half * 0.35, (n - 1) * 0.24)));
  list.forEach((q, i) => {
    const port = q.port || '', up = TOP.test(port), low = LOW.test(port) || (q.out && !up), put = (x, y, z, d) => out.set(q.key, { p: [x, Math.max(q.r + 0.12, y), z], d });
    if (s.form === 'standing') {
      const R = s.d / 2, x = across(i, R * 0.72), front = Math.sqrt(Math.max(0, R * R - x * x)) - inset;
      if (up && type !== 'flare' && type !== 'chimney') return put(x * 0.8, foot + s.h + R * 0.3 * Math.sqrt(1 - (0.8 * x / R) ** 2) - inset, port === 'vent' && n > 2 ? -R * 0.5 : 0, [0, 1, 0]);
      const at = port === 'reflux' ? 0.9 : port === 'boil' ? 0.2 : low ? 0 : type === 'column' ? 0.52 : type === 'flare' || type === 'chimney' ? 0.05 : 0.8;
      return put(x, at ? foot + s.h * at : foot + Math.max(q.r + 0.1, Math.min(0.5, s.h * 0.1)), front, [0, 0, 1]);
    }
    if (s.form === 'lying') {
      const R = s.d / 2, y = foot + R, x = across(i, (s.d * s.count) / 2 * 0.7);
      if (type === 'exchanger') { // tubes at the head in front, shell from above
        if (port === 'in1' || port === 'out1') return put(0, y + (port === 'in1' ? -0.5 : 0.5) * R, s.l / 2 - 0.02 - inset, [0, 0, 1]);
        const shell = list.filter((o) => !/^(in1|out1)$/.test(o.port || '')); return put(0, y + R - inset, s.l * along(shell.indexOf(q), shell.length, [-0.3, 0.12, -0.1]), [0, 1, 0]);
      }
      if (low && s.count === 1) return put(x * 0.5, y - R * 0.55, s.l / 2 - inset, [0, 0, 1]);
      // A single vessel sends what leaves low through its head, so those take no place on top. A group does not.
      const top = s.count === 1 ? list.filter((o) => !(LOW.test(o.port || '') || (o.out && !TOP.test(o.port || '')))) : list; return put(0, y + R - inset, s.l * along(Math.max(0, top.indexOf(q)), top.length, [0.3, -0.1, 0.1, -0.3]), [0, 1, 0]);
    }
    if (PUMPS.has(type)) return q.out ? put(across(i, s.w * 0.25) * (n > 2 ? 1 : 0), s.h * 0.95, -s.l * 0.22, [0, 1, 0]) : put(across(i, s.w * 0.3) * (n > 2 ? 1 : 0), s.h * 0.55, -s.l * 0.42, [0, 0, -1]);
    if (FROM_ABOVE.has(type) || up) return put(across(i, s.w * 0.35), s.h - inset, s.l * (q.out ? 0.25 : -0.05), [0, 1, 0]);
    return put(across(i, s.w * 0.4), s.h * (low ? 0.3 : 0.7), s.l / 2 - inset, [0, 0, 1]);
  });
  return out;
}
