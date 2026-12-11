import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/leads.mjs';
import { TEST_LEAD, TURNSTILE_ACTION } from '../lead-fields.mjs';

const origin = 'https://nexora-digitalops.github.io';
const endpoint = 'https://example.invalid/';
const env = {
  TELEGRAM_BOT_TOKEN: 'synthetic-token',
  TELEGRAM_CHAT_ID: 'synthetic-chat',
  TURNSTILE_SECRET_KEY: 'synthetic-key'
};
const lead = {
  ...TEST_LEAD, mode: 'test', service: 'bots', plan: 'START',
  consent: true, consentVersion: '', turnstileToken: 'synthetic-challenge'
};
const post = (body, options = {}) => new Request(endpoint, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', ...options.headers },
  body: JSON.stringify(body)
});
const verify = {
  success: true, hostname: new URL(origin).hostname, action: TURNSTILE_ACTION
};

function fakeUpstreams(t, { verification = verify, telegram = { ok: true, result: { message_id: 7 } } } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return url.includes('/siteverify') ? Response.json(verification) : Response.json(telegram);
  });
  return calls;
}

test('CORS permits only configured origins and POST preflight', async () => {
  const allowed = await worker.fetch(new Request(endpoint, { method: 'OPTIONS', headers: { Origin: origin } }), env);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(allowed.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  const denied = await worker.fetch(post(lead, { headers: { Origin: 'https://example.invalid' } }), env);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
  const get = await worker.fetch(new Request(endpoint, { headers: { Origin: origin } }), env);
  assert.equal(get.status, 405);
});

test('rejects invalid JSON, non-JSON, oversize bodies and unconfigured Worker', async () => {
  const bad = new Request(endpoint, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{'
  });
  assert.equal((await worker.fetch(bad, env)).status, 400);
  assert.equal((await worker.fetch(post(lead, { headers: { 'Content-Type': 'text/plain' } }), env)).status, 415);
  assert.equal((await worker.fetch(post({ ...lead, task: 'я'.repeat(5000) }), env)).status, 413);
  assert.equal((await worker.fetch(post(lead), {})).status, 503);
});

test('validates contact, consent, service, plan and forbids real inputs in test mode', async t => {
  const calls = fakeUpstreams(t);
  for (const invalid of [
    { contact: '@x' }, { consent: false }, { service: 'unknown' }, { service: 'landing' },
    { name: 'Произвольное имя' }, { task: 'Другой текст' }, { turnstileToken: '' }
  ]) assert.equal((await worker.fetch(post({ ...lead, ...invalid }), env)).status, 422);
  assert.equal((await worker.fetch(post({ ...lead, mode: 'live' }), env)).status, 409);
  assert.equal(calls.length, 0);
});

test('rejects failed Turnstile and tokens for another hostname or action', async t => {
  let verification;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json(verification);
  });
  for (verification of [{ success: false }, { ...verify, hostname: 'other.invalid' }, { ...verify, action: 'other' }]) {
    assert.equal((await worker.fetch(post(lead), env)).status, 403);
  }
  assert.equal(calls, 3);
});

test('reports success only after Telegram confirms a message ID', async t => {
  const calls = fakeUpstreams(t);
  const response = await worker.fetch(post(lead), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.text, /^ТЕСТ ·.*\n.*\n.*\n.*\nТариф: START/s);
  assert.equal(calls[1].body.parse_mode, undefined);
});

test('does not report success for a Telegram failure', async t => {
  fakeUpstreams(t, { telegram: { ok: false, description: 'private upstream detail' } });
  const result = await worker.fetch(post(lead), env);
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { ok: false, code: 'delivery_unconfirmed' });
});

test('live mode requires an explicit matching consent version', async t => {
  const calls = fakeUpstreams(t);
  const live = { ...env, LEADS_MODE: 'live', LEADS_CONSENT_VERSION: 'v1' };
  const entry = { ...lead, mode: 'live', name: 'Вымышленное имя', contact: '+7 000 000 00 00' };
  assert.equal((await worker.fetch(post(entry), live)).status, 422);
  assert.equal((await worker.fetch(post({ ...entry, consentVersion: 'v1' }), live)).status, 200);
  assert.match(calls[1].body.text, /Согласие: v1 · /);
});
