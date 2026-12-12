import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/leads.mjs';

const origin = 'https://nexora-digitalops.github.io';
const url = 'https://worker.example.invalid/';
test('POST stops before parsing or contacting upstream, even with live configuration', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected upstream request'));
  for (const [body, mode] of [
    ['{}', 'test'], ['{"mode":"live","contact":"fictional@example.invalid"}', 'live'],
    ['not-json', 'live'], ['a'.repeat(10_000), 'live']
  ]) {
    const request = new Request(url, { method: 'POST', headers: { Origin: origin }, body });
    const response = await worker.fetch(request, { LEADS_MODE: mode });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, code: 'intake_paused' });
    assert.equal(request.bodyUsed, false);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('preflight refuses submission and other origins cannot read responses', async () => {
  const response = await worker.fetch(new Request(url, { method: 'OPTIONS', headers: { Origin: origin } }));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Access-Control-Allow-Methods'), null);
  const external = await worker.fetch(new Request(url, {
    method: 'POST', headers: { Origin: 'https://foreign.example.invalid' }, body: '{}'
  }));
  assert.equal(external.status, 403);
  assert.equal(external.headers.get('Access-Control-Allow-Origin'), null);
});
