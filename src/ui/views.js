// Layar utama: Beranda, Peta, Latihan, Pengaturan.

import { h, mount, toast, sheet, confirmSheet, fmtMin, fmtDay, go, setSession } from './ui.js';
import { S, today, dayISO, unitStates, plan, weakDefs, weekSeconds, todayDone, saveSettings, reload, weeklyDoneThisWeek } from '../core/state.js';
import { roadmap } from '../core/curriculum.js';
import { describeToday, runDaily, runQuiz, lessonThenPractice, runFree, runWeekly } from './session.js';
import * as tts from '../core/tts.js';
import * as db from '../core/db.js';
import { freezesLeft, MAX_FREEZE_PER_WEEK, isoToDay } from '../core/streak.js';

const link = (hash) => () => go(hash);

// ---------- Beranda ----------
export function homeView() {
  const t = today();
  const info = describeToday();
  const p = plan();
  const start = isoToDay(S.settings.startDate);
  const done = todayDone();
  const weekSec = weekSeconds();

  let statusChip;
  if (info.allDone) statusChip = h('span', { class: 'chip ok' }, 'Blok pinyin selesai 🎉');
  else if (t < start && !Object.keys(S.learned).length) statusChip = h('span', { class: 'chip' }, `Mulai ${fmtDay(S.settings.startDate)} · ${start - t} hari lagi`);
  else if (p.status.state === 'behind') statusChip = h('span', { class: 'chip bad' }, `Tertinggal ${p.status.days} hari`);
  else if (p.status.state === 'ahead') statusChip = h('span', { class: 'chip ok' }, `Lebih cepat ${p.status.days} hari`);
  else statusChip = h('span', { class: 'chip ok' }, 'Sesuai jadwal');

  const steps = [];
  if (info.reviews.length) steps.push(['🔁', `Review SRS: ${info.reviews.length} kartu`, info.est.review]);
  if (info.pendingQuiz) steps.push(['🚪', `Kuis gerbang: ${info.pendingQuiz.title}`, info.est.quiz]);
  if (info.newUnit) steps.push(['📘', `Materi baru: ${info.newUnit.title}`, info.est.lesson]);
  if (info.newUnit) steps.push(['🎯', `Latihan campuran (${info.newCount} kartu baru + soal acak)`, info.est.practice]);
  if (!steps.length) steps.push(['😌', info.allDone ? 'Tidak ada materi baru. Lanjut review saat jatuh tempo.' : 'Kuota materi baru hari ini sudah penuh.', 0]);

  const voiceWarn = !tts.hasChineseVoice()
    ? h('div', { class: 'banner' }, h('b', null, '🔈 Suara Mandarin belum terdeteksi. '), 'Di Android: Setelan → Sistem → Bahasa → Output text-to-speech → Google → Instal data suara → Mandarin. Lalu buka ulang aplikasi.')
    : null;

  const sessionDone = done.length > 0;
  return [
    h('div', { class: 'row spread' }, h('h1', null, '学中文'), statusChip),
    h(
      'div',
      { class: 'card row' },
      h('div', { class: 'stat' }, h('b', null, `🔥 ${S.streak.count}`), h('span', { class: 'muted' }, 'hari streak')),
      h('div', { class: 'stat' }, h('b', null, `❄ ${freezesLeft(S.streak, t)}/${MAX_FREEZE_PER_WEEK}`), h('span', { class: 'muted' }, 'freeze minggu ini')),
      h('div', { class: 'stat' }, h('b', null, fmtMin(weekSec)), h('span', { class: 'muted' }, 'belajar minggu ini')),
    ),
    voiceWarn,
    !weeklyDoneThisWeek() && Object.keys(S.learned).length >= 5 && [5, 6, 0].includes(new Date().getDay())
      ? h('div', { class: 'card row' }, h('div', { style: 'font-size:2rem' }, '📝'), h('div', { class: 'grow' }, h('b', null, 'Tes mingguan siap'), h('div', { class: 'muted' }, '25 soal, ±10 menit.')), h('button', { class: 'small primary', onclick: () => runWeekly() }, 'Mulai'))
      : null,
    h(
      'div',
      { class: 'card' },
      h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, sessionDone ? 'Sesi hari ini ✓' : 'Sesi hari ini'), h('span', { class: 'chip' }, `≈ ${info.est.total} menit`)),
      h('ul', { class: 'steps' }, steps.map(([ic, text, min]) => h('li', null, h('span', null, ic), h('span', null, text), min ? h('span', { class: 'min' }, `${min} mnt`) : null))),
      h('button', { class: 'primary big', onclick: () => runDaily('normal') }, sessionDone ? 'Lanjut belajar' : 'Mulai sesi'),
      h('button', { class: 'big', style: 'margin-top:10px', onclick: () => runDaily('busy') }, `⚡ Hari sibuk (${S.settings.busyMinutes} menit, jaga streak)`),
    ),
    p.status.state === 'behind'
      ? h('div', { class: 'banner' }, `Jadwal otomatis digeser: sisa unit dibagi rata sampai ${fmtDay(dayISO(S.blocks.filter((b) => b.available).slice(-1)[0].end))}. Hari ini maks ${p.quota} unit baru.${p.lateUnits ? ` ${p.lateUnits} unit akan melewati tenggat jika tempo tidak naik.` : ''}`)
      : null,
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Ringkasan'),
      h(
        'div',
        { class: 'row' },
        h('div', { class: 'stat' }, h('b', null, S.cards.size), h('span', { class: 'muted' }, 'kartu dipelajari')),
        h('div', { class: 'stat' }, h('b', null, info.reviews.length), h('span', { class: 'muted' }, 'jatuh tempo')),
        h('div', { class: 'stat', onclick: link('#/practice') }, h('b', null, weakDefs().length), h('span', { class: 'muted' }, 'kelemahan')),
      ),
    ),
  ];
}

// ---------- Peta ----------
export function mapView() {
  const states = unitStates();
  const p = plan();
  const dateOf = Object.fromEntries(p.items.map((x) => [x.unitId, x.date]));
  const out = [h('h1', null, 'Peta belajar'), h('p', { class: 'muted' }, 'Unit berikutnya terbuka jika kuis unit sebelumnya ≥ 85%.')];

  for (const b of S.blocks) {
    out.push(h('h2', null, `Fase ${b.phase} · ${b.title}`), h('div', { class: 'muted' }, `${b.weeks} · ${fmtDay(dayISO(b.start))} – ${fmtDay(dayISO(b.end))}`));
    if (!b.available) {
      out.push(h('div', { class: 'card locked' }, h('b', null, `🔒 Segera hadir (Milestone ${b.milestone})`), h('div', { class: 'muted' }, b.detail)));
      continue;
    }
    b.units.forEach((u, i) => {
      const st = states[u.id];
      const target = dateOf[u.id];
      out.push(
        h(
          'div',
          { class: `card unit ${st.mastered ? 'done' : ''} ${st.unlocked ? '' : 'locked'}` },
          h('div', { class: 'num' }, st.mastered ? '✓' : st.unlocked ? i + 1 : '🔒'),
          h(
            'div',
            { class: 'grow' },
            h('b', null, u.title),
            h('div', { class: 'muted' }, st.best != null ? `Skor terbaik ${Math.round(st.best * 100)}%` : st.learned ? 'Sudah dipelajari, kuis belum lulus' : st.unlocked ? 'Siap dipelajari' : 'Terkunci', target && !st.mastered ? ` · target ${fmtDay(dayISO(target))}` : ''),
          ),
          st.unlocked ? h('button', { class: 'small', onclick: () => unitMenu(u, st) }, 'Buka') : null,
        ),
      );
    });
  }
  out.push(h('h2', null, 'Roadmap berikutnya'));
  for (const r of roadmap) out.push(h('div', { class: 'card locked' }, h('b', null, `🔒 Fase ${r.phase} · ${r.title}`), h('div', { class: 'muted' }, r.detail)));
  return out;
}

async function unitMenu(u, st) {
  const choice = await sheet(u.title, h('p', { class: 'muted' }, st.learned ? 'Materi sudah dipelajari.' : 'Belum dipelajari.'), [
    { label: 'Tutup', value: null },
    { label: st.learned ? 'Baca ulang materi' : 'Belajar', value: 'lesson', cls: 'accent' },
    st.learned ? { label: 'Kuis (gerbang)', value: 'quiz', cls: 'primary' } : null,
  ].filter(Boolean));
  if (choice === 'lesson') {
    setSession(true);
    await lessonThenPractice(u);
    go('#/map');
  } else if (choice === 'quiz') {
    setSession(true);
    const act = await runQuiz(u);
    if (act === 'lesson') await lessonThenPractice(u);
    go('#/map');
  }
}

// ---------- Latihan ----------
export function practiceView() {
  const weak = weakDefs().length;
  const learnedAny = Object.keys(S.learned).length > 0;
  const navCard = (ic, title, text, hash, disabled) =>
    h('div', { class: `card row ${disabled ? 'locked' : ''}` }, h('div', { style: 'font-size:2rem' }, ic), h('div', { class: 'grow' }, h('b', null, title), h('div', { class: 'muted' }, text)), h('button', { class: 'small primary', disabled, onclick: () => go(hash) }, 'Mulai'));
  const card = (ic, title, text, kind, disabled) =>
    h(
      'div',
      { class: `card row ${disabled ? 'locked' : ''}` },
      h('div', { style: 'font-size:2rem' }, ic),
      h('div', { class: 'grow' }, h('b', null, title), h('div', { class: 'muted' }, text)),
      h('button', { class: 'small primary', disabled, onclick: () => runFree(kind) }, 'Mulai'),
    );
  return [
    h('h1', null, 'Latihan bebas'),
    card('👂', 'Tebak nada', '20 soal: dengar suku kata, pilih nada 1–4.', 'tone'),
    card('🎼', 'Pasangan nada', '15 soal: dengar kata dua suku kata, pilih pola nada.', 'pairs'),
    card('🩹', 'Kelemahan', weak ? `${weak} kartu yang sering salah.` : 'Belum ada kelemahan. Bagus!', 'weak', !weak),
    card('🔀', 'Campuran (interleaving)', 'Soal acak dari semua unit yang sudah dipelajari.', 'mix', !Object.keys(S.learned).length),
    card('🧩', 'Susun kalimat', '10 soal: susun kata menjadi kalimat yang benar.', 'order', !learnedAny),
    navCard('🎙', 'Latihan bicara', 'Rekam suaramu dan bandingkan dengan contoh.', '#/speak', !learnedAny),
    navCard('🖌', 'Latihan menulis karakter', 'Tulis urutan goresan dengan jari.', '#/write', !learnedAny),
    h('div', { class: 'card row' }, h('div', { style: 'font-size:2rem' }, '📝'), h('div', { class: 'grow' }, h('b', null, 'Tes mingguan'), h('div', { class: 'muted' }, weeklyDoneThisWeek() ? 'Sudah dikerjakan minggu ini. Boleh diulang.' : 'Belum dikerjakan minggu ini. 25 soal dari semua materi.')), h('button', { class: weeklyDoneThisWeek() ? 'small' : 'small primary', disabled: !learnedAny, onclick: () => runWeekly() }, 'Mulai')),
  ];
}

// ---------- Pengaturan ----------
export function settingsView() {
  const voices = tts.zhVoices();
  const rate = h('input', { type: 'range', min: '0.5', max: '1.1', step: '0.05', value: String(S.settings.rate), 'aria-label': 'Kecepatan suara' });
  rate.addEventListener('change', () => saveSettings({ rate: Number(rate.value) }));
  const voice = h('select', { 'aria-label': 'Suara' }, h('option', { value: '' }, 'Otomatis'), voices.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === S.settings.voiceURI }, `${v.name} (${v.lang})`)));
  voice.addEventListener('change', () => saveSettings({ voiceURI: voice.value }));
  const theme = h('select', { 'aria-label': 'Tema' }, [['auto', 'Ikuti perangkat'], ['light', 'Terang'], ['dark', 'Gelap']].map(([v, l]) => h('option', { value: v, selected: v === S.settings.theme }, l)));
  theme.addEventListener('change', () => saveSettings({ theme: theme.value }));
  const start = h('input', { type: 'date', value: S.settings.startDate, 'aria-label': 'Tanggal mulai' });
  start.addEventListener('change', async () => {
    if (start.value) {
      await saveSettings({ startDate: start.value });
      toast('Tanggal mulai disimpan. Jadwal dihitung ulang.');
    }
  });
  const busy = h('select', { 'aria-label': 'Menit hari sibuk' }, [10, 15, 20].map((m) => h('option', { value: m, selected: m === S.settings.busyMinutes }, `${m} menit`)));
  busy.addEventListener('change', () => saveSettings({ busyMinutes: Number(busy.value) }));
  const file = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      const err = db.validateBackup(obj);
      if (err) return toast(err);
      if (!(await confirmSheet('Impor backup?', 'Semua data di perangkat ini akan diganti dengan isi file backup.', 'Ganti data'))) return;
      await db.importAll(obj);
      await reload();
      toast('Backup berhasil dipulihkan.');
      go('#/');
    } catch (e) {
      toast(`Gagal impor: ${e.message}`);
    }
  });

  const row = (label, control, hint) => h('div', { style: 'margin:12px 0' }, h('div', { class: 'row spread' }, h('label', null, label), control.tagName === 'INPUT' && control.type === 'range' ? null : control), control.tagName === 'INPUT' && control.type === 'range' ? control : null, hint ? h('div', { class: 'muted' }, hint) : null);

  return [
    h('h1', null, 'Pengaturan'),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Belajar'),
      row('Tanggal mulai Fase 1', start, 'Default 28 Des 2026. Jadwal blok mengikuti tanggal ini.'),
      row('Durasi mode hari sibuk', busy),
      row('Tema', theme),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Suara'),
      row('Kecepatan', rate, `Sekarang ${S.settings.rate}×. Disarankan 0,7–0,85 untuk pemula.`),
      row('Suara Mandarin', voice, voices.length ? `${voices.length} suara zh ditemukan.` : 'Tidak ada suara Mandarin. Pasang data suara Google TTS Mandarin.'),
      h('button', { class: 'big', onclick: () => tts.speak('你好，我是你的中文老师。') }, '🔊 Tes suara'),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Backup data'),
      h('p', { class: 'muted' }, 'Semua data tersimpan di perangkat ini. Ekspor berkala (misalnya tiap minggu) agar aman jika data browser terhapus.'),
      h('button', { class: 'big accent', onclick: exportJSON }, '⬇ Ekspor backup (JSON)'),
      h('button', { class: 'big', style: 'margin-top:10px', onclick: () => file.click() }, '⬆ Impor backup'),
      file,
      h('p', { class: 'muted' }, S.persisted ? 'Penyimpanan permanen: aktif ✓' : 'Penyimpanan permanen: belum diberikan browser. Pasang aplikasi ke layar utama agar lebih aman.'),
    ),
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Reset'),
      h('button', { class: 'big', onclick: resetAll }, '🗑 Hapus semua data'),
    ),
    h('p', { class: 'muted' }, 'Belajar Mandarin v0.2 · Milestone 2'),
  ];
}

async function exportJSON() {
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `belajar-mandarin-${dayISO()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Backup diunduh.');
}

async function resetAll() {
  if (!(await confirmSheet('Hapus semua data?', 'Progres, streak, dan kartu akan hilang. Pastikan sudah mengekspor backup.', 'Hapus'))) return;
  await db.resetAll();
  await reload();
  toast('Semua data dihapus.');
  go('#/');
}

export { mount };
