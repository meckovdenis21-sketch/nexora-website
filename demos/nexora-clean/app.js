"use strict";

const c = window.COMPANY;
const server = document.documentElement.dataset.mode === "server";
const $ = (selector, root = document) => root.querySelector(selector);
const money = value => new Intl.NumberFormat("ru-RU").format(value) + " ₽";
const dateNow = () => new Intl.DateTimeFormat("sv-SE", {timeZone:c.bot.timezone}).format();
const dateAfter = days => {
  const date = new Date(dateNow() + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const localKey = "nexora-clean-v1";
const serviceFor = id => c.services.find(service => service.id === id);
let csrf = "";
let authenticated = false;
let orders = [];
let mode = "board";
let filter = "";
let query = "";
let memory;

function fields(form, data = {}) {
  form.append($("#calc-fields").content.cloneNode(true));
  $("select", form).innerHTML = c.services.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
  const date = $("[name=date]", form);
  date.min = dateNow();
  date.max = dateAfter(365);
  date.value = dateAfter(1);
  for (const key of ["service", "area", "rooms", "baths", "date"]) {
    if (data[key] != null) $("[name=" + key + "]", form).value = data[key];
  }
  $(".extras", form).innerHTML = c.extras.map(e => `<label><input name="extras" type="checkbox" value="${esc(e.id)}" ${data.extras?.includes(e.id) ? "checked" : ""}>${esc(e.name)} · ${money(e.price)}</label>`).join("");
}

function formData(form) {
  const values = new FormData(form);
  return {
    service:values.get("service"), area:Number(values.get("area")), rooms:Number(values.get("rooms")),
    baths:Number(values.get("baths")), date:values.get("date"), extras:values.getAll("extras")
  };
}

// Standalone Pages pricing mirrors the server contract. Live quotes use /api/quote.
function calculate(data) {
  const service = serviceFor(data.service);
  const items = [[`${data.area} м² × ${money(service.rate)}`, data.area * service.rate]];
  if (items[0][1] < service.minimum) items.push(["Доплата до минимального тарифа", service.minimum - items[0][1]]);
  if (data.rooms > 1) items.push(["Дополнительные комнаты", (data.rooms - 1) * c.roomPrice]);
  if (data.baths > 1) items.push(["Дополнительные санузлы", (data.baths - 1) * c.bathPrice]);
  for (const extra of c.extras.filter(e => data.extras.includes(e.id))) items.push([extra.name, extra.price]);
  return {items, total:items.reduce((sum, item) => sum + item[1], 0)};
}
async function api(path, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch("api/" + path, {
    method, headers:{"Content-Type":"application/json", "X-CSRF-Token":csrf},
    body:body === undefined ? undefined : JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Проверьте параметры заявки.");
  return result;
}
const estimate = data => server ? api("quote", data) : Promise.resolve(calculate(data));

function seed() {
  return ["new", "processing", "confirmed", "done", "cancelled"].map((status, index) => {
    const data = {service:c.services[index % c.services.length].id, area:45 + 12 * index, rooms:2, baths:1, date:dateAfter(index + 1), extras:[]};
    return {...data, id:`DEMO-${101 + index}`, source:index % 2 ? "telegram" : "web",
      status, total:calculate(data).total, history:[{status, at:new Date().toISOString()}]};
  });
}
function readLocal() {
  try {
    const stored = JSON.parse(localStorage.getItem(localKey) || "null");
    if (Array.isArray(stored)) return stored;
  } catch { /* Use the in-memory copy if storage is unavailable. */ }
  return memory ?? seed();
}
function saveLocal(value) {
  memory = value;
  try { localStorage.setItem(localKey, JSON.stringify(value)); }
  catch { $("#dashboard-note").textContent = "Хранилище браузера недоступно. Изменения сохраняются до перезагрузки."; }
}
let demoSequence = 0;
async function createOrder(data, source, requestId, contact) {
  if (server) return api("orders", {...data, request_id:requestId, contact});
  const all = readLocal();
  const existing = all.find(order => order.request_id === requestId);
  if (existing) return existing;
  const order = {...data, id:`DEMO-${Date.now().toString(36).toUpperCase()}-${++demoSequence}`, request_id:requestId,
    source, status:"new", total:calculate(data).total, history:[{status:"new", at:new Date().toISOString()}]};
  saveLocal([order, ...all]);
  renderDashboard();
  return order;
}
function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}

for (const [name,value] of Object.entries(c.colors)) document.documentElement.style.setProperty("--" + name, value);
document.title = c.name + " — концепция NEXORA Clean";
document.querySelectorAll("[data-company]").forEach(node => { node.textContent = c.name; });
document.querySelectorAll("[data-city]").forEach(node => { node.textContent = c.city; });
$("#visual-label").textContent = c.copy.visualLabel;
const [line, ...rest] = c.copy.title.split("\n");
$("#headline").innerHTML = esc(line) + (rest.length ? "\n<em>" + esc(rest.join(" ")) + "</em>" : "");
$("#intro").textContent = c.copy.intro;
$("#facts").innerHTML = c.copy.facts.map(fact => `<li>${esc(fact)}</li>`).join("");
$("#address").textContent = [c.city, c.contacts.address].filter(Boolean).join(", ");
$("#phone").textContent = c.contacts.phone;
if (c.contacts.source) $("#source").href = c.contacts.source;
else $("#source").hidden = true;
if (!c.contacts.phone) $("#phone").hidden = true;
$(".menu").onclick = event => {
  const expanded = $("#nav").classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded", expanded);
};
$("#nav").onclick = event => {
  if (!event.target.closest("a")) return;
  $("#nav").classList.remove("open");
  $(".menu").setAttribute("aria-expanded", "false");
};

const calcForm = $("#calc-form");
fields(calcForm);
calcForm.onsubmit = event => event.preventDefault();
let quoteRevision = 0;
async function updateQuote() {
  const revision = ++quoteRevision;
  if (!calcForm.checkValidity()) {
    $("#total").textContent = "—";
    $("#breakdown").replaceChildren();
    return;
  }
  try {
    const quote = await estimate(formData(calcForm));
    if (revision !== quoteRevision) return;
    $("#total").textContent = money(quote.total);
    $("#breakdown").innerHTML = quote.items.map(([label, amount]) => `<div><dt>${esc(label)}</dt><dd>${money(amount)}</dd></div>`).join("");
  } catch (error) {
    if (revision !== quoteRevision) return;
    $("#total").textContent = "—";
    $("#breakdown").textContent = error.message;
  }
}
calcForm.oninput = updateQuote;
updateQuote();
$("#service-list").innerHTML = c.services.map(s => `<article class="service">
  <svg aria-hidden="true" width="31" height="31" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><use href="services.svg#${esc(s.icon)}"></use></svg>
  <h3>${esc(s.name)}</h3><p>${esc(s.description)}</p><strong>от ${money(s.minimum)}</strong>
  <a class="text-link" href="#calculator" data-service="${esc(s.id)}">Рассчитать <span class="arrow" aria-hidden="true"></span></a>
</article>`).join("");
$("#service-list").onclick = event => {
  const link = event.target.closest("[data-service]");
  if (!link) return;
  calcForm.elements.service.value = link.dataset.service;
  updateQuote();
};

const orderBox = $("#order");
const contactField = '<label>Тестовый контакт<input name="contact" required minlength="3" maxlength="120" placeholder="Например, test@example.invalid"></label>';
const sendButton = '<button class="button" type="submit">Подтвердить заявку</button>';
function focusOrder() {
  orderBox.hidden = false;
  const title = $("h3", orderBox);
  title.tabIndex = -1;
  title.focus();
  orderBox.scrollIntoView({block:"nearest"});
}
$("#start-order").onclick = async event => {
  if (!calcForm.reportValidity()) return;
  const button = event.currentTarget;
  button.disabled = true;
  const data = formData(calcForm);
  const token = requestId();
  try {
    const quote = await estimate(data);
    orderBox.innerHTML = `<h3>Шаг 1 из 2. Проверьте параметры</h3>
      <p>${esc(serviceFor(data.service).name)} · ${data.area} м² · комнат: ${data.rooms} · санузлов: ${data.baths} · ${esc(data.date)}</p>
      <p>${esc(c.extras.filter(e => data.extras.includes(e.id)).map(e => e.name).join(", ") || "Без дополнительных услуг")} · ${money(quote.total)}</p>
      <div class="actions"><button class="button" id="order-next" type="button">Продолжить</button><button class="button outline" id="order-back" type="button">Изменить параметры</button></div>`;
    focusOrder();
    $("#order-back").onclick = () => { orderBox.hidden = true; calcForm.elements.service.focus(); };
    $("#order-next").onclick = () => {
      orderBox.innerHTML = `<h3>Шаг 2 из 2. Подтвердите заявку</h3>
        <p>${server ? "Используйте синтетический контакт для локального теста." : "Будет создана тестовая заявка. Контактные данные не нужны."}</p>
        <form><div class="actions">${server ? contactField : ""}${sendButton}<button class="button outline" type="button" id="order-review">Назад</button></div><p class="error" role="alert"></p></form>`;
      focusOrder();
      $("#order-review").onclick = () => button.click();
      $("form", orderBox).onsubmit = async submission => {
        submission.preventDefault();
        const form = submission.currentTarget;
        const submit = $("button[type=submit]", form);
        submit.disabled = true;
        try {
          const order = await createOrder(data, "web", token, form.elements.contact?.value);
          orderBox.innerHTML = `<h3>Заявка ${esc(order.id)} создана</h3><p>Статус «Новая». Дата ожидает ручного подтверждения.</p><div class="actions"><a class="button outline" href="#dashboard">Открыть панель заявок</a></div>`;
          focusOrder();
          if (authenticated) await refreshOrders();
        } catch (error) {
          $(".error", form).textContent = error.message;
          submit.disabled = false;
        }
      };
    };
  } catch (error) {
    orderBox.innerHTML = `<h3>Расчёт недоступен</h3><p role="alert">${esc(error.message)}</p>`;
    focusOrder();
  } finally { button.disabled = false; }
};

const log = $("#chat-log");
const controls = $("#chat-controls");
function bubble(text, visitor = false) {
  const message = document.createElement("p");
  message.className = "bubble" + (visitor ? " visitor" : "");
  message.textContent = text;
  log.append(message);
  log.scrollTop = log.scrollHeight;
}
function chatButtons(actions) {
  controls.replaceChildren();
  for (const [label, action] of actions) {
    const button = document.createElement("button");
    button.className = "button outline small";
    button.textContent = label;
    button.onclick = () => { bubble(label, true); action(); };
    controls.append(button);
  }
}
function chatHome() {
  chatButtons([["Каталог", () => {
    bubble(c.services.map(s => s.name + " · от " + money(s.minimum)).join("\n"));
    chatButtons([["Рассчитать", chatQuote], ["В меню", chatHome]]);
  }], ["Рассчитать", chatQuote], ["Мои заявки", chatOrders]]);
}
function chatQuote() {
  bubble("Укажите параметры уборки и желаемую дату.");
  controls.innerHTML = '<form><div class="fields wizard"></div><button class="button small">Показать расчёт</button></form>';
  const form = $("form", controls);
  fields($(".fields", form), formData(calcForm));
  form.onsubmit = event => {
    event.preventDefault();
    const data = formData(form);
    const quote = calculate(data);
    const token = requestId();
    bubble(`${serviceFor(data.service).name} · ${data.area} м² · ${data.date}\n${quote.items.map(([label, value]) => label + " — " + money(value)).join("\n")}\nПредварительно: ${money(quote.total)}. Дата ожидает согласования.`);
    chatButtons([["Подтвердить заявку", async () => {
      controls.replaceChildren();
      const order = await createOrder(data, "telegram", token);
      bubble(`Заявка ${order.id} создана. Статус: ${c.statuses[order.status]}.`);
      chatHome();
    }], ["Изменить параметры", chatQuote], ["В меню", chatHome]]);
  };
}
function chatOrders() {
  const list = readLocal().filter(o => o.source === "telegram" && o.request_id);
  bubble(list.length ? list.map(o => `${o.id} · ${c.statuses[o.status]}`).join("\n") : "У вас пока нет заявок из чата.");
  chatButtons([...list.filter(o => c.transitions[o.status].includes("cancelled")).map(o => [`Отменить ${o.id}`, () => {
    bubble("Подтвердите отмену заявки.");
    chatButtons([["Да, отменить", () => { changeLocal(o.id, "cancelled"); chatOrders(); }], ["Назад", chatOrders]]);
  }]), ["В меню", chatHome]]);
}
$("#bot-reset").onclick = () => { log.replaceChildren(); bubble(c.bot.welcome); chatHome(); };
$("#bot-reset").click();

function changeLocal(id, status) {
  saveLocal(readLocal().map(o => o.id === id && c.transitions[o.status].includes(status) ?
    {...o, status, history:[...o.history, {status, at:new Date().toISOString()}]} : o));
  renderDashboard();
}
const dash = $("#dashboard-app");
const ticket = o => `<button class="ticket" type="button" data-ticket="${esc(o.id)}"><strong>${esc(serviceFor(o.service)?.name || o.service)}</strong><span>${esc(o.id)} · ${o.source === "web" ? "Сайт" : "Telegram"}</span><span>${money(o.total)} · ${esc(c.statuses[o.status])}</span></button>`;
function matching() {
  const term = query.toLowerCase().trim();
  return orders.filter(o => (!filter || o.status === filter) &&
    [o.id, c.statuses[o.status], serviceFor(o.service)?.name, o.date, o.contact].join(" ").toLowerCase().includes(term));
}
async function refreshOrders() {
  if (server && authenticated) orders = await api("admin/orders");
  renderDashboard();
}
function renderDashboard() {
  if (server && !authenticated) return;
  if (!server) orders = readLocal();
  const active = document.activeElement;
  const restoreSearch = active?.id === "search";
  const cursor = restoreSearch ? active.selectionStart : null;
  const list = matching();
  const statusOptions = Object.entries(c.statuses);
  dash.innerHTML = `<div class="stats">${statusOptions.map(([id,label]) => `<div class="stat">${esc(label)}<strong>${orders.filter(o => o.status === id).length}</strong></div>`).join("")}</div>
    <div class="toolbar"><label>Поиск<input id="search" type="search" maxlength="120" value="${esc(query)}" placeholder="Номер, услуга, дата"></label>
    <label>Статус<select id="status-filter"><option value="">Все статусы</option>${statusOptions.map(([id,label]) => `<option value="${esc(id)}" ${filter === id ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
    <button class="button outline small" type="button" id="view-mode">${mode === "board" ? "Список" : "Kanban"}</button>
    <button class="button outline small" type="button" id="csv">Экспорт CSV</button>
    ${server ? '<button class="button outline small" type="button" id="dash-refresh">Обновить</button>' : ""}
    <button class="button outline small" type="button" id="dash-action">${server ? "Выйти" : "Сбросить демо"}</button></div>
    <p id="dash-error" class="error" role="alert"></p>
    ${list.length === 0 ? '<p>Заявки по этому запросу не найдены.</p>' : ""}
    ${mode === "board" ? `<div class="board">${statusOptions.filter(([id]) => !filter || filter === id).map(([id,label]) => `<section class="lane"><h3>${esc(label)}</h3>${list.filter(o => o.status === id).map(ticket).join("")}</section>`).join("")}</div>` : `<div class="ticket-list">${list.map(ticket).join("")}</div>`}`;
  $("#search").oninput = event => { query = event.target.value; renderDashboard(); };
  $("#status-filter").onchange = event => { filter = event.target.value; renderDashboard(); $("#status-filter").focus(); };
  $("#view-mode").onclick = () => { mode = mode === "board" ? "list" : "board"; renderDashboard(); $("#view-mode").focus(); };
  $("#csv").onclick = async () => {
    try {
      if (server) {
        const response = await fetch("api/admin/export", {
          method:"POST", headers:{"Content-Type":"application/json", "X-CSRF-Token":csrf},
          body:JSON.stringify({status:filter, query})
        });
        if (!response.ok) throw new Error("Экспорт недоступен.");
        download(await response.blob());
      } else {
        const rows = [["Номер","Услуга","Источник","Дата","Статус","Предварительная стоимость"],
          ...list.map(o => [o.id, serviceFor(o.service)?.name, o.source, o.date, c.statuses[o.status], o.total])];
        download(new Blob(["\ufeff" + rows.map(row => row.map(csvCell).join(";")).join("\r\n")], {type:"text/csv;charset=utf-8"}));
      }
    } catch (error) { $("#dash-error").textContent = error.message; }
  };
  if (server) $("#dash-refresh").onclick = async () => {
    try { await refreshOrders(); $("#dash-refresh").focus(); }
    catch (error) { $("#dash-error").textContent = error.message; }
  };
  $("#dash-action").onclick = async () => {
    try {
      if (server) {
        await api("admin/logout", {});
        authenticated = false;
        csrf = "";
        orders = [];
        loginForm();
      } else if (confirm("Сбросить демонстрационные заявки и изменения?")) {
        saveLocal(seed());
        filter = query = "";
        $("#bot-reset").click();
        orderBox.hidden = true;
        renderDashboard();
      }
    } catch (error) { $("#dash-error").textContent = error.message; }
  };
  if (restoreSearch) {
    $("#search").focus({preventScroll:true});
    try { $("#search").setSelectionRange(cursor, cursor); } catch { /* Some engines omit search selection. */ }
  }
}
function csvCell(value) {
  const text = String(value ?? "");
  return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
}
function download(blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "nexora-orders.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
dash.onclick = event => {
  const selected = event.target.closest("[data-ticket]");
  if (selected) openTicket(selected.dataset.ticket);
};
function openTicket(id) {
  const o = orders.find(item => item.id === id);
  if (!o) return;
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "ticket-title");
  const transitions = c.transitions[o.status];
  dialog.innerHTML = `<h3 id="ticket-title">Заявка ${esc(id)}</h3>
    <p>${esc(serviceFor(o.service)?.name || o.service)} · ${o.area} м² · комнат: ${o.rooms} · санузлов: ${o.baths}</p>
    <p>${esc(c.extras.filter(e => o.extras.includes(e.id)).map(e => e.name).join(", ") || "Без дополнительных услуг")}</p>
    <p>${esc(o.date)} · ${money(o.total)} · ${esc(c.statuses[o.status])}</p>
    ${o.contact ? `<p>Контакт: ${esc(o.contact)}</p>` : ""}
    <h3>История изменений</h3><ol>${o.history.map(h => `<li>${esc(c.statuses[h.status])} · ${esc(new Date(h.at).toLocaleString("ru-RU"))}</li>`).join("")}</ol>
    <form><div class="toolbar">${transitions.length ? `<label>Новый статус<select name="status">${transitions.map(s => `<option value="${esc(s)}">${esc(c.statuses[s])}</option>`).join("")}</select></label><button class="button small">Сохранить</button>` : ""}
    <button class="button outline small" type="button" data-close>Закрыть</button>
    ${server ? '<button class="button outline small" type="button" data-delete>Удалить данные</button>' : ""}</div></form><p class="error" role="alert"></p>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => {
    dialog.remove();
    (Array.from(dash.querySelectorAll("[data-ticket]")).find(button => button.dataset.ticket === id) || $("#search"))?.focus();
  });
  $("[data-close]", dialog).onclick = () => dialog.close();
  async function mutate(action) {
    const buttons = Array.from(dialog.querySelectorAll("button"));
    buttons.forEach(button => { button.disabled = true; });
    try { await action(); await refreshOrders(); dialog.close(); }
    catch (error) {
      $(".error", dialog).textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    }
  }
  $("form", dialog).onsubmit = event => {
    event.preventDefault();
    const status = event.currentTarget.elements.status?.value;
    if (status) mutate(() => server ? api("admin/orders/" + id, {status}, "PATCH") : changeLocal(id, status));
  };
  if (server) $("[data-delete]", dialog).onclick = () => {
    if (confirm("Удалить заявку и её историю без возможности восстановления?")) mutate(() => api("admin/orders/" + id, undefined, "DELETE"));
  };
  dialog.showModal();
}
function loginForm() {
  dash.innerHTML = '<form class="surface"><label>Пароль администратора<input type="password" name="password" autocomplete="current-password" required maxlength="200"></label><div class="actions"><button class="button">Войти</button></div><p class="error" role="alert"></p></form>';
  $("form", dash).onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $("button", form);
    button.disabled = true;
    try {
      const session = await api("admin/login", {password:form.elements.password.value});
      csrf = session.csrf;
      authenticated = true;
      await refreshOrders();
    } catch (error) {
      authenticated = false;
      $(".error", form).textContent = error.message;
      button.disabled = false;
    }
  };
}
if (server) {
  $(".notice").textContent = "Независимая демонстрационная концепция NEXORA. Не является официальным сайтом компании. Локальный рабочий режим.";
  $("#telegram").hidden = true;
  $("#dashboard-note").textContent = "Заявки сайта и Telegram-бота хранятся в общей базе SQLite.";
  $("#faq-storage").textContent = "В локальном режиме заявка сохраняется в базе SQLite и появляется в панели администратора.";
  loginForm();
  api("admin/session").then(session => {
    if (!session.csrf) return;
    csrf = session.csrf;
    authenticated = true;
    return refreshOrders();
  }).catch(() => { authenticated = false; });
} else {
  renderDashboard();
  window.addEventListener("storage", event => { if (event.key === localKey) renderDashboard(); });
}
