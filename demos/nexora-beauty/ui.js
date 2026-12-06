export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(value => value != null));
  return node;
}
export const button = (text, fn, className = 'outline', attrs = {}) =>
  el('button', { type: 'button', class: className, onclick: fn, ...attrs }, text);
export const field = (label, input) => el('label', {}, label, input);
export function select(items, value, attrs = {}) {
  const node = el('select', attrs, items.map(([id, name]) => el('option', { value: id }, name)));
  node.value = String(value ?? items[0]?.[0] ?? '');
  return node;
}
export const submit = text => el('button', { class: 'primary', type: 'submit' }, text);
export const row = (...children) => el('div', { class: 'actions' }, children);
export const muted = text => el('p', { class: 'muted' }, text);
