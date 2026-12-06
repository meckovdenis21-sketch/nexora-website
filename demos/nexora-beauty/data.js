const storageKey = 'nexora-beauty-v1';

export const labels = {
  confirmed: 'Подтверждена',
  completed: 'Завершена',
  cancelled: 'Отменена',
  no_show: 'Неявка'
};
export const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const dateText = day => new Date(day + 'T12:00:00').toLocaleDateString('ru-RU', {
  day: 'numeric', month: 'long', weekday: 'short'
});
export const money = value => new Intl.NumberFormat('ru-RU').format(value) + ' ₽';
export const weekday = day => (new Date(day + 'T12:00:00').getDay() + 6) % 7;
export const minutes = value => {
  const [hours, mins] = value.split(':').map(Number);
  return hours * 60 + mins;
};
export function clock(value) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
}
export function shift(day, offset = 0) {
  const local = new Date(day + 'T12:00:00Z');
  local.setUTCDate(local.getUTCDate() + offset);
  return local.toISOString().slice(0, 10);
}
function wallTime() {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Yekaterinburg', dateStyle: 'short', timeStyle: 'short'
  }).formatToParts(new Date());
  const part = name => parts.find(item => item.type === name).value;
  return [`${part('year')}-${part('month')}-${part('day')}`, `${part('hour')}:${part('minute')}`];
}
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
  octet => octet.toString(16).padStart(2, '0')).join('');

export async function connect() {
  const config = await fetch('./runtime.json', { cache: 'no-store' });
  if (!config.ok) throw new Error('Конфигурация недоступна.');
  if ((await config.json()).server) {
    const remote = await fetch('./api/catalog', { cache: 'no-store' });
    if (!remote.ok) throw new Error('Сервер временно недоступен.');
    return serverData(await remote.json());
  }
  const result = await fetch('./catalog.json');
  if (!result.ok) throw new Error('Каталог недоступен.');
  return demoData(await result.json());
}

function demoData(base) {
  const now = wallTime()[0];
  const initial = {
    ...base,
    visits: [
      [1, 1, shift(now, -2), '11:00', 'completed', 'demo'],
      [3, 2, shift(now, -1), '14:00', 'completed', 'client-01'],
      [5, 3, shift(now, -3), '14:00', 'completed', 'client-02']
    ].map(([service, master, day, time, status, owner], index) => {
      const item = base.services.find(entry => entry.id === service);
      return { id: 'example-' + index, service, master, day, time, status, owner,
        title: item.name, duration: item.duration, price: item.price };
    })
  };
  const read = () => JSON.parse(localStorage.getItem(storageKey) || 'null') || structuredClone(initial);
  const write = update => {
    const transaction = () => {
      const data = read();
      const result = update(data);
      localStorage.setItem(storageKey, JSON.stringify(data));
      return result;
    };
    return navigator.locks ? navigator.locks.request(storageKey, transaction) : Promise.resolve().then(transaction);
  };
  const own = (data, id) => {
    const item = data.visits.find(entry => entry.id === id && entry.owner === 'demo');
    if (!item) throw new Error('Запись не найдена.');
    return item;
  };
  const available = (data, service, master, day, id) => {
    const [today, time] = wallTime();
    const staff = data.masters.find(item => item.id === master && item.services.includes(service));
    const treatment = data.services.find(item => item.id === service);
    if (!staff || !treatment || day < today || day > shift(today, 60) || !staff.days.includes(weekday(day))) return [];
    const duration = id ? own(data, id).duration : treatment.duration;
    const busy = data.visits.filter(item => item.id !== id && item.master === master && item.day === day && item.status !== 'cancelled');
    const slots = [];
    for (let start = minutes(staff.opens); start + duration <= minutes(staff.closes); start += 15) {
      if ((day > today || clock(start) > time) &&
          busy.every(item => start + duration <= minutes(item.time) || minutes(item.time) + item.duration <= start)) {
        slots.push(clock(start));
      }
    }
    return slots;
  };
  const assertSlot = (data, entry, id) => {
    if (!available(data, entry.service, entry.master, entry.day, id).includes(entry.time)) {
      throw new Error('Время недоступно. Выберите другой интервал.');
    }
  };
  return {
    demo: true,
    catalog: async () => ({ ...read(), today: wallTime()[0], timezone: 'Asia/Yekaterinburg' }),
    slots: async ({ service, master, day, id }) => available(read(), service, master, day, id),
    visits: async () => read().visits.filter(item => item.owner === 'demo'),
    book: entry => write(data => {
      assertSlot(data, entry);
      const item = data.services.find(service => service.id === entry.service);
      const visit = { ...entry, id: random().slice(0, 16), owner: 'demo', status: 'confirmed',
        title: item.name, duration: item.duration, price: item.price };
      data.visits.push(visit);
      return visit;
    }),
    change: (id, move) => write(data => {
      const old = own(data, id);
      if (old.status !== 'confirmed' || old.day + 'T' + old.time <= wallTime().join('T')) {
        throw new Error('Изменить можно только предстоящую запись.');
      }
      if (move) {
        assertSlot(data, { ...old, ...move }, id);
        Object.assign(old, move);
      } else {
        old.status = 'cancelled';
      }
      return old;
    }),
    adminVisits: async () => read().visits,
    status: (id, status) => write(data => {
      const item = data.visits.find(visit => visit.id === id);
      if (!item || item.status !== 'confirmed' || !['completed', 'cancelled', 'no_show'].includes(status)) {
        throw new Error('Недопустимый статус.');
      }
      item.status = status;
    }),
    service: (id, values) => write(data => Object.assign(data.services.find(item => item.id === id), values)),
    schedule: (id, values) => write(data => {
      const blocked = data.visits.some(item => item.master === id && item.status === 'confirmed'
        && item.day >= wallTime()[0] && (!values.days.includes(weekday(item.day)) ||
          item.time < values.opens || minutes(item.time) + item.duration > minutes(values.closes)));
      if (blocked) throw new Error('Новое расписание исключает подтверждённую запись.');
      Object.assign(data.masters.find(item => item.id === id), values);
    }),
    reset: () => write(data => Object.assign(data, structuredClone(initial)))
  };
}

function serverData(initial) {
  let token = sessionStorage.getItem(storageKey + '-admin') || '';
  const sessionKey = storageKey + '-owner';
  const owner = localStorage.getItem(sessionKey) || random();
  localStorage.setItem(sessionKey, owner);
  let first = initial;
  async function request(path, method = 'GET', body) {
    const headers = { 'X-Visit-Key': owner };
    if (path.startsWith('admin/') && token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const result = await fetch('./api/' + path, { method, headers, body: body && JSON.stringify(body) });
    if (!result.ok) {
      if (result.status === 401 && path.startsWith('admin/')) {
        token = '';
        sessionStorage.removeItem(storageKey + '-admin');
      }
      const payload = await result.json().catch(() => ({}));
      const error = new Error(typeof payload.detail === 'string' ? payload.detail : 'Проверьте введённые данные.');
      error.status = result.status;
      throw error;
    }
    if (result.status === 204) return;
    return path.endsWith('.csv') ? result.blob() : result.json();
  }
  return {
    demo: false,
    hasSession: () => Boolean(token),
    catalog: async () => {
      const result = first || await request('catalog');
      first = null;
      return result;
    },
    slots: ({ service, master, day, id }) => request('slots?' +
      new URLSearchParams({ service, master, day, ...(id ? { visit: id } : {}) })),
    visits: () => request('visits'),
    book: entry => request('visits', 'POST', entry),
    change: (id, move) => request('visits/' + id, move ? 'PATCH' : 'DELETE', move),
    adminVisits: () => request('admin/visits'),
    status: (id, status) => request('admin/visits/' + id + '?status=' + status, 'PATCH'),
    service: (id, values) => request('admin/services/' + id, 'PUT', values),
    schedule: (id, values) => request('admin/schedules/' + id, 'PUT', values),
    export: () => request('admin/export.csv'),
    login: async password => {
      ({ token } = await request('admin/login', 'POST', { password }));
      sessionStorage.setItem(storageKey + '-admin', token);
    },
    logout: async () => {
      await request('admin/logout', 'POST');
      token = '';
      sessionStorage.removeItem(storageKey + '-admin');
    }
  };
}
