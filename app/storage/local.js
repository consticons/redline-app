// Keeps everything in this browser (IndexedDB).
import { FullError } from './store.js';

const TEXTS = 'texts', ABOUT = 'about', PICTURES = 'pictures', ALL = [TEXTS, ABOUT, PICTURES];

export function localStore(name = 'redline') {
  let opening, last = 0;
  const open = () => opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { for (const table of ALL) if (!request.result.objectStoreNames.contains(table)) request.result.createObjectStore(table); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; }; // a newer version of the app in another tab
      db.onclose = () => { opening = undefined; }; // the visitor cleared the data of the browser
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((e) => { opening = undefined; throw e; });

  // Asks for several things at once and answers when all of it is really written.
  const ask = async (mode, requests, answer = () => undefined) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const work = db.transaction(ALL, mode), all = requests(...ALL.map((table) => work.objectStore(table)));
      work.oncomplete = () => resolve(answer(all.map((r) => r.result)));
      work.onabort = () => reject(work.error?.name === 'QuotaExceededError' ? new FullError('This browser has no more room.') : work.error);
      if (mode === 'readwrite') work.commit(); // at once, otherwise a reload right after a click would undo it
    });
  };

  return {
    get: (id) => ask('readonly', (texts) => [texts.get(id)], ([text]) => text),
    put: (id, text, title = '') => {
      last = Math.max(last + 1, Date.now()); const about = { title, at: last }; // never twice the same, so that the order stays clear
      return ask('readwrite', (texts, table) => [texts.put(text, id), table.put(about, id)]);
    },
    remove: (id) => ask('readwrite', (texts, about) => [texts.delete(id), about.delete(id)]),
    list: (start = '') => ask('readonly', (texts, about) => [about.getAllKeys(), about.getAll()], ([ids, abouts]) =>
      ids.map((id, i) => ({ id, ...abouts[i] })).filter(({ id }) => id.startsWith(start)).sort((a, b) => b.at - a.at)),
    picture: (id) => ask('readonly', (t, a, pictures) => [pictures.get(id)], ([p]) => p && new Blob([p.bytes], { type: p.type })),
    async putPicture(id, blob) { const bytes = await blob.arrayBuffer(); await ask('readwrite', (t, a, pictures) => [pictures.put({ type: blob.type, bytes }, id)]); }, // some browsers cannot keep a Blob itself
    removePicture: (id) => ask('readwrite', (t, a, pictures) => [pictures.delete(id)]),
    pictures: () => ask('readonly', (t, a, pictures) => [pictures.getAllKeys()], ([ids]) => ids), // only here, for tidying up
  };
}
