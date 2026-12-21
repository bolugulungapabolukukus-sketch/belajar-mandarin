// Tampilan materi unit (satu halaman gulir). Setiap baris bisa diputar suaranya.

import { h, mount } from './ui.js';
import { speak } from '../core/tts.js';
import { toMarked, toneOf, splitSyllables } from '../core/pinyin.js';

const play = (text, rate) => h('button', { class: 'play', 'aria-label': `Putar ${text}`, onclick: () => speak(text, rate ? { rate } : {}) }, '🔊');

function toneSpans(py) {
  const syl = splitSyllables(py);
  return h('span', null, syl.map((s, i) => h('span', { class: `t${toneOf(s)}`, style: 'font-weight:600' }, toMarked(s), i < syl.length - 1 ? ' ' : '')));
}

function section(title, ...kids) {
  return h('div', { class: 'card' }, title && h('h3', null, title), ...kids);
}

function intro(unit) {
  return [
    section(null, unit.intro.map((t) => h('p', null, t))),
    unit.tips && unit.tips.length ? h('div', { class: 'banner' }, h('b', null, '💡 Tips'), unit.tips.map((t) => h('p', null, t))) : null,
  ];
}

function tonesBody(u) {
  const rows = u.tones.map((t) =>
    h(
      'div',
      { class: 'item' },
      h('div', { class: `sym t${t.n}` }, t.mark),
      h('div', { class: 'grow' }, h('b', null, t.name), h('div', { class: 'muted' }, `${t.desc} (skala: ${t.contour})`), h('div', null, h('span', { class: 'hz' }, t.ex[0]), ' ', toneSpans(t.ex[1]), ` — ${t.ex[2]}`)),
      play(t.ex[0]),
    ),
  );
  const sets = u.sets.map((s) =>
    h(
      'div',
      { class: 'row wrap', style: 'padding:6px 0' },
      s.items.map(([hz, py]) => h('button', { class: 'small', onclick: () => speak(hz) }, h('span', { class: 'hz' }, hz), ' ', toneSpans(py))),
    ),
  );
  return [section('Lima nada', rows), section('Dengar perbedaannya (ketuk untuk memutar)', sets)];
}

function pairsBody(u) {
  return section(
    'Pola nada dan contoh kata',
    u.pairs.map((p) =>
      h(
        'div',
        { style: 'padding:8px 0;border-bottom:1px solid var(--border)' },
        h('b', null, `Pola ${p.pat}`),
        h('div', { class: 'row wrap', style: 'margin-top:4px' }, p.words.map(([hz, py, mean]) => h('button', { class: 'small', onclick: () => speak(hz) }, h('span', { class: 'hz' }, hz), ' ', toneSpans(py), h('span', { class: 'muted' }, ` ${mean}`)))),
      ),
    ),
  );
}

function soundsBody(u, noun) {
  return section(
    `Daftar ${noun} (ketuk 🔊 untuk contoh)`,
    u.items.map((it) =>
      h(
        'div',
        { class: 'item' },
        h('div', { class: 'sym' }, it.s),
        h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ex' }, it.ex[0]), ' ', toneSpans(it.ex[1])), h('div', { class: 'muted' }, it.desc), it.partner ? h('div', { class: 'muted' }, `Bandingkan dengan: ${it.partner}`) : null),
        play(it.ex[0]),
      ),
    ),
  );
}

function rulesBody(u) {
  return section(
    'Ringkasan aturan (tiap baris = satu soal nanti)',
    u.rules.map((r) => h('div', { style: 'padding:6px 0;border-bottom:1px solid var(--border)' }, h('div', null, r.q, ' ', h('b', null, r.a)), h('div', { class: 'muted' }, r.why))),
    h('div', { class: 'muted', style: 'margin-top:8px' }, 'Penempatan tanda nada juga dilatih: ', u.marks.map((m) => toMarked(m)).join(', ')),
  );
}

function sandhiBody(u) {
  return section(
    'Contoh (ketuk untuk mendengar bunyi sebenarnya)',
    u.items.map((it) =>
      h(
        'div',
        { class: 'item' },
        h('div', { class: 'ex' }, it.hz),
        h('div', { class: 'grow' }, h('div', null, toneSpans(it.base), ' → ', toneSpans(it.surface)), h('div', { class: 'muted' }, it.rule)),
        play(it.hz),
      ),
    ),
  );
}

function vocabBody(u) {
  const words = section(
    `Kata baru (${u.words.length})`,
    u.words.map((w) =>
      h(
        'div',
        { class: 'item' },
        h('div', { class: 'ex', style: 'min-width:4.2rem;text-align:center;font-size:1.9rem' }, w.hanzi),
        h(
          'div',
          { class: 'grow' },
          h('div', null, toneSpans(w.pinyin)),
          h('div', null, w.arti),
          h('div', { class: 'muted' }, w.kategori, w.perlu_dicek ? h('span', { class: 'chip warn', style: 'margin-left:6px' }, 'perlu dicek') : null),
        ),
        play(w.hanzi),
      ),
    ),
  );
  const ex = u.examples.length
    ? section(
        'Contoh kalimat',
        u.examples.map((e) =>
          h('div', { class: 'item' }, h('div', { class: 'grow' }, h('div', { class: 'hz', style: 'font-size:1.25rem' }, e.hanzi), h('div', null, toneSpans(e.pinyin)), h('div', { class: 'muted' }, e.arti)), play(e.hanzi)),
        ),
      )
    : null;
  return [words, ex];
}

const BODY = { vocab: vocabBody, tones: tonesBody, pairs: pairsBody, initials: (u) => soundsBody(u, 'inisial'), finals: (u) => soundsBody(u, 'final'), rules: rulesBody, sandhi: sandhiBody };

/** Tampilkan materi. onFinish dipanggil saat pengguna menekan tombol selesai. */
export function showLesson(unit, { onFinish, finishLabel = 'Selesai baca, mulai latihan →', onBack } = {}) {
  mount(
    h('div', { class: 'row spread' }, h('h1', null, unit.title), onBack && h('button', { class: 'small ghost', onclick: onBack }, '✕')),
    h('div', { class: 'muted' }, `Materi baru · ±${unit.minutes} menit`),
    intro(unit),
    (BODY[unit.kind] || (() => null))(unit),
    unit.kind === 'vocab' ? h('p', { class: 'muted' }, 'Setelah latihan, buka tab Latihan → 🎙 Latihan bicara untuk mengucapkan kata-kata ini.') : null,
    h('div', { class: 'sticky-bottom' }, h('button', { class: 'primary big', onclick: onFinish }, finishLabel)),
  );
}
