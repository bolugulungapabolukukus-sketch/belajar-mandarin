import './style.css';
import { h, mount, app, setSession, toast } from './ui/ui.js';
import { init, S } from './core/state.js';
import { homeView, mapView, practiceView, settingsView } from './ui/views.js';
import { progressView } from './ui/progress.js';
import { speakingView } from './ui/speaking.js';
import { writingView } from './ui/writing.js';

const TABS = [
  ['#/', '🏠', 'Beranda', homeView],
  ['#/map', '🗺', 'Peta', mapView],
  ['#/practice', '🎯', 'Latihan', practiceView],
  ['#/progress', '📈', 'Progres', progressView],
  ['#/settings', '⚙', 'Pengaturan', settingsView],
];

function renderTabs(current) {
  document.getElementById('tabs').replaceChildren(
    ...TABS.map(([hash, ic, label]) => h('a', { href: hash, class: hash === current ? 'on' : '' }, h('span', { class: 'ic' }, ic), label)),
  );
}

function route() {
  setSession(false);
  const hash = location.hash || '#/';
  const extra = { '#/speak': speakingView, '#/write': writingView };
  if (extra[hash]) {
    setSession(true);
    renderTabs('');
    Promise.resolve(extra[hash]()).catch((e) => mount(h('div', { class: 'card' }, `Gagal membuka layar: ${e.message}`), h('button', { class: 'big', onclick: () => (location.hash = '#/practice') }, 'Kembali')));
    return;
  }
  const tab = TABS.find(([hh]) => hh === hash) || TABS[0];
  renderTabs(tab[0]);
  mount(tab[3]());
}

async function boot() {
  try {
    await init();
  } catch (e) {
    app().textContent = `Gagal memuat penyimpanan: ${e.message}. Pastikan browser mengizinkan penyimpanan situs.`;
    return;
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('app:refresh', route);
  route();
}
function registerSW() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Versi baru terpasang. Tutup dan buka ulang aplikasi untuk memakainya.');
    else toast('Siap dipakai offline ✓');
  });
}

window.__mandarin = { S }; // untuk pengujian end-to-end
boot().then(registerSW);
