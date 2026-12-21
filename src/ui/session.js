// Sesi harian: review SRS -> kuis gerbang (jika tertunda) -> materi baru -> latihan campuran.
// Juga: kuis unit (mastery gate), mode hari sibuk, dan latihan bebas.

import { h, mount, toast, go, setSession } from './ui.js';
import { playCards } from './player.js';
import { showLesson } from './lesson.js';
import { S, today, unitStates, dueCards, markLearned, recordAnswer, recordQuiz, completeDay, plan, weakDefs, endActivity, recordWeekly } from '../core/state.js';
import { pickReviews, estimateMinutes, interleave } from '../core/scheduler.js';
import { shuffle, allToneDrill } from '../core/cards.js';
import { passed, minCorrect, PASS_THRESHOLD } from '../core/mastery.js';
import { weakIds as weakIdsOf, sampleWeak } from '../core/errors.js';
import { toMarked } from '../core/pinyin.js';

export const QUIZ_SIZE = 15;
export const PRACTICE_EXTRA = 8;
const goHome = () => go('#/');

export const orderDefs = (unit) => [...S.registry.values()].filter((d) => d.unitId === unit.id && d.type === 'order');
const unitDefs = (unit) => [...S.registry.values()].filter((d) => d.unitId === unit.id && !d.drill);

export function describeToday({ mode = 'normal' } = {}) {
  const t = today();
  const states = unitStates();
  const weak = weakIdsOf([...S.errors.values()]);
  const reviews = pickReviews(dueCards(), t, { mode, weakIds: weak, minutes: S.settings.busyMinutes });
  const current = S.units.find((u) => !states[u.id].mastered && states[u.id].unlocked) || null;
  const pendingQuiz = current && states[current.id].learned ? current : null;
  const p = plan();
  const learnedToday = S.units.filter((u) => S.learned[u.id] === t).length;
  const newUnit = current && !states[current.id].learned && learnedToday < p.quota ? current : null;
  const newCount = newUnit ? unitDefs(newUnit).length : 0;
  const est = estimateMinutes({
    reviews: reviews.length,
    quiz: pendingQuiz ? Math.min(QUIZ_SIZE, unitDefs(pendingQuiz).length) : 0,
    lessonMinutes: newUnit ? newUnit.minutes : 0,
    practice: newUnit ? newCount + PRACTICE_EXTRA : 0,
  });
  return { reviews, pendingQuiz, newUnit, newCount, est, current, quota: p.quota, learnedToday, allDone: !current };
}

// ---------- Kuis unit ----------
export async function runQuiz(unit) {
  const pool = unitDefs(unit);
  const defs = shuffle(pool).slice(0, QUIZ_SIZE);
  const results = await playCards(defs, {
    label: `Kuis: ${unit.title}`,
    onAnswer: (def, correct) => recordAnswer(def, correct, null),
  });
  const correct = results.filter((r) => r.correct).length;
  const total = results.length;
  const ok = passed(correct, total);
  const rec = await recordQuiz(unit.id, correct, total);
  await completeDay('quiz');
  const wrong = results.filter((r) => !r.correct);
  const next = S.units[S.units.indexOf(unit) + 1];
  return new Promise((resolve) => {
    mount(
      h(
        'div',
        { class: 'card', style: 'text-align:center' },
        h('div', { style: 'font-size:3rem' }, ok ? '🎉' : '💪'),
        h('h1', null, `${correct}/${total} (${Math.round((correct / total) * 100)}%)`),
        h('p', null, ok ? (next ? 'Lulus! Unit berikutnya terbuka.' : 'Lulus! Semua unit di blok ini selesai.') : `Belum lulus. Perlu minimal ${minCorrect(total)}/${total} (${Math.round(PASS_THRESHOLD * 100)}%). Soal yang salah masuk daftar kelemahan dan akan diulang lebih sering.`),
        h('p', { class: 'muted' }, `Skor terbaik: ${Math.round(rec.best * 100)}% · percobaan ke-${rec.tries}`),
      ),
      wrong.length
        ? h('div', { class: 'card' }, h('h3', null, 'Yang perlu diulang'), wrong.map((r) => h('div', { class: 'muted', style: 'padding:3px 0' }, r.def.explain)))
        : null,
      ok
        ? h('button', { class: 'primary big', onclick: () => resolve('next') }, 'Lanjut')
        : h('div', { class: 'row' }, h('button', { class: 'grow big', onclick: () => resolve('lesson') }, 'Baca materi lagi'), h('button', { class: 'primary grow big', onclick: () => resolve('retry') }, 'Ulangi kuis')),
    );
  });
}

// ---------- Materi baru + latihan ----------
export function lessonThenPractice(unit) {
  return new Promise((resolve) => {
    showLesson(unit, {
      onBack: () => resolve(false),
      onFinish: async () => {
        await markLearned(unit);
        await completeDay('lesson');
        const fresh = unitDefs(unit).filter((d) => S.cards.get(d.id)?.state === 'new');
        const extras = extraPractice(unit, PRACTICE_EXTRA);
        await playCards(shuffle(fresh), {
          label: `Latihan: ${unit.title}`,
          srs: true,
          requeueWrong: true,
          onAnswer: (def, correct, rating) => recordAnswer(def, correct, rating),
        });
        if (extras.length) {
          await playCards(extras, {
            label: 'Latihan campuran (tanpa SRS)',
            onAnswer: (def, correct) => recordAnswer(def, correct, null),
          });
        }
        const ords = shuffle(orderDefs(unit)).slice(0, 3);
        if (ords.length) {
          await playCards(ords, {
            label: 'Susun kalimat (tanpa SRS)',
            onAnswer: (def, correct) => recordAnswer(def, correct, null),
          });
        }
        resolve(true);
      },
    });
  });
}

/** Soal campuran antar topik: kelemahan dulu, lalu unit lain yang sudah dipelajari (interleaving). */
export function extraPractice(exceptUnit, n) {
  const weak = sampleWeak([...S.errors.values()], Math.ceil(n / 2))
    .map((id) => S.registry.get(id))
    .filter((d) => d && d.unitId !== exceptUnit?.id);
  const taken = new Set(weak.map((d) => d.id));
  const lists = S.units
    .filter((u) => S.learned[u.id] && u.id !== exceptUnit?.id)
    .map((u) => unitDefs(u).filter((d) => !taken.has(d.id)));
  const mixed = interleave(lists).slice(0, Math.max(0, n - weak.length));
  return shuffle([...weak, ...mixed]);
}

// ---------- Sesi harian ----------
export async function runDaily(mode = 'normal') {
  setSession(true);
  const info = describeToday({ mode });
  let did = 0;

  if (info.reviews.length) {
    await playCards(
      info.reviews.map((c) => S.registry.get(c.id)),
      {
        label: mode === 'busy' ? 'Hari sibuk: review' : 'Review',
        srs: true,
        requeueWrong: true,
        onAnswer: (def, correct, rating) => recordAnswer(def, correct, rating),
      },
    );
    did++;
    if (mode !== 'busy') await completeDay('review');
  }

  if (mode === 'busy') {
    await completeDay('busy'); // mode sibuk selalu menjaga streak
    await endActivity();
    return summary(did ? 'Review prioritas selesai. Streak aman 🔥' : 'Tidak ada kartu jatuh tempo. Streak hari ini tetap tercatat 🔥', mode, !did);
  }

  // kuis gerbang yang tertunda
  let states = unitStates();
  let current = S.units.find((u) => !states[u.id].mastered && states[u.id].unlocked);
  while (current && states[current.id].learned) {
    const act = await runQuiz(current);
    did++;
    if (act === 'lesson') await lessonThenPractice(current);
    if (act === 'next') {
      states = unitStates();
      current = S.units.find((u) => !states[u.id].mastered && states[u.id].unlocked);
      continue;
    }
    if (act === 'retry') continue;
  }

  // materi baru sesuai kuota (dibagi rata oleh auto-reschedule)
  const t = today();
  const quota = plan().quota;
  const learnedToday = S.units.filter((u) => S.learned[u.id] === t).length;
  if (current && !states[current.id].learned && learnedToday < quota) {
    // kuis unit baru dikerjakan di sesi berikutnya (spasi), kecuali pengguna memintanya di ringkasan
    if (await lessonThenPractice(current)) did++;
  }
  await endActivity();
  return summary(did ? 'Sesi hari ini selesai. Kerja bagus!' : 'Tidak ada yang perlu dikerjakan sekarang.', mode, !did);
}

function summary(msg, mode, empty) {
  return new Promise((resolve) => {
    const states = unitStates();
    const current = S.units.find((u) => !states[u.id].mastered && states[u.id].unlocked);
    const canQuiz = current && states[current.id].learned;
    mount(
      h(
        'div',
        { class: 'card', style: 'text-align:center' },
        h('div', { style: 'font-size:3rem' }, empty ? '😌' : '✅'),
        h('h1', null, msg),
        h('p', null, `🔥 Streak: ${S.streak.count} hari`),
        weakDefs().length ? h('p', { class: 'muted' }, `${weakDefs().length} kartu di daftar kelemahan akan lebih sering muncul.`) : null,
      ),
      canQuiz && mode !== 'busy'
        ? h('button', { class: 'accent big', style: 'margin-bottom:10px', onclick: async () => { await runQuiz(current); goHome(); resolve(); } }, 'Kerjakan kuis unit sekarang (opsional, buka unit berikutnya)')
        : null,
      h('button', { class: 'primary big', onclick: () => { goHome(); resolve(); } }, 'Kembali ke beranda'),
    );
  });
}

// ---------- Latihan bebas ----------
export async function runFree(kind) {
  setSession(true);
  let defs = [];
  let label = 'Latihan';
  if (kind === 'tone') {
    const u = S.units.find((x) => x.kind === 'tones');
    defs = shuffle(allToneDrill(u)).slice(0, 20);
    label = 'Tebak nada';
  } else if (kind === 'pairs') {
    const u = S.units.find((x) => x.kind === 'pairs');
    const pats = u.pairs.map((p) => p.pat).filter((p) => p !== '3-3');
    const all = u.pairs.flatMap((p) => p.words.map((w, i) => ({ p, w, i })));
    defs = shuffle(all)
      .slice(0, 15)
      .map(({ p, w, i }) => ({
        id: `${u.id}:${p.pat}:hear:${i}`,
        unitId: u.id,
        drill: true,
        type: 'choice',
        prompt: { label: 'Dengarkan. Apa pola nadanya?', audio: w[0], big: '🔊' },
        answer: p.pat,
        getOptions: () => shuffle([p.pat, ...shuffle(pats.filter((x) => x !== p.pat)).slice(0, 3)]).map((v) => ({ v, label: v })),
        explain: `${w[0]} ${toMarked(w[1])} (${w[2]}), pola ${p.pat}`,
      }));
    label = 'Pasangan nada';
  } else if (kind === 'weak') {
    defs = shuffle(weakDefs()).slice(0, 20);
    label = 'Kelemahan';
  } else if (kind === 'order') {
    const pool = S.units.filter((u) => S.learned[u.id]).flatMap((u) => orderDefs(u));
    defs = shuffle(pool).slice(0, 10);
    label = 'Susun kalimat';
  } else if (kind === 'mix') {
    defs = extraPractice(null, 20);
    label = 'Campuran';
  }
  if (!defs.length) {
    toast('Belum ada soal untuk latihan ini.');
    return goHome();
  }
  await playCards(defs, { label, onAnswer: (def, correct) => (S.registry.has(def.id) ? recordAnswer(def, correct, null) : null) });
  await completeDay('free');
  await endActivity();
  go('#/practice');
}

// ---------- Tes mingguan ----------
export const WEEKLY_SIZE = 25;

export async function runWeekly() {
  setSession(true);
  const learned = S.units.filter((u) => S.learned[u.id]);
  if (!learned.length) {
    toast('Belum ada unit yang dipelajari.');
    return goHome();
  }
  const weak = sampleWeak([...S.errors.values()], 6).map((id) => S.registry.get(id)).filter((d) => d && !d.drill);
  const taken = new Set(weak.map((d) => d.id));
  const ords = shuffle(learned.flatMap((u) => orderDefs(u))).slice(0, 5);
  const lists = learned.map((u) => shuffle(unitDefs(u).filter((d) => !taken.has(d.id))));
  const mixed = interleave(lists).slice(0, Math.max(0, WEEKLY_SIZE - weak.length - ords.length));
  const defs = shuffle([...weak, ...mixed, ...ords]);
  const prev = S.weekly[S.weekly.length - 1];
  const results = await playCards(defs, { label: 'Tes mingguan', onAnswer: (def, correct) => recordAnswer(def, correct, null) });
  const correct = results.filter((r) => r.correct).length;
  const total = results.length;
  const rec = await recordWeekly(correct, total);
  await completeDay('weekly');
  await endActivity();
  const pct = Math.round((correct / total) * 100);
  const wrong = results.filter((r) => !r.correct);
  await new Promise((resolve) => {
    mount(
      h(
        'div',
        { class: 'card', style: 'text-align:center' },
        h('div', { style: 'font-size:3rem' }, pct >= 85 ? '🏆' : pct >= 70 ? '👍' : '💪'),
        h('h1', null, `${correct}/${total} (${pct}%)`),
        prev ? h('p', { class: 'muted' }, `Tes sebelumnya: ${Math.round((prev.correct / prev.total) * 100)}% (${prev.date})`) : null,
        h('p', null, pct >= 85 ? 'Kuat! Pertahankan ritme.' : 'Soal yang salah masuk daftar kelemahan dan akan lebih sering muncul.'),
      ),
      wrong.length ? h('div', { class: 'card' }, h('h3', null, 'Yang perlu diulang'), wrong.map((r) => h('div', { class: 'muted', style: 'padding:3px 0' }, r.def.explain))) : null,
      h('button', { class: 'primary big', onclick: () => { goHome(); resolve(); } }, 'Kembali ke beranda'),
    );
  });
  return rec;
}
