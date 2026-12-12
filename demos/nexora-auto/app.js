const view = document.querySelector('#view');
const config = await fetch('./config.json').then(response => {
  if (!response.ok) throw Error('Конфигурация недоступна');
  return response.json();
}).catch(() => {
  view.textContent = 'Не удалось загрузить конфигурацию. Откройте приложение через HTTP и обновите страницу.';
});
if (config) start(config);

function start({ company, theme, brands, services, statuses, transitions, text }) {
  const key = 'nexora-auto:v1';
  const live = Boolean(company.live);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money = value => value == null ? '—' : new Intl.NumberFormat('ru-RU', {style:'currency',currency:'RUB',maximumFractionDigits:0}).format(value);
  const date = value => value ? new Date(value).toLocaleString('ru-RU', {dateStyle:'short',timeStyle:'short'}) : '—';
  const currentTime = () => new Date().toISOString();
  const findService = id => services.find(item => item[0] === id) || services[0];
  const serviceName = order => findService(order.service)[1];
  const car = order => [order.brand,order.model,order.year].join(' ');
  const known = id => local.orders.find(order => order.id === id);
  const today = new Date();
  const maxYear = today.getFullYear() + 1;
  const minDate = live && company.timeZone ? new Intl.DateTimeFormat('sv-SE',{timeZone:company.timeZone,dateStyle:'short',timeStyle:'short'}).format(today).replace(' ','T') : new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  const fresh = service => ({brand:'',model:'',year:'',service:service || '',problem:'',desired:''});
  const sample = (id, brand, model, year, status, service, history, more = {}) => ({
    id,brand,model,year,status,service,desired:'',cost:null,master:'',comment:'',eta:'',offer:null,
    history:history.map((step,index) => ({status:step,at:new Date(Date.UTC(2026,0,15,8,30 + index * 45)).toISOString()})),...more
  });
  const seed = () => ({orders:[
    sample('AUTO-1042','Toyota','Camry',2020,'approval','brakes',['new','confirmed','received','diagnosis','approval'],{cost:1500,master:'Мастер смены А',comment:'Осмотр завершён. Ожидается решение по дополнительным работам.',eta:'2026-01-16T15:00',offer:{title:'Замена комплекта передних колодок',cost:6800,state:'pending'}}),
    sample('AUTO-1043','Kia','Rio',2019,'confirmed','maintenance',['new','confirmed']),
    sample('AUTO-1044','Lada','Vesta',2022,'repair','suspension',['new','confirmed','received','diagnosis','repair'],{cost:8300,comment:'Детали получены, работы начаты.'}),
    sample('AUTO-1045','Volkswagen','Polo',2021,'ready','alignment',['new','confirmed','received','diagnosis','ready'],{cost:2500,comment:'Работы завершены. Автомобиль готов к выдаче.'})
  ]});
  let local = live ? {orders:[]} : read();
  let draft = fresh(), step = 0, selected = '', lookup = '', clientOrder = null;
  let calcService = services[0][0], dashboardMode = 'board', filter = '', filterStatus = '', dashboardGroup = 'all';
  let auth = '', trackingKey = '', showCredentials = false, requestKey = '', callbackVersion = 0, saving = false, focusHeading = false;
  let botMessages = [{message:'Здравствуйте! Выберите действие в меню симулятора.'}];
  let priorRoute = '';
  document.documentElement.style.setProperty('--accent', theme.accent);
  document.querySelector('#notice').textContent = live ? 'Рабочий режим NEXORA Auto' : text.notice;
  document.querySelector('#footer-copy').textContent = live ? company.name : 'Синтетические заявки · данные сохраняются в этом браузере';
  document.querySelector('#reset').hidden = live;

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value?.orders) ? value : seed();
    } catch { return seed(); }
  }

  function store() {
    try { localStorage.setItem(key,JSON.stringify(local)); }
    catch { toast('Хранилище браузера недоступно. Данные сохранятся до перезагрузки.'); }
  }

  function toast(message) {
    const node = document.querySelector('#toast');
    node.textContent = message;
    setTimeout(() => { if (node.textContent === message) node.textContent = ''; },3800);
  }

  async function api(path, method = 'GET', data, admin = false) {
    const headers = {};
    if (data) headers['Content-Type'] = 'application/json';
    if (admin) headers.Authorization = 'Bearer ' + auth;
    const response = await fetch('./api/' + path,{method,headers,body:data ? JSON.stringify(data) : undefined});
    if (response.status === 401 && admin) {
      auth = '';
      local = {orders:[]};
      selected = '';
      render();
    }
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      const error = Error(typeof result.detail === 'string' ? result.detail : 'Проверьте введённые данные.');
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  const section = (title, body, label = '') => `<section class="wrap section"><div class="head"><div>${label ? `<p class="eyebrow">${label}</p>` : ''}<h1 tabindex="-1">${title}</h1></div></div>${body}</section>`;
  const button = (label, action, extra = '', kind = 'ghost') => `<button type="button" class="${kind}" data-action="${action}" ${extra}>${label.replace(' ↗',arrow)}</button>`;
  const arrow = '<span class="arrow" aria-hidden="true"></span>';
  const link = (label, route, kind = '') => `<a class="button ${kind}" href="#${route}">${label.replace(" ↗", arrow)}</a>`;
  const option = (value, label, active) => `<option value="${esc(value)}" ${value === active ? 'selected' : ''}>${esc(label)}</option>`;
  const serviceOptions = value => option('', 'Выберите услугу', value) + option('diagnostics', 'Не знаю, что сломалось — нужна диагностика', value) + services.filter(item => item[0] !== 'diagnostics').map(item => option(item[0],item[1],value)).join('');
  const demoFields = Object.freeze({
    model: 'Демо-модель',
    problem: 'Тестовый симптом: шум при торможении.',
    master: 'Мастер смены А',
    comment: 'Тестовое сообщение о ремонте.',
    internal: 'Внутренняя заметка для демонстрации.',
    title: 'Проверка тормозной системы'
  });
  const demoValue = (name, value) => !live && Object.hasOwn(demoFields, name) ? demoFields[name] : value;
  const demoReadonly = name => !live && Object.hasOwn(demoFields, name) ? 'readonly' : '';
  const field = (label, name, value, attrs = '') => `<label class="field">${label}<input name="${name}" value="${esc(demoValue(name, value))}" ${attrs} ${demoReadonly(name)}></label>`;
  const row = (label, value, cls = '') => `<div class="line"><span>${label}</span><strong class="${cls}">${value}</strong></div>`;
  const textarea = (label, name, value, max) => `<label class="field">${label}<textarea name="${name}" maxlength="${max}" ${demoReadonly(name)}>${esc(demoValue(name, value))}</textarea></label>`;
  const submit = (label, extra='') => `<button class="primary" type="submit" ${extra}>${label.replace(' ↗',arrow)}</button>`;

  function estimate(id) {
    const [,name,,labor,parts] = findService(id);
    return `<p class="tag">${esc(live ? 'Предварительная оценка' : 'Демонстрационная оценка')}</p><h3>${esc(name)}</h3>
      ${labor == null ? '<p class="muted">Нужна диагностика. Работы и запчасти рассчитываются индивидуально.</p>' : row('Работы',money(labor)) + row('Запчасти и расходники',money(parts)) + row('Предварительно',money(labor+parts),'total')}
      <p class="muted">${esc(text.pricing)}</p>`;
  }

  function catalog(all) {
    return `<section class="wrap section"><div class="head"><div><p class="eyebrow">Обслуживание</p><h2 tabindex="-1">Услуги автосервиса</h2></div>
      ${all ? link('Рассчитать стоимость','calc','ghost') : `<a class="text-link" href="#services">Все услуги ${arrow}</a>`}</div><div class="grid">
      ${services.slice(0,all ? services.length : 3).map(([id,name,description,,,symbol]) => `<article class="card service"><b aria-hidden="true">${esc(symbol)}</b><h3>${esc(name)}</h3><p>${esc(description)}</p><a href="#book/${esc(id)}" aria-label="Выбрать услугу: ${esc(name)}">Выбрать услугу ${arrow}</a></article>`).join('')}</div></section>`;
  }

  function faq() {
    const items = [
      ['Когда запись считается подтверждённой?','После подтверждения администратором. В форме можно указать удобные дату и время.'],
      ['Когда известна итоговая стоимость?','После оценки автомобиля и согласования работ и запчастей.'],
      ['Что делать, если причина неисправности неизвестна?','Выберите диагностику и опишите симптомы. Специалист определит объём проверки.'],
      ['Как согласовать дополнительные работы?','Откройте заказ в разделе «Статус ремонта» и примите решение по предложению мастера.'],
    ];
    return `<section class="wrap section"><div class="head"><h2>Частые вопросы</h2></div>${items.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>`;
  }

  function contacts() {
    return `<div class="panel stack"><h3>${esc(company.name)}</h3>${company.city ? `<p>${esc([company.city,company.address].filter(Boolean).join(', '))}</p>` : ''}
      ${company.links.map(([label,url]) => `<a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${arrow}</a>`).join('') || '<p class="muted">Демонстрационный автосервис.</p>'}</div>`;
  }

  const stages = [
    ['confirmed','Запись','Время визита'],
    ['received','Приёмка','Передача автомобиля'],
    ['diagnosis','Диагностика','Осмотр автомобиля'],
    ['approval','Согласование','Решение по работам'],
    ['repair','Ремонт','Выполнение работ'],
    ['ready','Выдача','Подготовка к выдаче'],
  ];

  function routeMap(order, compact = false) {
    const seen = new Set(order.history.map(entry => entry.status));
    if (order.status === 'done') seen.add('ready');
    return `<ol class="repair-map ${compact ? 'compact' : ''}" aria-label="Этапы ремонта">
      ${stages.map(([id,label,description],index) => {
        const active = id === order.status;
        return `<li class="${active ? 'current' : seen.has(id) ? 'complete' : ''}" ${active ? 'aria-current="step"' : ''}>
          <span class="stop" aria-hidden="true">${String(index+1).padStart(2,'0')}</span><strong>${label}</strong>
          <small>${active ? (compact ? 'Сейчас' : statuses[id]) : seen.has(id) ? 'Пройдено' : description}</small></li>`;
      }).join('')}</ol>`;
  }

  function demoPreview() {
    const order = known('AUTO-1042');
    if (!order || live) return '';
    return `<section class="wrap section service-console"><div class="head"><div><p class="eyebrow">Кабинет клиента</p><h2>Что с автомобилем?</h2></div>
      ${link('Открыть тестовый заказ ↗','track/'+order.id,'ghost')}</div>
      <article class="console-card"><div class="console-top"><div><p class="mono muted">Тестовый заказ · ${order.id}</p><h3>${esc(car(order))}</h3></div><p class="tag">${esc(statuses[order.status])}</p></div>
      ${routeMap(order,true)}<div class="console-foot"><p>Согласованная стоимость <strong>${money(order.cost)}</strong></p><p>Предварительная готовность <strong>${esc(date(order.eta))}</strong></p><a class="text-link" href="#track/${order.id}">Комментарий мастера и история ${arrow}</a></div></article>
      <div class="demo-navigation"><a href="#calc"><strong>Калькулятор</strong><span>Работы и запчасти ${arrow}</span></a><a href="#dashboard"><strong>Панель мастера</strong><span>Kanban и заявки ${arrow}</span></a><a href="#bot"><strong>Telegram</strong><span>Симулятор записи ${arrow}</span></a></div></section>`;
  }

  function home() {
    return `<section class="hero"><div class="wrap hero-inner"><div class="hero-copy"><p class="eyebrow">${esc([company.name,company.city].filter(Boolean).join(' · '))}</p>
      <h1 tabindex="-1">Ремонт<br><em>под контролем</em></h1><p class="lede">Запишитесь в сервис и следите за ремонтом. Согласуйте работы и узнайте, когда можно забрать автомобиль.</p>
      <div class="actions">${link('Записаться на сервис ↗','book')}${link('Отследить ремонт','track','ghost')}</div></div>
      <img class="hero-art" src="assets/vehicle.svg" width="850" height="500" alt=""><div class="hero-meta mono"><span>Запись / Диагностика / Выдача</span><span>● ${live ? 'Сервис' : 'Интерактивное демо'}</span></div></div></section>
      ${demoPreview()}${catalog(false)}${faq()}<section class="wrap section"><div class="head"><h2>Контакты</h2></div>${contacts()}</section>`;
  }

  const steps = ['Марка автомобиля','Модель и год','Услуга','Описание проблемы','Предварительный расчёт','Желаемые дата и время','Подтверждение заявки'];

  function booking() {
    const fields = [
      () => `<label class="field">Марка<select aria-label="Марка" name="brand" required>${option('','Выберите марку',draft.brand)}${brands.map(brand=>option(brand,brand,draft.brand)).join('')}</select></label>`,
      () => `<div class="pair">${field('Модель','model',draft.model,'required maxlength="60"')}${field('Год','year',draft.year,`required type="number" min="1950" max="${maxYear}"`)}</div>`,
      () => `<label class="field">Услуга<select aria-label="Услуга" name="service" required>${serviceOptions(draft.service)}</select></label>`,
      () => textarea(live ? 'Опишите симптомы без контактных данных' : 'Вымышленное описание симптомов','problem',draft.problem,600),
      () => estimate(draft.service),
      () => field('Желаемые дата и время','desired',draft.desired,`type="datetime-local" required min="${minDate}"`) + '<p class="muted">Это пожелание. Время подтвердит администратор.</p>',
      () => row('Автомобиль',esc(car(draft))) + row('Услуга',esc(serviceName(draft))) + row('Желаемое время',esc(date(draft.desired))) + `<p class="muted">${live ? 'Сохраните код и секрет заказа после отправки.' : 'Заявка будет видна в демонстрационной панели этого браузера.'}</p>`
    ];
    return section('Запись на обслуживание',`<div class="split"><form class="panel stack" data-form="book">
      <div class="steps" aria-hidden="true">${steps.map((_,i)=>`<span class="${i<=step?'active':''}"></span>`).join('')}</div>
      <p class="eyebrow">Шаг ${step+1} из 7</p><h2 style="font-size:clamp(1.6rem,4vw,2.4rem)">${steps[step]}</h2>${fields[step]()}
      <div class="actions">${step ? button('Назад','back') : ''}${submit(step === 6 ? 'Создать заявку' : 'Продолжить ↗')}</div></form>
      <aside class="panel stack booking-side"><h3>Маршрут записи</h3><ol class="booking-map">${steps.map((label,index)=>`<li class="${index === step ? 'current' : index < step ? 'complete' : ''}" ${index === step ? 'aria-current="step"' : ''}><span aria-hidden="true">${String(index+1).padStart(2,'0')}</span>${label}</li>`).join('')}</ol><h3>Ваша заявка</h3>${row('Автомобиль',esc([draft.brand,draft.model,draft.year].filter(Boolean).join(' ') || '—'))}${row('Услуга',draft.service ? esc(serviceName(draft)) : '—')}${row('Желаемое время',esc(date(draft.desired)))}</aside></div>`);
  }

  function tracking() {
    const order = live ? clientOrder : known(lookup || 'AUTO-1042');
    const lookupForm = `<form class="panel stack" data-form="track">${field('Код заказа','id',lookup || (!live ? 'AUTO-1042' : ''),'required maxlength="60"')}${live ? field('Секрет заказа','secret',trackingKey,'required type="password" maxlength="160"') : '<p class="muted">Пример синтетического заказа: AUTO-1042.</p>'}<div>${submit('Открыть заказ')}</div></form>`;
    if (!order) return section('Статус ремонта',lookupForm + (lookup ? '<p class="muted">Заказ недоступен. Проверьте код и секрет.</p>' : ''));
    const offer = order.offer;
    const credentials = live && showCredentials ? `<article class="panel stack"><p>Сохраните код и секрет заказа. Они понадобятся при следующем входе.</p>${row('Код',esc(order.id))}${field('Секрет заказа','new-secret',trackingKey,'readonly')}${button('Скрыть секрет','hide-secret')}</article>` : '';
    return section('Статус ремонта',`<div class="panel repair-overview"><div class="console-top"><h2>Маршрут автомобиля</h2><p class="mono muted">${esc(order.id)}</p></div>${routeMap(order)}</div><div class="split"><div class="stack">${credentials}<article class="panel stack"><h2>${esc(car(order))}</h2><p class="tag">${esc(statuses[order.status])}</p>
      ${row('Услуга',esc(serviceName(order)))}${row('Согласованная стоимость',money(order.cost))}${row('Предварительная готовность',esc(date(order.eta)))}
      <p>${esc(order.comment || 'Комментарий ещё не добавлен.')}</p></article>
</div>
      <div class="stack">${offer ? `<article class="panel stack approval-card"><h3>Дополнительные работы</h3>${row(esc(offer.title),money(offer.cost))}${offer.state === 'pending' && order.status === 'approval' ? `<div class="actions">${button('Согласовать','decision','data-value="accepted"','primary')}${button('Отклонить','decision','data-value="declined"')}</div>` : `<p class="tag">${({accepted:'Согласовано',declined:'Отклонено',pending:'Закрыто без решения'})[offer.state]}</p>`}</article>` : ''}<article class="panel stack"><h3>История ремонта</h3><ol class="timeline">${order.history.map(entry=>`<li><strong>${esc(entry.note || statuses[entry.status])}</strong><br><span class="muted">${esc(date(entry.at))}</span></li>`).join('')}</ol></article>${lookupForm}</div></div>`,live ? '' : 'Клиентский кабинет · демо');
  }

  function admin() {
    if (live && !auth) return section('Панель автосервиса',`<form class="panel stack" data-form="login">${field('Пароль администратора','password','','type="password" required autocomplete="current-password"')}<div>${submit('Войти')}</div></form>`);
    const all = local.orders;
    const groups = {
      all: ['Все заказы',Object.keys(statuses)],
      intake: ['Приёмка',['new','confirmed','received']],
      workshop: ['В работе',['diagnosis','approval','repair']],
      release: ['Выдача',['ready','done','cancelled']],
    };
    const orders = all.filter(order => groups[dashboardGroup][1].includes(order.status) && (!filterStatus || filterStatus === order.status) &&
      [order.id,car(order),serviceName(order),order.master].join(' ').toLowerCase().includes(filter.toLowerCase()));
    const order = known(selected);
    const ticket = item => `<button class="ticket" type="button" data-action="ticket" data-value="${esc(item.id)}"><strong>${esc(car(item))}</strong><span class="muted">${esc(item.id + ' · ' + serviceName(item))}</span>${dashboardMode === 'board' && item.master ? `<small>${esc(item.master)}</small>` : ''}</button>`;
    const table = orders.length ? `<div class="order-table" tabindex="0" role="region" aria-label="Таблица заказов"><table><thead><tr>
      <th scope="col">Автомобиль и заявка</th><th scope="col">Статус</th><th scope="col">Желаемое время</th><th scope="col">Мастер</th><th scope="col">Стоимость</th>
      </tr></thead><tbody>${orders.map(item=>`<tr><th scope="row">${ticket(item)}</th><td><span class="tag">${esc(statuses[item.status])}</span></td><td>${esc(date(item.desired))}</td><td>${esc(item.master || '—')}</td><td>${money(item.cost)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="panel">Заявки по фильтру отсутствуют.</p>';

    return section('Панель автосервиса',`<div class="stack">
      <div class="stats">${[['Всего',all.length],['Новые',all.filter(o=>o.status==='new').length],['В работе',all.filter(o=>['received','diagnosis','approval','repair'].includes(o.status)).length],['К выдаче',all.filter(o=>o.status==='ready').length]].map(([label,n])=>`<div class="card"><strong>${n}</strong><p class="muted">${label}</p></div>`).join('')}</div>
      <div class="board-tabs" role="group" aria-label="Этапы работы сервиса">${Object.entries(groups).map(([id,[label,columns]]) => button(`${label} <span>${all.filter(order=>columns.includes(order.status)).length}</span>`,'group',`data-value="${id}" aria-pressed="${id===dashboardGroup}"`)).join('')}</div>
      <form class="panel stack" data-form="filter"><div class="pair">${field('Поиск по заказам','query',filter,'type="search"')}<label class="field">Статус<select aria-label="Статус" name="status">${option('','Все статусы',filterStatus)}${Object.entries(statuses).map(([id,label])=>option(id,label,filterStatus)).join('')}</select></label></div>
      <div class="actions">${submit('Применить')}${button(dashboardMode === 'board' ? 'Список заказов' : 'Kanban-доска','mode')}${button('Экспорт CSV','csv')}${live ? button('Выйти','logout') : ''}</div></form>
      ${dashboardMode === 'board' ? `<div class="board" tabindex="0" aria-label="Kanban-доска">${Object.entries(statuses).filter(([id])=>groups[dashboardGroup][1].includes(id)).map(([id,label])=>`<section class="column" data-stage="${id}"><h3>${esc(label)} · ${orders.filter(item=>item.status===id).length}</h3>${orders.filter(item=>item.status===id).map(ticket).join('')}</section>`).join('')}</div>` : table}
      ${order ? editor(order) : ''}</div>`,live ? 'NEXORA Auto Dashboard' : 'NEXORA Auto Dashboard · синтетические данные');
  }

  function editor(order) {
    const allowed = transitions[order.status].filter(item=>!(order.status==='approval' && item==='repair' && order.offer?.state!=='accepted') && item !== 'approval' && !(order.status === 'approval' && order.offer?.state === 'pending' && item !== 'cancelled'));
    const canOffer = ['diagnosis','repair','approval'].includes(order.status) && order.offer?.state !== 'pending';
    return `<article class="panel stack" id="editor" tabindex="-1"><div class="head"><div><p class="eyebrow">${esc(order.id)}</p><h2>${esc(car(order))}</h2></div>${button('Закрыть карточку','close')}</div>
      <p class="tag">${esc(statuses[order.status])}</p>${row('Услуга',esc(serviceName(order)))}${row('Желаемое время',esc(date(order.desired)))}${order.problem ? row('Описание проблемы',esc(order.problem)) : ''}
      <form class="stack" data-form="edit"><div class="pair">${field('Ответственный мастер','master',order.master,'maxlength="80"')}${field('Согласовано, ₽','cost',order.cost,'type="number" min="0" max="10000000" step="1"')}</div>
      ${field('Предварительный срок готовности','eta',order.eta,'type="datetime-local"')}${textarea('Комментарий мастера для клиента','comment',order.comment,600)}${textarea('Внутренний комментарий администратора','internal',order.internal,600)}
      <label class="field">Следующий статус<select aria-label="Следующий статус" name="status">${option(order.status,statuses[order.status],order.status)}${allowed.map(id=>option(id,statuses[id],order.status)).join('')}</select></label><div>${submit('Сохранить заказ')}</div></form>
      ${order.offer ? row('Дополнительные работы',esc(order.offer.title) + ' · ' + money(order.offer.cost) + ' · ' + ({pending:'ожидается решение',accepted:'согласовано',declined:'отклонено'})[order.offer.state]) : ''}
      ${canOffer ? `<form class="stack" data-form="offer"><h3>Предложение клиенту</h3><div class="pair">${field('Описание работ','title','','maxlength="160" required')}${field('Доплата, ₽','cost','','type="number" min="1" max="10000000" step="1" required')}</div><div>${submit('Запросить согласование')}</div></form>` : ''}
      <details><summary>История изменений</summary><ol class="timeline">${order.history.map(entry=>`<li>${esc(entry.note || statuses[entry.status])} · ${esc(date(entry.at))}</li>`).join('')}</ol></details>
      ${live ? button('Удалить данные заказа','purge') : `<a class="text-link" href="#track/${esc(order.id)}">Открыть клиентский статус ${arrow}</a>`}</article>`;
  }

  const botActions = {'bot-catalog':'Каталог','bot-car':'Автомобиль','bot-book':'Запись','bot-calc':'Расчёт','bot-orders':'Мои заявки','bot-track':'Статус ремонта','bot-cancel':'Отмена заявки','bot-manager':'Связь с менеджером'};

  function bot() {
    if (live) return section('Telegram',`<div class="panel stack"><p>Бот использует общую базу заявок с сайтом.</p>${company.botUrl ? `<a class="text-link" href="${esc(company.botUrl)}" rel="noopener noreferrer" target="_blank">Открыть бота ${arrow}</a>` : '<p class="muted">Адрес бота не настроен.</p>'}</div>`);
    return section('Симулятор Telegram',`<div class="telegram-layout"><div class="phone">
      <div class="phone-head"><img src="assets/mark.svg" width="40" height="40" alt=""><div><h3>NEXORA Auto Bot</h3><p>Симуляция в браузере</p></div></div>
      <div class="chat" role="log">${botMessages.slice(-6).map(item=>`<p class="bubble ${item.mine?'mine':''}">${esc(item.message)}</p>`).join('')}</div>
      <div class="phone-actions">${botFollowup()}<div class="bot-keyboard">${Object.entries(botActions).map(([action,label])=>button(label,action,`aria-pressed="${action===botLast}"`)).join('')}</div></div></div>
      <aside class="panel stack telegram-context"><h3>Заявки в симуляторе</h3>
      <p class="muted">Данные синхронизируются с демонстрационной панелью. Сообщения в Telegram не отправляются.</p>
      ${local.orders.slice(0,4).map(order=>`<a class="bot-order" href="#track/${esc(order.id)}"><span><strong>${esc(car(order))}</strong><small>${esc(order.id)}</small></span><span class="tag">${esc(statuses[order.status])}</span></a>`).join('')}
      ${link('Открыть панель мастера ↗','dashboard','ghost')}</aside></div>`);

  }

  let botLast = '';
  function botFollowup() {
    if (botLast === 'bot-car') return `<form class="stack" data-form="bot-car"><label class="field">Марка<select aria-label="Марка" name="brand" required>${option('','Выберите марку','')}${brands.map(b=>option(b,b,draft.brand)).join('')}</select></label><div class="pair">${field('Модель','model',draft.model,'required maxlength="60"')}${field('Год','year',draft.year,`required type="number" min="1950" max="${maxYear}"`)}</div><div>${submit('Сохранить автомобиль')}</div></form>`;
    if (botLast === 'bot-book') return link('Открыть пошаговую запись','book');
    if (botLast === 'bot-calc') return link('Открыть калькулятор','calc');
    if (botLast === 'bot-track') return link('Показать статус','track');
    if (botLast === 'bot-cancel') {
      const orders = local.orders.filter(item=>item.status==='new');
      return orders.map(o=>button('Отменить '+esc(o.id),'cancel-order',`data-value="${esc(o.id)}"`)).join('');
    }
    return '';
  }

  function route() { return location.hash.slice(1).split('/'); }
  function render() {
    const [page, param] = route();
    const nextRoute = location.hash;
    if (priorRoute !== nextRoute) {
      if (page === 'track' && param && !live) lookup = param;
      if (page === 'book' && param && services.some(item=>item[0]===param)) draft.service = param;
      priorRoute = nextRoute;
    }
    const pages = {home,services:()=>catalog(true),book:booking,track:tracking,dashboard:admin,bot,
      contacts:()=>section('Контакты',contacts()),
      calc:()=>section('Калькулятор стоимости',`<div class="split"><form class="panel stack" data-form="calc"><label class="field">Услуга<select aria-label="Услуга" name="service">${serviceOptions(calcService)}</select></label><div>${submit('Рассчитать')}</div></form>
        <div class="panel stack" aria-live="polite">${estimate(calcService)}${link('Записаться с этой услугой','book/'+calcService,'ghost')}</div></div>`)};
    view.innerHTML = (Object.hasOwn(pages,page) ? pages[page] : home)();
    const chat = view.querySelector('.chat');
    if (chat) chat.scrollTop = chat.scrollHeight;
    document.querySelectorAll('nav a').forEach(anchor => {
      if (anchor.hash === '#' + page) anchor.setAttribute('aria-current','page');
      else anchor.removeAttribute('aria-current');
    });
    if (focusHeading) {
      view.querySelector('h1,h2')?.focus({preventScroll:true});
      focusHeading = false;
    }
  }

  function saveTransition(order,status,note) {
    if (status !== order.status && !transitions[order.status].includes(status)) throw Error('Этот переход недоступен.');
    if (status !== order.status || note) order.history.push({status,at:currentTime(),note});
    order.status = status;
  }

  async function loadAdmin() {
    if (live && auth) local.orders = await api('admin/orders','GET',null,true);
  }

  function demoFormData(form) {
    return Object.fromEntries(Array.from(new FormData(form), ([name, value]) => [name, demoValue(name, value)]));
  }

  async function submitForm(form) {
    const data = demoFormData(form);
    switch (form.dataset.form) {
      case 'book': {
        if (data.desired && data.desired < minDate) throw Error('Выберите желаемое время в будущем.');
        if (data.model !== undefined && !data.model.trim()) throw Error('Укажите модель автомобиля.');
        Object.assign(draft,data);
        if (step < 6) { step++; focusHeading = true; break; }
        let order;
        if (live) {
          requestKey ||= crypto.randomUUID();
          try { order = await api('orders','POST',{...draft,idempotency_key:requestKey}); }
          catch (error) { if ([409,422].includes(error.status)) requestKey = ''; throw error; }
          clientOrder = order;
          trackingKey = order.secret;
          showCredentials = true;
        } else {
          order = {...draft,id:'AUTO-'+crypto.randomUUID().slice(0,8).toUpperCase(),status:'new',cost:null,master:'',comment:'',eta:'',offer:null,history:[{status:'new',at:currentTime()}]};
          local.orders.unshift(order);
          store();
        }
        lookup = order.id;
        draft = fresh();
        requestKey = '';
        step = 0;
        location.hash = live ? 'track' : 'track/'+order.id;
        toast(live ? 'Заявка создана.' : 'Демонстрационная заявка создана.');
        break;
      }
      case 'calc': if (data.service) calcService = data.service; else throw Error('Выберите услугу.'); break;
      case 'track':
        lookup = data.id.trim();
        if (live) {
          clientOrder = null;
          showCredentials = false;
          trackingKey = data.secret;
          render();
          clientOrder = await api('tracking','POST',{id:lookup,secret:trackingKey});
        } else if (known(lookup)) location.hash = 'track/'+lookup;
        break;
      case 'login': auth = (await api('admin/login','POST',data)).token; await loadAdmin(); break;
      case 'filter': filter = data.query.trim(); filterStatus = data.status; break;
      case 'edit': {
        const order = known(selected);
        const update = {...data,cost:data.cost === '' ? null : Number(data.cost)};
        if (live) {
          try { await api('admin/orders/'+order.id,'PATCH',{...update,revision:order.revision},true); }
          finally { await loadAdmin(); render(); }
        }
        else { saveTransition(order,data.status); Object.assign(order,update); store(); }
        toast('Заказ обновлён.');
        break;
      }
      case 'offer': {
        const order = known(selected);
        const update = {title:data.title.trim(),cost:Number(data.cost)};
        if (!update.title) throw Error('Укажите описание работ.');
        if (live) { await api('admin/orders/'+order.id+'/offer','POST',update,true); await loadAdmin(); }
        else { saveTransition(order,'approval'); order.offer={...update,state:'pending'}; store(); }
        toast('Предложение доступно в клиентском кабинете.');
        break;
      }
      case 'bot-car':
        if (!data.model.trim()) throw Error('Укажите модель автомобиля.');
        Object.assign(draft,data);
        botMessages.push({message:'Автомобиль сохранён: '+car(draft)});
        botLast = 'bot-book';
        break;
    }
  }

  function csv() {
    const cell = value => {
      const string = String(value ?? '');
      return '"' + (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(string) ? "'" : '') + string.replaceAll('"','""') + '"';
    };
    const rows = [['Код','Автомобиль','Услуга','Статус','Желаемое время','Мастер','Согласовано, ₽'],
      ...local.orders.map(order=>[order.id,car(order),serviceName(order),statuses[order.status],order.desired,order.master,order.cost])];
    const url = URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const anchor = Object.assign(document.createElement('a'),{href:url,download:'nexora-auto.csv'});
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function botReply(action) {
    const replies = {
      'bot-catalog': services.map(item=>item[1]).join('\n'),
      'bot-car':'Добавьте автомобиль в форме ниже.',
      'bot-book':'Перейдите к записи. Заявка появится в панели.',
      'bot-calc':'Выберите услугу в калькуляторе.',
      'bot-orders':local.orders.map(order=>order.id+' · '+statuses[order.status]).join('\n') || 'Заявок пока нет.',
      'bot-track':'Откройте клиентский кабинет и введите код заказа.',
      'bot-cancel':local.orders.some(o=>o.status==='new') ? 'Выберите новую заявку для отмены.' : 'Новых заявок для отмены нет.',
      'bot-manager':'В демо сообщение менеджеру не отправляется.'
    };
    botLast = action;
    botMessages.push({mine:true,message:botActions[action]},{message:replies[action]});
  }

  async function act(action, value) {
    if (Object.hasOwn(botActions,action)) { botReply(action); return; }
    switch (action) {
      case 'hide-secret': showCredentials = false; break;
      case 'back': Object.assign(draft,demoFormData(view.querySelector('form'))); step--; break;
      case 'ticket': selected = value; break;
      case 'close': selected = ''; break;
      case 'group': dashboardGroup = value; filterStatus = ''; break;
      case 'mode': dashboardMode = dashboardMode === 'board' ? 'list' : 'board'; break;
      case 'csv': csv(); break;
      case 'logout': await api('admin/logout','POST',{},true); auth=''; local={orders:[]}; selected=''; break;
      case 'purge':
        if (confirm('Удалить заказ и его историю без возможности восстановления?')) {
          await api('admin/orders/'+selected,'DELETE',null,true); selected=''; await loadAdmin();
        }
        break;
      case 'decision': {
        const order = live ? clientOrder : known(lookup || 'AUTO-1042');
        if (live) clientOrder = await api('tracking/decision','POST',{id:order.id,secret:trackingKey,decision:value,offer_id:order.offer.id});
        else if (order.status === 'approval' && order.offer?.state === 'pending') {
          order.offer.state = value;
          if (value === 'accepted') order.cost = (order.cost ?? 0) + order.offer.cost;
          saveTransition(order,order.status,value === 'accepted' ? 'Дополнительные работы согласованы' : 'Дополнительные работы отклонены');
          store();
        }
        toast('Решение сохранено.');
        break;
      }
      case 'cancel-order': {
        const order = known(value);
        if (order?.status === 'new') {
          saveTransition(order,'cancelled'); store();
          botMessages.push({message:'Заявка '+value+' отменена.'});
        }
        break;
      }
      case 'reset':
        if (confirm('Удалить созданные демонстрационные заявки и восстановить примеры?')) {
          local=seed(); store(); draft=fresh(); step=0; lookup=''; selected=''; filter=''; filterStatus=''; calcService=services[0][0]; dashboardMode='board'; dashboardGroup='all'; botLast=''; botMessages=[{message:'Демонстрационные данные восстановлены.'}]; location.hash='home'; toast('Демо сброшено.');
        }
        break;
    }
  }

  async function run(task, control) {
    if (saving) return;
    saving = true;
    const version = callbackVersion;
    if (control) control.disabled = true;
    try {
      await task();
      if (version === callbackVersion) render();
    } catch (error) {
      toast(error.message || 'Не удалось выполнить действие.');
    } finally {
      if (control) control.disabled = false;
      saving = false;
    }
  }

  view.addEventListener('submit',event=>{
    event.preventDefault();
    run(()=>submitForm(event.target),event.submitter);
  });
  document.addEventListener('click',event=>{
    const target=event.target.closest('button[data-action]');
    if (!target) return;
    run(async()=>{ await act(target.dataset.action,target.dataset.value); },target).then(()=>{
      if (target.dataset.action==='ticket') document.querySelector('#editor')?.focus();
    });
  });
  addEventListener('hashchange',()=>{
    callbackVersion++;
    focusHeading=true;
    render();
    scrollTo(0,0);
    if (route()[0]==='dashboard' && live && auth) run(loadAdmin);
  });
  addEventListener('storage',event=>{
    if (!live && event.key===key) { local=read(); if (['track','dashboard','bot'].includes(route()[0])) render(); }
  });
  render();
}
