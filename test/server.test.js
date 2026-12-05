import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, SERVER_INFO } from '../src/server.js';

const calls = [];
const handle = createHandler({
  ask: async (req) => {
    calls.push(req);
    return `answer to: ${req.prompt.slice(0, 20)}`;
  },
});

test('initialize negotiates the protocol version', async () => {
  const res = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(res.result.protocolVersion, '2025-06-18');
  assert.deepEqual(res.result.serverInfo, SERVER_INFO);
  assert.ok(res.result.capabilities.tools);

  const res2 = await handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(res2.result.protocolVersion, '2025-11-25');
});

test('notifications get no response', async () => {
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('tools/list exposes all tools with schemas', async () => {
  const res = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const names = res.result.tools.map((t) => t.name);
  assert.deepEqual(names, ['ask_grok', 'grok_review_code', 'grok_explain_error', 'grok_summarize']);
  for (const t of res.result.tools) {
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.build, undefined);
  }
});

test('tools/call forwards the prompt to Grok', async () => {
  const res = await handle({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'grok_review_code', arguments: { code: 'let x = 1', language: 'js' } },
  });
  assert.equal(res.result.isError, undefined);
  assert.match(res.result.content[0].text, /^answer to:/);
  assert.match(calls.at(-1).prompt, /```js\nlet x = 1\n```/);
  assert.match(calls.at(-1).system, /code review/);
});

test('tools/call reports missing arguments as a tool error', async () => {
  const res = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'ask_grok', arguments: {} } });
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /prompt/);
});

test('unknown tool and unknown method return JSON-RPC errors', async () => {
  const a = await handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } });
  assert.equal(a.error.code, -32602);
  const b = await handle({ jsonrpc: '2.0', id: 7, method: 'resources/list' });
  assert.equal(b.error.code, -32601);
});

test('API failures become tool errors, not crashes', async () => {
  const failing = createHandler({ ask: async () => { throw new Error('boom'); } });
  const res = await failing({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'ask_grok', arguments: { prompt: 'hi' } } });
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /boom/);
});
