import { fieldError, SERVICES, TEST_LEAD, TURNSTILE_ACTION } from '../lead-fields.mjs';

const MAX_BYTES = 8192;
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function readJson(request) {
  const length = request.headers.get('Content-Length');
  if (length && Number(length) > MAX_BYTES) throw new RequestError(413, 'body_too_large');
  if (!request.body) throw new RequestError(400, 'invalid_json');

  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BYTES);
  let lengthRead = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (lengthRead + value.byteLength > MAX_BYTES) {
        await reader.cancel();
        throw new RequestError(413, 'body_too_large');
      }
      bytes.set(value, lengthRead);
      lengthRead += value.byteLength;
    }
    const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, lengthRead)));
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected object');
    return input;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'invalid_json');
  } finally {
    reader.releaseLock();
  }
}

function normalize(input) {
  const lead = { task: '', plan: '', ...input };
  for (const field of ['name', 'contact', 'task']) {
    if (typeof lead[field] === 'string') lead[field] = lead[field].trim();
  }
  return lead;
}

async function upstream(url, body, failureCode) {
  let stage = 'request_setup';
  let status;
  try {
    const signal = AbortSignal.timeout(7000);
    stage = 'fetch';
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'manual',
      signal
    });
    status = response.status;
    stage = 'http_status';
    if (!response.ok) throw new Error('Upstream HTTP error');
    stage = 'response_json';
    return await response.json();
  } catch {
    console.warn('nexora_lead_upstream_failure', { code: failureCode, stage, status });
    throw new RequestError(502, failureCode);
  }
}

async function handleLead(request, env, origin) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'json_required');
  }
  const input = normalize(await readJson(request));
  const mode = env.LEADS_MODE || 'test';
  if (!['test', 'live'].includes(mode) || (mode === 'live' && !env.LEADS_CONSENT_VERSION) ||
      !env.TURNSTILE_SECRET_KEY || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    throw new RequestError(503, 'unconfigured');
  }
  if (input.mode !== mode) throw new RequestError(409, 'mode_mismatch');
  if (fieldError(input)) throw new RequestError(422, 'invalid_fields');
  if (mode === 'test' && Object.entries(TEST_LEAD).some(([field, value]) => input[field] !== value)) {
    throw new RequestError(422, 'test_data_required');
  }
  if (mode === 'live' && input.consentVersion !== env.LEADS_CONSENT_VERSION) {
    throw new RequestError(422, 'invalid_consent_version');
  }
  if (typeof input.turnstileToken !== 'string' || !input.turnstileToken || input.turnstileToken.length > 2048) {
    throw new RequestError(422, 'challenge_required');
  }

  const verification = await upstream(SITEVERIFY, {
    secret: env.TURNSTILE_SECRET_KEY,
    response: input.turnstileToken
  }, 'challenge_unavailable');
  if (verification?.success !== true || verification.action !== TURNSTILE_ACTION ||
      verification.hostname !== new URL(origin).hostname) {
    throw new RequestError(403, 'challenge_rejected');
  }

  const message = [
    mode === 'test' ? 'ТЕСТ · заявка NEXORA' : 'Новая заявка NEXORA',
    'Имя: ' + input.name,
    'Контакт: ' + input.contact,
    'Услуга: ' + SERVICES[input.service],
    input.plan ? 'Тариф: ' + input.plan : '',
    input.task ? 'Задача: ' + input.task : '',
    mode === 'live' ? 'Согласие: ' + env.LEADS_CONSENT_VERSION + ' · ' + new Date().toISOString() : ''
  ].filter(Boolean).join('\n');
  const telegram = await upstream('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID,
    text: message,
    link_preview_options: { is_disabled: true }
  }, 'delivery_unconfirmed');
  if (telegram?.ok !== true || !Number.isInteger(telegram.result?.message_id)) {
    throw new RequestError(502, 'delivery_unconfirmed');
  }
}

export default {
  async fetch(request, env) {
    const candidate = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || 'https://nexora-digitalops.github.io').split(',').map(value => value.trim());
    const origin = candidate && allowed.includes(candidate) ? candidate : '';
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type');
    }
    const json = (body, status) => Response.json(body, { status, headers });

    if (new URL(request.url).pathname !== '/') return json({ ok: false, code: 'not_found' }, 404);
    if (!origin) return json({ ok: false, code: 'origin_forbidden' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') {
      headers.set('Allow', 'POST, OPTIONS');
      return json({ ok: false, code: 'method_not_allowed' }, 405);
    }

    try {
      await handleLead(request, env, origin);
      return json({ ok: true }, 200);
    } catch (error) {
      if (error instanceof RequestError) return json({ ok: false, code: error.code }, error.status);
      return json({ ok: false, code: 'internal_error' }, 500);
    }
  }
};
