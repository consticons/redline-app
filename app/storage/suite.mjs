// What every store has to do. make() gives { store, again }: an empty store, and
// a function that opens the same one as after a reload.
import assert from 'node:assert/strict';
import test from 'node:test';

export function suite(name, make, large = 5_000_000) {
  test(`${name}: gives back exactly what was put in, also after a reload`, async () => {
    const { store, again } = await make(), text = '{"b":1,"a":"ä 👋 \\u0000 \\n"}\n';
    assert.equal(await store.get('one'), undefined);
    await store.put('one', text);
    assert.equal(await store.get('one'), text); assert.equal(await again().get('one'), text);
  });
  test(`${name}: puts and removes one thing without touching the others`, async () => {
    const { store } = await make();
    await store.put('one', '1'); await store.put('two', '2'); await store.put('one', '');
    assert.equal(await store.get('one'), '', 'an empty text is something');
    await store.remove('one'); await store.remove('never there');
    assert.deepEqual([await store.get('one'), await store.get('two')], [undefined, '2']);
  });
  test(`${name}: calls take effect in the order they were made`, async () => {
    const { store } = await make(), all = Array.from({ length: 20 }, (_, i) => store.put('one', String(i)));
    assert.equal(await store.get('one'), '19'); await Promise.all(all);
    void store.put('one', 'late'); await store.remove('one');
    assert.equal(await store.get('one'), undefined);
  });
  test(`${name}: keeps a large text`, async () => {
    const { store } = await make(); await store.put('large', 'x'.repeat(large));
    assert.equal((await store.get('large')).length, large);
  });
  test(`${name}: lists what it holds, the newest first`, async () => {
    const { store, again } = await make(), before = Date.now() - 60_000;
    assert.deepEqual(await store.list(), []);
    await store.put('plants/a_1', 'text', 'First “ä”'); await store.put('plants/b', 'text'); await store.put('plantsXa', 'text', 'Other'); await store.put('plants/a_1', 'new text', 'First again');
    const ids = async (start) => (await again().list(start)).map(({ id, title }) => `${id} ${title}`.trim());
    assert.deepEqual(await ids('plants/'), ['plants/a_1 First again', 'plants/b']);
    assert.deepEqual(await ids('plants/a_'), ['plants/a_1 First again']);
    assert.deepEqual(await ids('plants/b_'), [], 'signs with a meaning in SQL are only signs'); assert.deepEqual(await ids('%'), []);
    assert.deepEqual(await ids(), ['plants/a_1 First again', 'plantsXa Other', 'plants/b']);
    assert.ok((await store.list()).every(({ at }) => at > before && at < Date.now() + 60_000));
    await store.remove('plants/a_1'); assert.deepEqual(await ids('plants/'), ['plants/b']);
  });
  test(`${name}: keeps a drawing beside its plant`, async () => {
    const { store, again } = await make(), id = 'plants/p-1', bytes = new Uint8Array([0, 255, 13, 10, 137]);
    assert.equal(await store.picture(id), undefined);
    await store.put(id, 'text');
    await store.putPicture(id, new Blob([bytes], { type: 'image/png' }));
    const back = await again().picture(id);
    assert.deepEqual([back.type, new Uint8Array(await back.arrayBuffer())], ['image/png', bytes]);
    await store.putPicture(id, new Blob(['<svg/>'], { type: 'image/svg+xml' }));
    assert.equal(await (await again().picture(id)).text(), '<svg/>', 'a new one takes its place');
    assert.equal((await store.list()).length, 1, 'a drawing is not listed as a plant');
    await store.removePicture(id); await store.removePicture(id);
    assert.deepEqual([await store.picture(id), await store.get(id)], [undefined, 'text']);
  });
}
