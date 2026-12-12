import { dateText, labels, minutes, money, shift, weekday, weekdays } from './data.js';
import { button, el, field, muted, row, select, submit } from './ui.js';

const sections = { calendar: 'Календарь', team: 'Расписание', services: 'Услуги', clients: 'Клиенты', analytics: 'Аналитика' };

export async function adminPanel(host, db, initial, run, refreshSite) {
  let catalog = initial;
  let section = 'calendar';
  let day = catalog.today;
  let staff = 0;
  let visits;

  const name = id => catalog.masters.find(item => item.id === id)?.name || 'Мастер';
  const display = message => {
    const status = document.querySelector('#notice');
    status.textContent = message;
  };
  const load = async () => {
    try {
      visits = await db.adminVisits();
      render();
    } catch (error) {
      if (error.status !== 401) throw error;
      showLogin();
    }
  };
  function showLogin() {
    const password = el('input', { type: 'password', required: true, maxlength: 256, autocomplete: 'current-password' });
    host.replaceChildren(el('form', { onsubmit: event => {
      event.preventDefault();
      run(async () => { await db.login(password.value); await load(); });
    } }, field('Пароль администратора', password), row(submit('Войти'))));
  }
  function visitCard(visit, editable = true) {
    const status = select(Object.entries(labels).filter(([id]) => id !== 'confirmed'), 'completed', {
      'aria-label': 'Новый статус'
    });
    return el('article', { class: 'visit' },
      el('strong', {}, visit.time + ' · ' + visit.title),
      el('p', {}, dateText(visit.day) + ' · ' + name(visit.master)),
      muted(labels[visit.status] + ' · ' + money(visit.price) + ' · ' + visit.duration + ' мин'),
      editable && visit.status === 'confirmed' ? el('form', { onsubmit: event => {
        event.preventDefault();
        run(async () => { await db.status(visit.id, status.value); await load(); display('Статус сохранён.'); });
      } }, row(status, submit('Сохранить статус'))) : null
    );
  }
  function calendar() {
    const monday = shift(day, -weekday(day));
    const date = el('input', { type: 'date', value: day, onchange: event => {
      if (event.target.value) { day = event.target.value; render(); }
    } });
    const filtered = visits.filter(item => !staff || item.master === staff);
    const list = filtered.filter(item => item.day === day).sort((a, b) => a.time.localeCompare(b.time));
    return el('div', {},
      el('div', { class: 'form-grid' }, field('Дата календаря', date),
        field('Мастер', select([[0, 'Все мастера'], ...catalog.masters.map(item => [item.id, item.name])], staff,
          { onchange: event => { staff = Number(event.target.value); render(); } }))),
      row(button('← Неделя', () => { day = shift(day, -7); render(); }),
        button('Сегодня', () => { day = catalog.today; render(); }),
        button('Неделя →', () => { day = shift(day, 7); render(); })),
      el('div', { class: 'week', 'aria-label': 'Дни недели' }, weekdays.map((label, index) => {
        const value = shift(monday, index);
        const count = filtered.filter(item => item.day === value && item.status !== 'cancelled').length;
        return button([label, el('strong', {}, value.slice(-2)), count + ' зап.'], () => { day = value; render(); },
          'chip', { 'aria-pressed': String(day === value), 'aria-label': dateText(value) + ', записей: ' + count });
      })),
      el('h3', {}, dateText(day)), list.length ? list.map(item => visitCard(item)) : muted('На выбранный день записей нет.')
    );
  }
  function services() {
    return el('div', { class: 'admin-layout' }, catalog.services.map(item => {
      const title = el('input', { value: item.name, required: true, maxlength: 80, readonly: db.demo });
      const price = el('input', { type: 'number', min: 0, max: 1000000, required: true, value: item.price });
      const duration = el('input', { type: 'number', min: 15, max: 480, step: 15, required: true, value: item.duration });
      return el('form', { class: 'visit', onsubmit: event => {
        event.preventDefault();
        run(async () => {
          if (!title.value.trim()) throw new Error('Укажите название услуги.');
          await db.service(item.id, { name: db.demo ? item.name : title.value.trim(), price: Number(price.value), duration: Number(duration.value) });
          catalog = await db.catalog();
          await refreshSite();
          render();
          display('Услуга обновлена.');
        });
      } }, field('Название', title), el('div', { class: 'form-grid' }, field('Цена, ₽', price), field('Длительность, мин', duration)),
      submit('Сохранить услугу'));
    }));
  }
  function schedules() {
    return el('div', { class: 'admin-layout' }, catalog.masters.map(item => {
      const opens = el('input', { type: 'time', step: 900, required: true, value: item.opens });
      const closes = el('input', { type: 'time', step: 900, required: true, value: item.closes });
      const days = weekdays.map((_, index) => el('input', { type: 'checkbox', checked: item.days.includes(index) }));
      return el('form', { class: 'visit', onsubmit: event => {
        event.preventDefault();
        run(async () => {
          if (opens.value >= closes.value || minutes(opens.value) % 15 || minutes(closes.value) % 15) {
            throw new Error('Укажите часы работы с шагом 15 минут.');
          }
          await db.schedule(item.id, { opens: opens.value, closes: closes.value,
            days: days.flatMap((control, index) => control.checked ? [index] : []) });
          catalog = await db.catalog();
          render();
          display('Расписание обновлено.');
        });
      } }, el('h3', {}, item.name), muted(item.role),
      el('fieldset', {}, el('legend', {}, 'Рабочие дни'), el('div', { class: 'weekdays' },
        days.map((control, index) => field(weekdays[index], control)))),
      el('div', { class: 'schedule-fields' }, field('Начало', opens), field('Конец', closes)), row(submit('Сохранить расписание')));
    }));
  }
  function clients() {
    const owners = new Map();
    for (const visit of visits) {
      if (!owners.has(visit.owner)) owners.set(visit.owner, []);
      owners.get(visit.owner).push(visit);
    }
    return el('div', {}, owners.size ? [...owners.values()].map((items, index) =>
      el('details', {}, el('summary', {}, 'Клиент ' + (index + 1) + ' · визитов: ' + items.length),
        items.slice().sort((a, b) => (b.day + b.time).localeCompare(a.day + a.time)).map(item => visitCard(item, false)))) :
      muted('Клиентская база пока пуста.'));
  }
  function analytics() {
    const start = shift(day, -weekday(day));
    const days = Array.from({ length: 7 }, (_, index) => shift(start, index));
    const scope = visits.filter(item => days.includes(item.day));
    const completed = scope.filter(item => item.status === 'completed');
    const active = scope.filter(item => ['confirmed', 'completed'].includes(item.status));
    const metrics = [
      ['Записей в работе и завершено', active.length],
      ['Выручка за завершённые визиты', money(completed.reduce((sum, item) => sum + item.price, 0))],
      ['Ожидаемая выручка', money(active.filter(item => item.status === 'confirmed').reduce((sum, item) => sum + item.price, 0))]
    ];
    return el('div', {}, el('h3', {}, dateText(start) + ' — ' + dateText(days[6])),
      row(button('← Неделя', () => { day = shift(day, -7); render(); }),
        button('Текущая', () => { day = catalog.today; render(); }),
        button('Неделя →', () => { day = shift(day, 7); render(); })),
      el('div', { class: 'metrics' }, metrics.map(([label, value]) => el('div', { class: 'metric' }, label, el('strong', {}, value)))),
      catalog.masters.map(item => {
        const capacity = item.days.length * (minutes(item.closes) - minutes(item.opens));
        const booked = active.filter(visit => visit.master === item.id).reduce((sum, visit) => sum + visit.duration, 0);
        const percent = capacity ? Math.round(booked / capacity * 100) : 0;
        return el('div', { class: 'visit' }, el('strong', {}, item.name),
          el('p', {}, booked + ' из ' + capacity + ' мин по текущему расписанию · ' + (capacity ? percent + '%' : 'нет рабочих часов')),
          el('progress', { max: 100, value: Math.min(percent, 100), 'aria-label': 'Загрузка · ' + item.name }));
      }));
  }
  async function download() {
    const fields = ['id', 'day', 'time', 'title', 'master', 'duration', 'price', 'status'];
    const cell = value => {
      const text = String(value);
      return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    };
    const blob = db.demo ? new Blob(['\ufeff', fields.join(','), '\r\n',
      visits.map(item => fields.map(key => cell(item[key])).join(',')).join('\r\n')], { type: 'text/csv' }) : await db.export();
    const url = URL.createObjectURL(blob);
    const link = el('a', { href: url, download: 'beauty-visits.csv' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render() {
    const content = { calendar, team: schedules, services, clients, analytics };
    host.replaceChildren(
      muted(db.demo ? 'Демо-панель · синтетические данные в этом браузере' : 'Локальная панель · рабочая база SQLite'),
      el('nav', { class: 'admin-nav', 'aria-label': 'Разделы панели' }, Object.entries(sections).map(([id, label]) =>
        button(label, () => { section = id; render(); host.querySelector('[aria-pressed=true]').focus(); }, 'chip',
          { 'aria-pressed': String(section === id) }))),
      content[section](),
      row(button('Экспорт CSV', () => run(download)),
        db.demo ? button('Сбросить демо', () => {
          if (window.confirm('Удалить изменения демонстрации в этом браузере?')) run(async () => {
            await db.reset();
            catalog = await db.catalog();
            await refreshSite();
            await load();
          });
        }) : button('Выйти', () => run(async () => { await db.logout(); showLogin(); })))
    );
  }
  if (db.demo || db.hasSession()) await load();
  else showLogin();
}
