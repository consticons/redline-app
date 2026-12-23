// Stands in for the Claude API in tests. Nothing here ever leaves the machine.
import Anthropic from '@anthropic-ai/sdk';

// What a perfect reader would answer for a drawing whose graph is known, in pixels
// of a picture of the given size.
export function answerFor(graph, { width = 2560 } = {}) {
  const k = width / 1600, real = (list) => (list || []).filter((x) => !x.standby), px = (v) => Math.round(v * k);
  const end = (E) => (E.tag ? { kind: 'machine', ref: E.tag, port: E.port === 'front' ? 'bottom' : E.port } : E.line ? { kind: 'line', ref: E.line, port: '' } : { kind: 'open', ref: E.label || '', port: '' });
  return {
    drawing: true, name: graph.name, number: graph.drawing || '', output: graph.outputName, goal: graph.goal || '',
    machines: real(graph.equipment).map((e) => ({ tag: e.tag, type: e.type, name: e.name, x: px(e.x), y: px(e.y), relief: !!e.reliefValve, doubt: '' })),
    lines: real(graph.lines).map((l) => ({ id: l.id, dn: l.dn, main: !!l.main, from: end(l.from), to: end(l.to), path: l.path.map((p) => p.map(px)), doubt: '' })),
    valves: real(graph.valves).map((v) => ({ line: v.line, x: px(v.x), y: px(v.y), kind: v.kind, tag: v.tag || '', name: v.name || '', doubt: '' })),
    instruments: (graph.instruments || []).map((n) => ({ letters: n.letters, number: n.number, x: px(n.x), y: px(n.y), tx: px(n.tx), ty: px(n.ty) })),
  };
}

// The answer as the API streams it, a list of texts as several blocks.
export function stream(text, { stop = 'end_turn', usage = { input_tokens: 1, output_tokens: 1 } } = {}) {
  const events = [
    { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_stop', index: 0 },
    ...[text].flat().flatMap((part, i) => [{ type: 'content_block_start', index: i + 1, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: i + 1, delta: { type: 'text_delta', text: part } }, { type: 'content_block_stop', index: i + 1 }]),
    { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage }, { type: 'message_stop' },
  ];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}

// A real client of the SDK whose requests all end in reply(body, init).
export const fakeClient = (reply) => new Anthropic({ apiKey: 'test', authToken: null, baseURL: 'http://test.invalid', maxRetries: 0, fetch: async (url, init) => reply(JSON.parse(init.body), init, String(url)) });
