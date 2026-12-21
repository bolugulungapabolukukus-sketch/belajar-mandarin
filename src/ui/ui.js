// Helper DOM kecil (tanpa framework).

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const app = () => document.getElementById('app');

export function mount(...nodes) {
  const host = app();
  host.replaceChildren(...nodes.flat().filter(Boolean));
  window.scrollTo(0, 0);
  return host;
}

let toastTimer;
export function toast(msg) {
  document.querySelectorAll('.toast').forEach((n) => n.remove());
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

/** Dialog bawah layar. Mengembalikan promise berisi nilai tombol yang ditekan. */
export function sheet(title, body, buttons) {
  return new Promise((resolve) => {
    const close = (v) => {
      el.remove();
      resolve(v);
    };
    const el = h(
      'div',
      { class: 'sheet', onclick: (e) => e.target === el && close(null) },
      h('div', null, h('h2', { style: 'margin-top:0' }, title), body, h('div', { class: 'row wrap', style: 'margin-top:12px' }, buttons.map((b) => h('button', { class: `grow ${b.cls || ''}`, onclick: () => close(b.value) }, b.label)))),
    );
    document.body.append(el);
  });
}

export const confirmSheet = (title, text, okLabel = 'Ya') =>
  sheet(title, h('p', null, text), [
    { label: 'Batal', value: false },
    { label: okLabel, value: true, cls: 'primary' },
  ]).then(Boolean);

export const fmtMin = (sec) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} j ${m % 60} m` : `${m} m`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function fmtDay(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** Pindah layar; jika hash sama, paksa render ulang. */
export function go(hash = '#/') {
  setSession(false);
  const cur = location.hash || '#/';
  if (cur === hash) window.dispatchEvent(new Event('app:refresh'));
  else location.hash = hash;
}

/** Sembunyikan tab bawah saat sesi/kuis berlangsung (fokus). */
export function setSession(on) {
  const t = document.getElementById('tabs');
  if (t) t.style.display = on ? 'none' : '';
}
