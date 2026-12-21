// Latihan bicara: dengarkan contoh (TTS), rekam suara sendiri (MediaRecorder), bandingkan berdampingan.
// Rekaman hanya disimpan di memori selama layar terbuka; tidak diunggah dan tidak disimpan.

import { h, mount, toast, go } from './ui.js';
import { speak } from '../core/tts.js';
import { toMarked } from '../core/pinyin.js';
import { S, completeDay, endActivity, touch } from '../core/state.js';

export const micSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

let stream = null;
async function getStream() {
  if (stream && stream.getTracks().some((t) => t.readyState === 'live')) return stream;
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  return stream;
}
function stopStream() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

function micError(e) {
  if (!window.isSecureContext) return 'Mikrofon hanya bisa dipakai lewat HTTPS atau localhost. Buka aplikasi dari alamat https:// (setelah di-deploy).';
  if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return 'Izin mikrofon ditolak. Aktifkan lewat ikon gembok di address bar Chrome, lalu coba lagi.';
  if (e && e.name === 'NotFoundError') return 'Mikrofon tidak ditemukan di perangkat ini.';
  return `Tidak bisa merekam: ${e?.message || e}`;
}

/** Satu baris latihan: tombol model, rekam/stop, putar rekaman, dan bandingkan. */
function itemRow(item) {
  let url = null;
  let rec = null;
  let audio = null;
  const status = h('span', { class: 'muted' }, '');
  const recBtn = h('button', { class: 'rec-btn', onclick: toggle }, '⏺ Rekam');
  const playBtn = h('button', { disabled: true, onclick: playMine }, '▶ Suaraku');
  const cmpBtn = h('button', { disabled: true, onclick: compare }, '⇄ Bandingkan');

  async function toggle() {
    if (rec && rec.state === 'recording') return rec.stop();
    try {
      const st = await getStream();
      const chunks = [];
      rec = new MediaRecorder(st);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        audio = new Audio(url);
        recBtn.textContent = '⏺ Rekam ulang';
        recBtn.classList.remove('rec');
        playBtn.disabled = cmpBtn.disabled = false;
        status.textContent = 'Tersimpan sementara';
        touch();
      };
      rec.start();
      recBtn.textContent = '⏹ Berhenti';
      recBtn.classList.add('rec');
      status.textContent = 'Merekam…';
      speak(item.hanzi); // pemandu: model diputar dulu agar mudah ditirukan
    } catch (e) {
      toast(micError(e));
    }
  }
  function playMine() {
    if (audio) {
      audio.currentTime = 0;
      audio.play();
    }
  }
  function compare() {
    if (!audio) return;
    speak(item.hanzi);
    // beri jeda sampai TTS selesai (perkiraan) lalu putar rekamanmu
    const wait = Math.max(1200, item.hanzi.length * 450 / (S.settings.rate || 1));
    setTimeout(playMine, wait);
    status.textContent = 'Model → suaramu';
  }

  return h(
    'div',
    { class: 'card' },
    h('div', { class: 'hz', style: 'font-size:1.8rem' }, item.hanzi),
    h('div', null, toMarked(item.pinyin)),
    h('div', { class: 'muted' }, item.arti),
    h('div', { class: 'rec-row' }, h('button', { onclick: () => speak(item.hanzi) }, '🔊 Contoh'), h('button', { onclick: () => speak(item.hanzi, { rate: 0.5 }) }, '🐢'), recBtn, playBtn, cmpBtn),
    status,
  );
}

export async function speakingView() {
  const learned = S.units.filter((u) => S.learned[u.id] && u.kind === 'vocab');
  if (!micSupported()) {
    return mount(h('h1', null, 'Latihan bicara'), h('div', { class: 'card' }, 'Peramban ini tidak mendukung perekaman (MediaRecorder). Gunakan Chrome terbaru di Android.'), h('button', { class: 'big', onclick: () => go('#/practice') }, 'Kembali'));
  }
  if (!learned.length) {
    return mount(h('h1', null, 'Latihan bicara'), h('div', { class: 'card' }, 'Belum ada unit kosakata yang dipelajari. Selesaikan materi kosakata dulu.'), h('button', { class: 'big', onclick: () => go('#/practice') }, 'Kembali'));
  }
  let cur = learned[learned.length - 1];
  const list = h('div');
  const select = h('select', { 'aria-label': 'Pilih unit' }, learned.map((u) => h('option', { value: u.id, selected: u.id === cur.id }, u.title)));
  const render = () => {
    const words = cur.words.map((w) => ({ hanzi: w.hanzi, pinyin: w.pinyin, arti: w.arti }));
    const exs = cur.examples.map((e) => ({ hanzi: e.hanzi, pinyin: e.pinyin, arti: e.arti }));
    list.replaceChildren(h('h3', null, 'Kalimat'), ...exs.map(itemRow), h('h3', null, 'Kata'), ...words.map(itemRow));
  };
  select.addEventListener('change', () => {
    cur = learned.find((u) => u.id === select.value);
    render();
  });
  render();
  mount(
    h('div', { class: 'row spread' }, h('h1', null, 'Latihan bicara'), h('button', { class: 'small ghost', onclick: finish }, 'Selesai')),
    h('p', { class: 'muted' }, 'Dengar contoh, rekam suaramu, lalu bandingkan. Fokus pada nada. Rekaman tidak disimpan.'),
    select,
    list,
  );
  async function finish() {
    stopStream();
    await completeDay('speak');
    await endActivity();
    go('#/practice');
  }
}
