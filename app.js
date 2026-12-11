'use strict';

const message = document.querySelector('#bot-message');
const userMessage = document.querySelector('#user-message');
const options = document.querySelector('#bot-options');
const restart = document.querySelector('#restart');
const dateFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
const briefLinks = document.querySelectorAll('[data-plan], [data-service]');
const brief = document.querySelector('#brief');
const briefText = document.querySelector('#brief-text');
const initialBrief = briefText.value;
const copyButton = document.querySelector('#copy-brief');
const copyStatus = document.querySelector('#copy-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let chatAnimations = [];

function animateChat(items) {
  chatAnimations.forEach((animation) => animation.cancel());
  chatAnimations = [];
  if (reducedMotion.matches) return;
  chatAnimations = items.filter((item) => !item.hidden).map((item, index) =>
    item.animate(
      [{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 230, delay: index * 75, easing: 'ease-out', fill: 'backwards' },
    ),
  );
}

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) chatAnimations.forEach((animation) => animation.cancel());
});

function showBotStep(text, choices, onChoice, moveFocus = true) {
  message.textContent = text;
  options.replaceChildren();
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button outline';
    button.textContent = choice;
    button.addEventListener('click', () => {
      userMessage.textContent = choice;
      userMessage.hidden = false;
      onChoice(choice);
    });
    options.append(button);
  }
  if (moveFocus) {
    (options.firstElementChild || restart).focus();
    animateChat(choices.length ? [userMessage, message, options] : [userMessage, message]);
  }
}

function startDemo(moveFocus) {
  userMessage.hidden = true;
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
  const directUrl = `https://t.me/${telegram}?direct`;
  addContact('Связаться с NEXORA в Telegram', directUrl);
  for (const link of document.querySelectorAll('[data-telegram]')) {
    link.href = directUrl;
  }

  const briefLink = document.createElement('a');
  briefLink.className = 'button primary';
  briefLink.href = directUrl;
  briefLink.textContent = 'Открыть диалог в Telegram';
  document.querySelector('#brief-actions').append(briefLink);
}
if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  const encodedEmail = encodeURIComponent(email).replace('%40', '@');
  addContact('Написать на email →', `mailto:${encodedEmail}?subject=NEXORA%20%E2%80%94%20%D0%B1%D1%80%D0%B8%D1%84`);
}
document.querySelector('#contacts-pending').hidden = contactLinks.childElementCount > 0;

for (const link of briefLinks) {
  link.addEventListener('click', () => {
    const currentText = briefText.value.replace(/^(?:Тариф: (?:START|BUSINESS|CUSTOM)|Услуга: (?:Лендинг|Telegram-бот|Автоматизация бизнеса))\n\n/, '');
    const selection = link.dataset.service ? `Услуга: ${link.dataset.service}` : `Тариф: ${link.dataset.plan}`;
    briefText.value = `${selection}\n\n${currentText || initialBrief}`;
    brief.open = true;
    copyStatus.textContent = '';
  });
}

const pricingToggle = document.querySelector('.pricing-toggle');
const pricingPanel = document.querySelector('#pricing');

function setPricingExpanded(expanded) {
  pricingToggle.setAttribute('aria-expanded', String(expanded));
  pricingPanel.toggleAttribute('inert', !expanded);
}

pricingToggle.addEventListener('click', () => {
  const expanded = pricingPanel.hasAttribute('inert');
  setPricingExpanded(expanded);
  if (!expanded && location.hash === '#pricing') {
    history.replaceState(history.state, '', '#services');
  }
});

function openPricingFromHash() {
  if (location.hash !== '#pricing') return;
  setPricingExpanded(true);
  pricingPanel.focus({ preventScroll: true });
  pricingPanel.scrollIntoView();
}

window.addEventListener('hashchange', openPricingFromHash);
openPricingFromHash();

copyButton.hidden = false;
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(briefText.value);
    copyStatus.textContent = 'Бриф скопирован. Вставьте его в сообщении в Telegram.';
  } catch {
    briefText.focus();
    briefText.select();
    copyStatus.textContent = 'Текст выделен. Скопируйте его с клавиатуры или через меню устройства.';
  }
});
briefText.addEventListener('input', () => { copyStatus.textContent = ''; });

const hero = document.querySelector('.hero');
const heroLight = document.querySelector('.hero-light');
const frame = document.querySelector('.workflow');
const nodes = [...frame.querySelectorAll('.node')];
const wires = [...frame.querySelectorAll('.wire span')];
const meter = document.querySelector('.scroll-meter span');
reducedMotion.addEventListener('change', () => {
  if (!reducedMotion.matches) return;
  wires.forEach((signal) => signal.getAnimations().forEach((animation) => animation.cancel()));
  heroLight.style.removeProperty('--drift-x');
  heroLight.style.removeProperty('--drift-y');
});

for (const node of nodes) {
  node.disabled = false;
  node.addEventListener('click', () => {
    for (const step of nodes) step.setAttribute('aria-pressed', String(step === node));
    const selected = nodes.indexOf(node);
    for (const [index, signal] of wires.entries()) {
      signal.getAnimations().forEach((animation) => animation.cancel());
      if (reducedMotion.matches || (selected === 2 && index === 0)) continue;
      signal.animate(
        [{ opacity: 0, transform: 'translateY(-5px)' },
          { opacity: 1, offset: 0.3 },
          { opacity: 0, transform: 'translateY(22px)' }],
        { duration: 450, delay: selected < 2 ? index * 190 : 0, easing: 'ease-out' },
      );
    }
  });
}

let paintRequest = 0;
let pointer = null;
const pointerTargets = [hero, ...document.querySelectorAll('.card')];

function paint() {
  paintRequest = 0;
  const root = document.documentElement;
  const distance = root.scrollHeight - root.clientHeight;
  const progress = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0;
  meter.style.transform = `scaleX(${progress})`;

  if (!pointer || reducedMotion.matches) return;
  const { target, x, y } = pointer;
  const bounds = target.getBoundingClientRect();
  const localX = x - bounds.left;
  const localY = y - bounds.top;
  if (target === hero) {
    heroLight.style.setProperty('--drift-x', `${(localX / bounds.width - 0.5) * 70}px`);
    heroLight.style.setProperty('--drift-y', `${(localY / bounds.height - 0.5) * 48}px`);
  } else {
    target.style.setProperty('--spot-x', `${localX}px`);
    target.style.setProperty('--spot-y', `${localY}px`);
  }
}

function schedulePaint() {
  if (!paintRequest) paintRequest = requestAnimationFrame(paint);
}

for (const target of pointerTargets) {
  target.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || reducedMotion.matches) return;
    pointer = { target, x: event.clientX, y: event.clientY };
    schedulePaint();
  });
  target.addEventListener('pointerleave', () => {
    pointer = null;
    if (target === hero) {
      heroLight.style.removeProperty('--drift-x');
      heroLight.style.removeProperty('--drift-y');
    }
  });
}

window.addEventListener('scroll', schedulePaint, { passive: true });
window.addEventListener('resize', schedulePaint);
window.addEventListener('hashchange', schedulePaint);
new ResizeObserver(schedulePaint).observe(document.body);
schedulePaint();

const reveal = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    if (!reducedMotion.matches && !entry.target.matches(':focus-within')) {
      entry.target.classList.add('reveal-in');
    }
    reveal.unobserve(entry.target);
  }
}, { threshold: 0.15 });

for (const element of document.querySelectorAll('.section h2, .card, .service-list article, .demo, .steps li, .faq details, .case-card, .contact')) {
  if (element.matches('.demo h2, .contact h2, .pricing .card')) continue;
  reveal.observe(element);
}

for (const project of document.querySelectorAll('[data-case]')) {
  const disclosure = project.querySelector('[data-case-details]');
  const detail = document.getElementById(disclosure.getAttribute('aria-controls'));
  const gallery = project.querySelector('[data-case-gallery]');
  const screens = [...gallery.querySelectorAll('.case-screen')];
  const picker = gallery.querySelector('.case-picker');
  const choices = [...picker.querySelectorAll('[data-case-screen]')];

  function selectScreen(index) {
    for (const [position, screen] of screens.entries()) screen.hidden = position !== index;
    for (const choice of choices) choice.setAttribute('aria-pressed', Number(choice.dataset.caseScreen) === index);
  }

  picker.hidden = false;
  picker.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-case-screen]');
    if (choice) selectScreen(Number(choice.dataset.caseScreen));
  });

  detail.hidden = true;
  disclosure.hidden = false;
  disclosure.addEventListener('click', () => {
    detail.hidden = !detail.hidden;
    disclosure.setAttribute('aria-expanded', !detail.hidden);
    if (!detail.hidden) selectScreen(1);
  });

  const inquiry = project.querySelector('[data-case-contact]');
  const draft = project.querySelector('[data-case-draft]');
  const draftText = draft.querySelector('textarea');
  const status = project.querySelector('[data-case-copy-status]');
  if (/^[a-zA-Z0-9_]{5,32}$/.test(telegram)) {
    inquiry.href = `https://t.me/${telegram}?direct&text=${encodeURIComponent(draftText.value)}`;
  }
  inquiry.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(draftText.value);
      draft.hidden = true;
      status.textContent = 'Текст скопирован. Вставьте его в сообщении в Telegram.';
    } catch {
      draft.hidden = false;
      status.textContent = 'Скопируйте подготовленный текст и вставьте его в сообщении в Telegram.';
    }
  });
}
