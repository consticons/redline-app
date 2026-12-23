// Corrected drawings of this visit. A corrected version gets an address of its
// own ("my-skid"), the example itself always stays as it is.
// Kept in the browser tab only. Task 6 puts the storage module behind this.
import { example } from './examples.js';
import { dropStandby } from './standby.js';

const KEY = (id) => `redline-work-${id}`, MINE = 'my-';
const fallback = new Map(); // if the browser stores nothing, it lasts until a reload
export const EXAMPLE = 'Example, prepared result', CORRECTED = 'Example, corrected by you';

export function draft(id) {
  try { const s = sessionStorage.getItem(KEY(id)); if (s) return JSON.parse(s); } catch { /* private mode or damaged */ }
  return fallback.get(id) ?? null;
}
export function saveDraft(id, data) {
  fallback.set(id, data);
  try { sessionStorage.setItem(KEY(id), JSON.stringify(data)); } catch { /* full or forbidden */ }
}
export function dropDraft(id) { fallback.delete(id); try { sessionStorage.removeItem(KEY(id)); } catch { /* nothing to drop */ } }

export const correctedId = (id) => MINE + id;
// What an address stands for: an example, or your corrected version of it.
export function find(id) {
  const ex = example(id); if (ex) return { ...ex, base: id, label: EXAMPLE, load: () => ex.graph() };
  const base = id.startsWith(MINE) ? example(id.slice(MINE.length)) : null, d = base && draft(base.id);
  return d ? { id, base: base.id, name: d.graph.name || base.name, label: CORRECTED, corrected: true, load: async () => d.graph } : null;
}
export const original = async (id) => dropStandby(await example(id).graph()); // the proposed fix is not on the drawing
