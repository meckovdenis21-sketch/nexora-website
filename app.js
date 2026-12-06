'use strict';

const message = document.querySelector('#bot-message');
const options = document.querySelector('#bot-options');
const restart = document.querySelector('#restart');
const dateFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
const planLinks = document.querySelectorAll('[data-plan]');
const brief = document.querySelector('#brief');
const briefText = document.querySelector('#brief-text');
const initialBrief = briefText.value;
const copyButton = document.querySelector('#copy-brief');
const copyStatus = document.querySelector('#copy-status');

function showBotStep(text, choices, onChoice, moveFocus = true) {
  message.textContent = text;
  options.replaceChildren();
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button outline';
    button.textContent = choice;
    button.addEventListener('click', () => onChoice(choice));
    options.append(button);
  }
  if (moveFocus) (options.firstElementChild || restart).focus();
}

function startDemo(moveFocus) {
  showBotStep(
    'Здравствуйте! Я помогу выбрать услугу и время визита. Начнём?',
    ['Записаться', 'Что умеет бот?'],
    (choice) => {
      if (choice === 'Записаться') {
        chooseService();
        return;
      }
      showBotStep('В этом демо я показываю, как клиент может выбрать услугу, день и время в чате.', ['Выбрать услугу'], chooseService);
    },
    moveFocus,
  );
}

function chooseService() {
  const dates = [1, 2, 3].map((offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return dateFormatter.format(date);
  });

  showBotStep('Какую услугу вы хотите выбрать?', ['Стрижка', 'Маникюр', 'Укладка'], (service) => {
    showBotStep(`Услуга: ${service}. Выберите день.`, dates, (date) => {
      showBotStep(`Вы выбрали ${date}. Какое время вам удобно?`, ['11:00', '14:30', '17:00'], (time) => {
        showBotStep(`${service} · ${date} · ${time}. Подтвердить выбор в демо?`, ['Подтвердить'], () => {
          showBotStep(`Готово! ${service} · ${date} · ${time}. Это демонстрация, реальная запись не создавалась.`, []);
        });
      });
    });
  });
}

restart.hidden = false;
restart.addEventListener('click', () => startDemo(true));
startDemo(false);

const contacts = window.NEXORA_CONTACTS || {};
const contactLinks = document.querySelector('#contact-links');
const telegram = typeof contacts.telegram === 'string' ? contacts.telegram.trim().replace(/^@/, '') : '';
const email = typeof contacts.email === 'string' ? contacts.email.trim() : '';

function addContact(label, url) {
  const link = document.createElement('a');
  link.href = url;
  link.className = 'button primary';
  link.textContent = label;
  contactLinks.append(link);
}

if (/^[a-zA-Z0-9_]{5,32}$/.test(telegram)) {
  addContact('Связаться с NEXORA в Telegram', `https://t.me/${telegram}`);
}
if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  const encodedEmail = encodeURIComponent(email).replace('%40', '@');
  addContact('Написать на email →', `mailto:${encodedEmail}?subject=NEXORA%20%E2%80%94%20%D0%B1%D1%80%D0%B8%D1%84`);
}
document.querySelector('#contacts-pending').hidden = contactLinks.childElementCount > 0;

for (const link of planLinks) {
  link.addEventListener('click', () => {
    const currentText = briefText.value.replace(/^Тариф: (START|BUSINESS|CUSTOM)\n\n/, '');
    briefText.value = `Тариф: ${link.dataset.plan}\n\n${currentText || initialBrief}`;
    brief.open = true;
    copyStatus.textContent = '';
  });
}

copyButton.hidden = false;
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(briefText.value);
    copyStatus.textContent = 'Бриф скопирован.';
  } catch {
    briefText.focus();
    briefText.select();
    copyStatus.textContent = 'Текст выделен. Скопируйте его с клавиатуры или через меню устройства.';
  }
});
briefText.addEventListener('input', () => { copyStatus.textContent = ''; });
