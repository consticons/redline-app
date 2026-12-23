// Looks into what the app keeps in the browser (app/storage/local.js), past the app.
const ask = (page, args) => page.evaluate(([id, data, picture]) => new Promise((done, fail) => {
  const opening = indexedDB.open('redline', 1);
  opening.onupgradeneeded = () => { for (const t of ['texts', 'about', 'pictures']) opening.result.createObjectStore(t); };
  opening.onerror = () => fail(opening.error);
  opening.onsuccess = () => {
    const db = opening.result, work = db.transaction(['texts', 'about', 'pictures'], data ? 'readwrite' : 'readonly'), texts = work.objectStore('texts'); let found;
    if (data) { texts.put(JSON.stringify(data), id); work.objectStore('about').put({ title: data.graph.name, at: Date.now() }, id); if (picture) work.objectStore('pictures').put({ type: 'image/svg+xml', bytes: new TextEncoder().encode(picture).buffer }, id.replace('open/', 'plants/')); }
    else found = texts.get(id);
    work.oncomplete = () => { db.close(); done(found?.result === undefined ? null : JSON.parse(found.result)); };
  };
}), args);
export const kept = (page, id) => ask(page, [id]);
export const keep = (page, id, data, picture) => ask(page, [id, data, picture]);
