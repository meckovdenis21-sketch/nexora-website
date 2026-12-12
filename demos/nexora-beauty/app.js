import { connect, dateText, labels, money, shift } from './data.js';
import { button, el, field, muted, row, select, submit } from './ui.js';
import { adminPanel } from './admin.js?v=privacy-hold';

const dialog = document.querySelector('#dialog');
const panel = document.querySelector('#panel');
const notice = document.querySelector('#notice');
let db;
let catalog;
let viewId = 0;
let filter = 'Все';
let currentView;

const serviceName = id => catalog.services.find(item => item.id === id)?.name;
const masterName = id => catalog.masters.find(item => item.id === id)?.name;
const note = message => { notice.textContent = message || ''; };
const run = async action => {
  note('');
  try { await action(); } catch (error) { note(error.message); }
};

function renderSite() {
  const categories = ['Все', ...new Set(catalog.services.map(item => item.category))];
  document.querySelector('#filters').replaceChildren(...categories.map(category => button(category, () => {
    filter = category;
    renderSite();
    document.querySelector('#filters [aria-pressed=true]').focus();
  }, 'chip', { 'aria-pressed': String(category === filter) })));
  document.querySelector('#services-list').replaceChildren(...catalog.services
    .filter(item => filter === 'Все' || item.category === filter)
    .map(item => el('article', { class: 'service' },
      el('h3', {}, item.name), el('p', {}, item.description), el('span', { class: 'duration' }, item.duration + ' мин'),
      el('span', { class: 'price' }, money(item.price)), button('Записаться', () => open('book', { service: item.id }))
    )));
  document.querySelector('#masters').replaceChildren(...catalog.masters.map(item => el('article', { class: 'master' },
    el('div', { class: 'master-image' }, el('img', { src: 'assets/master-' + item.id + '.webp', alt: '', loading: 'lazy' })),
    el('h3', {}, item.name), el('p', {}, item.role),
    button('Выбрать мастера', () => open('book', { master: item.id, service: item.services[0] }))
  )));
  document.querySelector('#faq').replaceChildren(...catalog.faq.map(([question, answer]) =>
    el('details', {}, el('summary', {}, question), el('p', {}, answer))));
}

const titles = { book: 'Онлайн-запись', visits: 'Мои визиты', chat: 'Telegram · симулятор', admin: 'Панель салона' };
async function open(view, options = {}) {
  if (!db) return;
  const id = ++viewId;
  currentView = view;
  document.querySelector('#dialog-title').textContent = options.move ? 'Перенос записи' : titles[view];
  dialog.classList.toggle('wide', view === 'admin');
  panel.replaceChildren();
  note('');
  if (!dialog.open) dialog.showModal();
  await run(async () => {
    catalog = await db.catalog();
    if (id !== viewId) return;
    if (view === 'book') showBooking(options);
    if (view === 'visits') await showVisits(panel);
    if (view === 'chat') showChat();
    if (view === 'admin') await adminPanel(panel, db, catalog, run, async () => {
      catalog = await db.catalog();
      renderSite();
    });
  });
}

function showBooking({ service, master, move, inChat = false } = {}, host = panel) {
  const chosenService = select(catalog.services.map(item => [item.id, item.name]), move?.service || service, { disabled: !!move });
  const chosenMaster = select([], null, { disabled: !!move });
  const date = el('input', { type: 'date', min: catalog.today, max: shift(catalog.today, 60), required: true,
    value: move && move.day >= catalog.today ? move.day : shift(catalog.today, 1) });
  const slotList = el('div', { class: 'slots', 'aria-live': 'polite' });
  const summary = muted('');
  const save = submit(move ? 'Подтвердить перенос' : 'Подтвердить запись');
  let chosenTime = '';
  let requestID = 0;
  const syncMasters = preferred => {
    const items = catalog.masters.filter(item => item.services.includes(Number(chosenService.value)));
    chosenMaster.replaceChildren(...items.map(item => el('option', { value: item.id }, item.name)));
    if (items.some(item => item.id === preferred)) chosenMaster.value = preferred;
  };
  const entry = () => ({ service: Number(chosenService.value), master: Number(chosenMaster.value), day: date.value });
  async function loadSlots() {
    const seq = ++requestID;
    save.disabled = true;
    chosenTime = '';
    const selection = entry();
    const item = move || catalog.services.find(item => item.id === selection.service);
    summary.textContent = item ? item.duration + ' мин · ' + money(item.price) + ' · ' + catalog.timezone : '';
    slotList.replaceChildren(muted('Загружаем время…'));
    if (!date.checkValidity() || !selection.master) {
      slotList.replaceChildren(muted('Выберите дату и мастера.'));
      return;
    }
    await run(async () => {
      const slots = await db.slots({ ...selection, id: move?.id });
      if (requestID !== seq || !host.isConnected || !slotList.isConnected) return;
      slotList.replaceChildren(...(slots.length ? slots.map(time => button(time, event => {
        chosenTime = time;
        for (const node of slotList.children) node.setAttribute('aria-pressed', String(node === event.currentTarget));
        save.disabled = false;
      }, 'chip', { 'aria-pressed': 'false' })) : [muted('На этот день свободного времени нет.')]));
    });
  }
  const form = el('form', { onsubmit: async event => {
    event.preventDefault();
    if (!chosenTime) return;
    save.disabled = true;
    const time = chosenTime;
    await run(async () => {
      try {
        const visit = move ? await db.change(move.id, { day: date.value, time }) : await db.book({ ...entry(), time });
        if (inChat) showChat('Визит подтверждён: ' + dateText(visit.day) + ', ' + visit.time + '.');
        else await open('visits');
        note((move ? 'Запись перенесена: ' : 'Запись подтверждена: ') + dateText(visit.day) + ', ' + visit.time + '.');
      } catch (error) {
        await loadSlots();
        throw error;
      }
    });
  } },
  el('div', { class: 'form-grid' }, field('Услуга', chosenService), field('Мастер', chosenMaster), field('Дата', date)),
  el('fieldset', {}, el('legend', {}, 'Свободное время'), slotList), summary, row(save));
  chosenService.addEventListener('change', () => { syncMasters(); loadSlots(); });
  chosenMaster.addEventListener('change', loadSlots);
  date.addEventListener('change', loadSlots);
  syncMasters(move?.master || master);
  host.replaceChildren(form);
  loadSlots();
}

async function showVisits(host, inChat = false) {
  const anchor = viewId;
  const entries = await db.visits();
  if (anchor !== viewId || !host.isConnected) return;
  const points = entries.filter(item => item.status === 'completed').reduce((sum, item) => sum + Math.floor(item.price / 20), 0);
  host.replaceChildren(muted('Демонстрационный баланс: ' + points + ' баллов'),
    ...entries.slice().sort((a, b) => (b.day + b.time).localeCompare(a.day + a.time)).map(item => {
      const editable = item.status === 'confirmed' && item.day >= catalog.today;
      return el('article', { class: 'visit' },
        el('strong', {}, item.title), el('p', {}, dateText(item.day) + ' · ' + item.time + ' · ' + masterName(item.master)),
        muted(labels[item.status] + ' · ' + money(item.price)),
        editable ? row(
          button('Перенести', () => inChat ? showBooking({ move: item, inChat: true }, host) : open('book', { move: item })),
          button('Отменить', () => {
            const confirm = el('div', {}, el('p', {}, 'Отменить этот визит?'), row(
              button('Да, отменить', event => run(async () => {
                const control = event.currentTarget;
                control.disabled = true;
                try {
                  await db.change(item.id);
                  await showVisits(host, inChat);
                  note('Запись отменена.');
                } finally { control.disabled = false; }
              }), 'primary'),
              button('Оставить запись', () => confirm.remove())
            ));
            const card = host.querySelector('[data-confirm]');
            if (card) card.remove();
            confirm.dataset.confirm = '';
            host.append(confirm);
            confirm.querySelector('button').focus();
          })
        ) : null);
    }),
    entries.length ? null : el('p', {}, 'У вас пока нет визитов.'),
    row(button('Новая запись', () => inChat ? showBooking({ inChat: true }, host) : open('book'), 'primary'))
  );
}

function showChat(message = 'Здравствуйте! Я помощник NEXORA Beauty. Чем могу помочь?') {
  const output = el('div', { 'aria-live': 'polite' });
  const bubble = el('p', {}, message);
  const chat = el('div', { class: 'telegram' }, bubble, row(
    button('Услуги и цены', () => {
      bubble.textContent = catalog.services.map(item => item.name + ' · ' + money(item.price) + ' · ' + item.duration + ' мин').join('\n');
      output.replaceChildren();
    }),
    button('Записаться', () => { bubble.textContent = 'Выберите услугу, мастера и время.'; showBooking({ inChat: true }, output); }),
    button('Мои визиты', () => { bubble.textContent = 'Ваши визиты и управление записью.'; run(() => showVisits(output, true)); }),
    button('FAQ', () => {
      bubble.textContent = 'Частые вопросы';
      output.replaceChildren(...catalog.faq.map(([q, a]) => el('details', {}, el('summary', {}, q), el('p', {}, a))));
    }),
    button('Напоминание', () => run(async () => {
      const visit = (await db.visits()).find(item => item.status === 'confirmed' && item.day >= catalog.today);
      bubble.textContent = visit ? 'Пример напоминания · ' + visit.title + ', ' + dateText(visit.day) + ' в ' + visit.time :
        'Создайте тестовый визит, чтобы увидеть пример напоминания.';
      output.replaceChildren();
    }))
  ), output);
  panel.replaceChildren(muted('Действия симулятора видны в «Моих визитах» и панели салона.'), chat);
}

dialog.querySelector('.close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { ++viewId; currentView = null; });
document.querySelectorAll('[data-open]').forEach(control => control.addEventListener('click', () => open(control.dataset.open)));
window.addEventListener('storage', event => {
  if (db?.demo && event.key === 'nexora-beauty-v1') run(async () => {
    catalog = await db.catalog();
    renderSite();
    if (['admin', 'visits'].includes(currentView)) await open(currentView);
  });
});

try {
  db = await connect();
  catalog = await db.catalog();
  renderSite();
} catch (error) {
  const failure = document.querySelector('#boot-error');
  failure.textContent = 'Не удалось открыть приложение. ' + error.message;
  failure.hidden = false;
  document.querySelectorAll('[data-open]').forEach(control => { control.disabled = true; });
}
