// Dasbor progres vs target tanggal, jam belajar, dan kekuatan hafalan.

import { h } from './ui.js';
import { S, dashboard } from '../core/state.js';
import { dayToISO } from '../core/streak.js';
import { fmtDay, fmtMin } from './ui.js';

const GOAL_WEEK_SEC = 10.5 * 3600; // ±1,5 jam/hari

function bar(pct, cls = '') {
  return h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, Math.max(0, pct))}%` }));
}

function barChart(items, max, labelFn) {
  return h(
    'div',
    { class: 'chart', role: 'img', 'aria-label': 'Grafik batang' },
    items.map((it) =>
      h(
        'div',
        { class: 'col' },
        h('div', { class: 'colbar' }, h('i', { style: `height:${max ? Math.max(2, (it.seconds / max) * 100) : 2}%` })),
        h('div', { class: 'collabel' }, labelFn(it)),
      ),
    ),
  );
}

export function progressView() {
  const d = dashboard();
  const st = d.status;
  let chip;
  if (st.state === 'behind') chip = h('span', { class: 'chip bad' }, `Tertinggal ${st.days} hari`);
  else if (st.state === 'ahead') chip = h('span', { class: 'chip ok' }, `Lebih cepat ${st.days} hari`);
  else if (st.state === 'done') chip = h('span', { class: 'chip ok' }, 'Semua blok aktif selesai');
  else chip = h('span', { class: 'chip ok' }, 'Sesuai jadwal');

  const weekMax = Math.max(GOAL_WEEK_SEC, ...d.weeks.map((w) => w.seconds));
  const dayMax = Math.max(3600, ...d.days14.map((x) => x.seconds));
  const total = d.buckets.baru + d.buckets.belajar + d.buckets.mantap + d.buckets.matang;
  const seg = (n, label) => h('div', { class: 'stat' }, h('b', null, n), h('span', { class: 'muted' }, label));

  return [
    h('div', { class: 'row spread' }, h('h1', null, 'Progres'), chip),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Target jadwal'),
      d.blocks.map((b) =>
        h(
          'div',
          { style: 'margin:10px 0' },
          h('div', { class: 'row spread' }, h('b', null, b.title), h('span', { class: 'muted' }, `${b.done}/${b.total} unit lulus`)),
          bar((b.done / b.total) * 100),
          h('div', { class: 'muted' }, `Target selesai ${fmtDay(dayToISO(b.end))}. Seharusnya sudah ${Math.min(b.expected, b.total)} unit lulus hingga kemarin.`),
        ),
      ),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Jam belajar per minggu'),
      h('div', { class: 'muted' }, `Target ±${(GOAL_WEEK_SEC / 3600).toFixed(1)} jam/minggu. Minggu ini: ${fmtMin(d.weeks[d.weeks.length - 1].seconds)}.`),
      barChart(d.weeks, weekMax, (w, i) => `${(w.seconds / 3600).toFixed(1)}j`),
      h('h3', { style: 'margin-top:14px' }, '14 hari terakhir (menit)'),
      barChart(d.days14, dayMax, (x) => String(Math.round(x.seconds / 60))),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Kekuatan hafalan'),
      h('div', { class: 'row' }, seg(d.buckets.baru, 'baru'), seg(d.buckets.belajar, 'belajar'), seg(d.buckets.mantap, 'mantap'), seg(d.buckets.matang, 'matang')),
      total ? h('div', { class: 'stack' }, ['baru', 'belajar', 'mantap', 'matang'].map((k) => h('i', { class: `s-${k}`, style: `width:${(d.buckets[k] / total) * 100}%` }))) : null,
      h('p', { class: 'muted' }, d.accuracy7 == null ? 'Belum ada jawaban 7 hari terakhir.' : `Akurasi 7 hari terakhir: ${Math.round(d.accuracy7 * 100)}% dari ${d.rev7} jawaban.`),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Skor kuis unit'),
      S.units.map((u) => {
        const s = d.states[u.id];
        return h('div', { class: 'row spread', style: 'padding:4px 0' }, h('span', { class: s.mastered ? '' : 'muted' }, `${s.mastered ? '✓ ' : s.unlocked ? '• ' : '🔒 '}${u.title}`), h('span', { class: 'muted' }, s.best != null ? `${Math.round(s.best * 100)}%` : '—'));
      }),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Tes mingguan'),
      S.weekly.length
        ? S.weekly.slice(-6).map((r) => h('div', { class: 'row spread', style: 'padding:4px 0' }, h('span', null, fmtDay(r.date)), h('b', null, `${Math.round((r.correct / r.total) * 100)}%`), h('span', { class: 'muted' }, `${r.correct}/${r.total}`)))
        : h('p', { class: 'muted' }, 'Belum ada tes mingguan. Kerjakan dari tab Latihan.'),
      Object.keys(S.writing).length ? h('p', { class: 'muted' }, `Karakter yang sudah dilatih menulis: ${Object.keys(S.writing).length}`) : null,
    ),
    d.weak.length
      ? h('div', { class: 'card' }, h('h3', null, 'Paling sering salah'), d.weak.map((c) => h('div', { class: 'muted', style: 'padding:3px 0' }, c.explain)))
      : null,
  ];
}
