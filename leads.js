import { fieldError, TEST_LEAD, TURNSTILE_ACTION } from './lead-fields.mjs?v=1';

const config = window.NEXORA_LEADS;
const dialog = document.querySelector('#lead-dialog');
const form = document.querySelector('#lead-form');
const submit = document.querySelector('#lead-submit');
const status = document.querySelector('#lead-status');
const widget = document.querySelector('#lead-turnstile');
const note = document.querySelector('#lead-mode-note');
const policy = document.querySelector('#lead-policy');
const fields = form.elements;
const live = config?.mode === 'live';
const policyUrl = new URL(config?.consentUrl || 'lead-consent.html', location.href);
const ready = Boolean(config?.siteKey) && (!live || (
  config.consentVersion && policyUrl.protocol === 'https:' &&
  policyUrl.pathname.split('/').pop() !== 'lead-consent.html'
));
let widgetId;
let loadingWidget;
let turnstileToken = '';
let submitting = false;
let session = 0;

if (live && ready) policy.href = policyUrl.href;
if (!live || !ready) {
  note.hidden = false;
  note.textContent = live
    ? 'Приём заявок пока недоступен.'
    : 'Тестовый режим. Форма использует вымышленные имя, контакт и описание.';
  for (const key of Object.keys(TEST_LEAD)) fields[key].readOnly = true;
}

function updateSubmit() {
  submit.disabled = !ready || !turnstileToken || submitting;
}

function syncPlan() {
  const available = fields.service.value === 'bots';
  document.querySelector('#lead-plan').hidden = !available;
  fields.plan.disabled = !available;
  if (!available) fields.plan.value = '';
}

fields.service.addEventListener('change', syncPlan);

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  loadingWidget ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('Не удалось загрузить защиту от спама. Откройте форму ещё раз.'));
    };
    document.head.append(script);
  }).catch(error => {
    loadingWidget = undefined;
    throw error;
  });
  return loadingWidget;
}

async function startChallenge(id) {
  try {
    await loadTurnstile();
    if (id !== session || !dialog.open) return;
    if (widgetId !== undefined) window.turnstile.remove(widgetId);
    widgetId = window.turnstile.render(widget, {
      sitekey: config.siteKey,
      action: TURNSTILE_ACTION,
      size: form.clientWidth < 300 ? 'compact' : 'flexible',
      callback(token) {
        turnstileToken = token;
        updateSubmit();
      },
      'expired-callback'() {
        turnstileToken = '';
        updateSubmit();
      },
      'error-callback'() {
        turnstileToken = '';
        updateSubmit();
        status.textContent = 'Проверка от спама недоступна. Закройте и снова откройте форму.';
      }
    });
  } catch {
    if (id === session && dialog.open) {
      status.textContent = 'Не удалось загрузить защиту от спама. Откройте форму ещё раз.';
    }
  }
}

for (const button of document.querySelectorAll('[data-lead]')) {
  button.hidden = false;
  button.addEventListener('click', () => {
    form.reset();
    form.hidden = false;
    fields.service.value = button.dataset.lead;
    fields.plan.value = button.dataset.leadPlan || '';
    if (!live || !ready) {
      for (const [key, value] of Object.entries(TEST_LEAD)) fields[key].value = value;
    }
    syncPlan();
    turnstileToken = '';
    updateSubmit();
    status.textContent = ready ? '' : 'Отправка недоступна до настройки сервера и проверки формы.';
    dialog.showModal();
    const id = ++session;
    if (ready) startChallenge(id);
  });
}

dialog.querySelector('.lead-close').addEventListener('click', () => {
  if (!submitting) dialog.close();
});
dialog.addEventListener('cancel', event => {
  if (submitting) event.preventDefault();
});
dialog.addEventListener('close', () => {
  session++;
  if (widgetId !== undefined) {
    window.turnstile.remove(widgetId);
    widgetId = undefined;
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || submitting) return;
  const lead = {
    mode: config.mode,
    name: fields.name.value.trim(),
    contact: fields.contact.value.trim(),
    service: fields.service.value,
    plan: fields.plan.value,
    task: fields.task.value.trim(),
    consent: fields.consent.checked,
    consentVersion: config.consentVersion,
    turnstileToken
  };
  const error = fieldError(lead);
  if (error || !turnstileToken) {
    status.textContent = error === 'Укажите Telegram в формате @username или номер телефона.'
      ? 'Укажите имя пользователя в формате @username или номер телефона.'
      : error || 'Пройдите проверку от спама.';
    return;
  }
  submitting = true;
  updateSubmit();
  form.setAttribute('aria-busy', 'true');
  status.textContent = 'Отправляем заявку…';
  let sent = false;
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(20000)
    });
    const result = await response.json();
    if (!response.ok || result?.ok !== true) {
      const guidance = {
        challenge_required: 'Пройдите проверку от спама и повторите отправку.',
        challenge_rejected: 'Проверка от спама не подтверждена. Повторите проверку.',
        challenge_unavailable: 'Сервис проверки от спама недоступен. Попробуйте позже.',
        delivery_unconfirmed: 'Не удалось подтвердить доставку заявки.',
        unconfigured: 'Приём заявок временно недоступен. Попробуйте позже.',
        mode_mismatch: 'Обновите страницу и откройте форму ещё раз.'
      };
      const message = Object.hasOwn(guidance, result?.code) ? guidance[result.code] : '';
      if (!message) throw new Error('Rejected');
      status.textContent = message;
      return;
    }
    sent = true;
    form.hidden = true;
    status.textContent = live
      ? 'Спасибо! Ваша заявка принята. Мы свяжемся с вами в ближайшее время'
      : 'Тестовая заявка принята.';
    status.focus();
  } catch {
    status.textContent = 'Не удалось подтвердить отправку. Проверьте соединение и попробуйте позже.';
  } finally {
    submitting = false;
    form.removeAttribute('aria-busy');
    turnstileToken = '';
    updateSubmit();
    if (!sent && widgetId !== undefined) window.turnstile.reset(widgetId);
  }
});
