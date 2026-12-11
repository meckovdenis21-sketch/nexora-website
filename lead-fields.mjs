export const SERVICES = Object.freeze({
  landing: 'Разработка лендингов',
  bots: 'Telegram-боты',
  automation: 'Автоматизация бизнеса'
});
export const PLANS = ['START', 'BUSINESS', 'CUSTOM'];
export const TEST_LEAD = Object.freeze({
  name: 'Тестовый клиент',
  contact: '@nexora_example_test',
  task: 'Вымышленная заявка для проверки формы.'
});
export const TURNSTILE_ACTION = 'nexora_lead';

export function validContact(value) {
  if (/^@[a-z][a-z0-9_]{4,31}$/i.test(value)) return true;
  return /^\+?[\d ()-]+$/.test(value) && /^\d{10,15}$/.test(value.replace(/\D/g, ''));
}

export function fieldError(lead) {
  if (typeof lead.name !== 'string' || lead.name.length < 2 || lead.name.length > 80 ||
      /[\u0000-\u001f\u007f]/.test(lead.name)) return 'Укажите имя длиной от 2 до 80 символов.';
  if (typeof lead.contact !== 'string' || lead.contact.length > 40 || !validContact(lead.contact)) {
    return 'Укажите Telegram в формате @username или номер телефона.';
  }
  if (!Object.hasOwn(SERVICES, lead.service)) return 'Выберите услугу.';
  if (lead.plan !== '' && (lead.service !== 'bots' || !PLANS.includes(lead.plan))) return 'Выберите корректный тариф.';
  if (typeof lead.task !== 'string' || lead.task.length > 1000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(lead.task)) return 'Описание должно содержать до 1000 символов.';
  if (lead.consent !== true) return 'Подтвердите согласие на обработку данных.';
  return '';
}
