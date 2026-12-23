// What an address stands for, and everything that is kept of a plant.
//
//   skid      an example. It always stays as it is.
//   my-skid   your corrected version of it, open and not saved yet
//   p-…       a plant of its own: read from a file, or saved
//
// Corrections are kept in this browser at once (OPEN). "Save" puts the plant where
// saved() says: in the account, or in this browser. The drawing itself stays in
// this browser, it goes to the account only if somebody ticked the box for this plant.
//
// A kept plant: { base, label, printed, graph, uncertain, corrected, drawing }
//   base      id of the example it comes from, if any
//   label     what it was before corrections, "Read from your file"
//   printed   the graph as it was read (examples: from the fixtures), unsure is what was uncertain then
//   drawing   its drawing is in the account
import { example } from './examples.js';
import { dropStandby } from './standby.js';
import { sheetImage, fonts } from './sheet.js';
import { here, desk, forgetters, OPEN, SAVED } from './storage/index.js';

const MINE = 'my-', OWN = 'p-';
export const EXAMPLE = 'Example, prepared result', CORRECTED = 'Example, corrected by you', OWN_CORRECTED = 'Corrected by you';
const isOwn = (id) => id.startsWith(OWN);

const fallback = new Map(); // if the browser keeps nothing, it lasts until a reload
async function draft(id) {
  if (fallback.has(id)) return fallback.get(id);
  try { const s = await here.get(OPEN + id); return s ? JSON.parse(s) : null; } catch { return null; } // private mode or damaged
}
// Resolves to false if it only lasts until a reload.
async function keepDraft(id, data, at = desk()) {
  try { await at.here.put(OPEN + id, JSON.stringify(data), data.graph.name || ''); fallback.delete(id); return true; } catch { if (!at.over) fallback.set(id, data); return false; }
}
export async function dropDraft(id) { fallback.delete(id); try { await here.remove(OPEN + id); } catch { /* nothing to drop */ } }

// Pictures of this visit, as addresses an <img> can show.
const shown = new Map();
forgetters.push(() => { fallback.clear(); for (const url of shown.values()) URL.revokeObjectURL(url); shown.clear(); }); // the next person must not find them
const show = (id, blob) => { if (shown.has(id)) URL.revokeObjectURL(shown.get(id)); const url = URL.createObjectURL(blob); shown.set(id, url); return url; };
async function pictureOf(id, kept, at) {
  if (shown.has(id)) return shown.get(id);
  let blob; try { blob = await here.picture(SAVED + id); } catch { /* this browser keeps nothing */ }
  if (!blob && kept.drawing && at.cloud) {
    try { blob = await at.saved.picture(SAVED + id); if (blob) at.here.putPicture(SAVED + id, blob).catch(() => {}); } catch (e) { console.warn(e); } // the plant opens without it
  }
  return blob && !at.over ? show(id, blob) : null;
}

const original = async (id) => dropStandby(await example(id).graph()); // the proposed fix is not on the drawing

// Resolves to null if there is no such plant here. Rejects if the account does not answer.
//   work       where its corrections are kept       kept      what is stored of it, if anything
//   image      the drawing, or null: draw printed()  isSaved   it is saved and has no newer corrections
//   place      where it is saved, see place()
//   load()     the graph to build                    printed() the graph as it was read
export async function find(id) {
  const ex = example(id), at = desk();
  if (ex) return { ...ex, base: id, work: MINE + id, start: EXAMPLE, label: EXAMPLE, load: () => ex.graph(), printed: () => original(id) };
  const open = await draft(id), stored = open || !isOwn(id) ? null : await read(id, at), kept = open ?? stored?.kept;
  const base = kept && example(kept.base ?? id.slice(MINE.length)); if (!kept && id.startsWith(MINE) && example(id.slice(MINE.length))) return find(id.slice(MINE.length)); // nothing is corrected any more
  if (!kept || (!base && !kept.printed)) return null;
  const start = kept.label ?? EXAMPLE, own = isOwn(id) ? await pictureOf(id, kept, at) : null;
  return {
    id, work: id, base: base?.id, name: kept.graph.name || base?.name || 'Your plant', start, label: kept.corrected ? (base ? CORRECTED : OWN_CORRECTED) : start,
    corrected: !!kept.corrected, kept, isSaved: !!stored, place: stored?.place, hasDrawing: !!own, image: base?.image ?? own,
    load: async () => kept.graph, printed: async () => kept.printed ?? original(base.id),
  };
}
export const place = () => desk().place; // where "Save" would put a plant right now
async function read(id, at) {
  const cloud = at.cloud && await at.saved.get(SAVED + id); if (cloud) return { kept: JSON.parse(cloud), place: at.place };
  try { const text = await here.get(SAVED + id); return text ? { kept: JSON.parse(text), place: 'browser' } : null; } catch { return null; } // a browser that keeps nothing has no saved plants
}
// Does the account hold the drawing? A copy that is open here may be older than what another device saved.
export async function drawingStored(id, at = desk()) { const text = at.cloud && isOwn(id) ? await at.saved.get(SAVED + id) : null; return !!text && !!JSON.parse(text).drawing; }
// The drawing as an address for an <img>. Plants without one get a clean sheet, drawn from what was read.
export async function sheetOf(src) { if (src.image) return src.image; await fonts(); return sheetImage(await src.printed()); }
export const newId = () => OWN + crypto.randomUUID();

// A drawing that was just read. Resolves to its id, checkLink(id) opens it.
// picture is a Blob in the shape of the sheet (16:9), or null.
export async function add({ graph, uncertain = [], label, picture = null }) {
  const id = newId(), at = desk(); if (picture) show(id, picture);
  await keepDraft(id, { label, printed: graph, unsure: uncertain, graph, uncertain, corrected: false }, at);
  if (picture) await at.here.putPicture(SAVED + id, picture).catch(() => {}); // still there until a reload
  return id;
}
// Corrections from the editor. src is what find() gave for the plant.
export function saveDraft(src, { graph, uncertain, corrected }) {
  return keepDraft(src.work, { ...(src.kept ?? { base: src.base }), graph, uncertain, corrected });
}

// Saves a plant. An example becomes a plant of its own, everything else is saved in
// its place. withDrawing: may the drawing be in the account, too? undefined: as it was.
// at is where it goes, as it was at the click.
// Resolves to { id, drawing }, drawing is false if only the choice about the drawing could not be saved.
export async function save(src, graph, { corrected, withDrawing }, at = desk()) {
  const opened = src.kept, id = isOwn(src.id) ? src.id : newId(), { saved: store, cloud, place } = at, key = SAVED + id, had = await drawingStored(id, at), want = cloud && (withDrawing ?? had);
  const put = async (drawing) => { const kept = { ...(opened ?? { base: src.base }), graph, uncertain: opened?.uncertain ?? [], corrected, drawing }; await store.put(key, JSON.stringify(kept), (graph.name || src.name).replace(/\0/g, '').slice(0, 200)); record = kept; };
  // The account must never hold a drawing without saying so: it is announced before it goes there, and taken back after it is gone.
  let record, drawing = true; await put(had || want);
  if (cloud && withDrawing !== undefined) { // also if the account says so already: an earlier try may have ended halfway
    try { if (want) await store.putPicture(key, await (await fetch(src.image)).blob()); else { await store.removePicture(key); await put(false); } } catch (e) {
      console.warn(e); drawing = false; if (want) { await store.removePicture(key).then(() => put(false)).catch(() => {}); record = { ...record, drawing: false }; } // it may have arrived although no answer came back
    }
  }
  if (cloud) await here.remove(key).catch(() => {}); // it has moved, if it was saved in this browser before
  if (src.work === src.id && opened) { const now = await draft(src.id); if (now && JSON.stringify(now) === JSON.stringify(opened)) await dropDraft(src.id); } // unless it was corrected again meanwhile
  Object.assign(src, { id, work: id, kept: record, isSaved: true, place, corrected });
  return { id, drawing };
}

export const list = async () => (await desk().saved.list(SAVED)).map((x) => ({ ...x, id: x.id.slice(SAVED.length) }));
// Corrections and files that are open in this browser and not saved in this state.
export async function listOpen() { try { return (await here.list(OPEN)).map((x) => ({ ...x, id: x.id.slice(OPEN.length) })); } catch { return []; } }
// Deletes a plant for good, with its drawing.
export async function remove(id) {
  const { saved: store, cloud } = desk(), key = SAVED + id;
  if (isOwn(id)) { await store.removePicture(key).catch((e) => { if (cloud) throw e; }); await store.remove(key); if (cloud && (await here.get(key).catch(() => '')) === undefined) await here.removePicture(key).catch(() => {}); } // a copy saved in this browser keeps its drawing
  if (shown.has(id)) { URL.revokeObjectURL(shown.get(id)); shown.delete(id); }
  await dropDraft(id);
}
// Plants that were saved in this browser before somebody signed in. Their drawings stay here.
export const listHere = async () => { try { return await here.list(SAVED); } catch { return []; } };
export async function moveToAccount() {
  const { saved: store, here } = desk();
  for (const { id, title } of (await listHere()).reverse()) { // the oldest first, so that the order stays
    const text = await here.get(id); if (text === undefined) continue;
    let to = id;
    if ((await store.get(id)) !== undefined) { // the account has its own version: both stay
      to = SAVED + newId(); const picture = await here.picture(id); if (picture) await here.putPicture(to, picture);
    }
    await store.put(to, text, title); await here.remove(id);
  }
}
