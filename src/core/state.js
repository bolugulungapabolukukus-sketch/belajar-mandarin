// State aplikasi: memuat dari IndexedDB, menyimpan perubahan (write-through).

import * as db from './db.js';
import * as fsrs from './fsrs.js';
import * as errs from './errors.js';
import * as streakLib from './streak.js';
import * as mastery from './mastery.js';
import * as sched from './scheduler.js';
import { getBlocks, activeUnits } from './curriculum.js';
import { buildRegistry, allToneDrill } from './cards.js';
import * as tts from './tts.js';

export const S = {
  ready: false,
  settings: { startDate: '2026-12-28', rate: 0.8, voiceURI: '', theme: 'auto', busyMinutes: 15 },
  streak: streakLib.newStreak(),
  learned: {}, // unitId -> nomor hari belajar
  quiz: {}, // unitId -> {unitId, best, correct, total, tries}
  weekly: [], // hasil tes mingguan [{week, date, correct, total}]
  writing: {}, // karakter -> {done, mistakes, last}
  cards: new Map(),
  errors: new Map(),
  days: new Map(),
  registry: new Map(),
  blocks: [],
  units: [],
  persisted: false,
};

export const today = () => streakLib.dayNumber(new Date());
export const dayISO = (d = today()) => streakLib.dayToISO(d);

function rebuildContent() {
  S.blocks = getBlocks(S.settings.startDate);
  S.units = activeUnits(S.blocks);
  S.registry = buildRegistry(S.units);
  // kartu latihan bebas (tidak dijadwalkan SRS) ikut didaftarkan agar bisa diulang dari daftar kelemahan
  for (const u of S.units) {
    if (u.kind === 'tones') for (const c of allToneDrill(u)) if (!S.registry.has(c.id)) S.registry.set(c.id, c);
  }
}

export async function init() {
  if (S.ready) return S;
  S.settings = { ...S.settings, ...((await db.getKV('settings')) || {}) };
  S.streak = (await db.getKV('streak')) || streakLib.newStreak();
  S.learned = (await db.getKV('learned')) || {};
  S.weekly = (await db.getKV('weekly')) || [];
  S.writing = (await db.getKV('writing')) || {};
  for (const c of await db.all('cards')) S.cards.set(c.id, c);
  for (const e of await db.all('errors')) S.errors.set(e.id, e);
  for (const q of await db.all('quiz')) S.quiz[q.unitId] = q;
  for (const d of await db.all('days')) S.days.set(d.date, d);
  S.persisted = await db.requestPersistence();
  rebuildContent();
  applySettings();
  S.streak = streakLib.reconcile(S.streak, today());
  await db.setKV('streak', S.streak);
  tts.init();
  S.ready = true;
  return S;
}

export async function reload() {
  S.ready = false;
  S.cards = new Map();
  S.errors = new Map();
  S.days = new Map();
  S.quiz = {};
  await init();
}

export function applySettings() {
  tts.settings.rate = S.settings.rate;
  tts.settings.voiceURI = S.settings.voiceURI;
  document.documentElement.dataset.theme = S.settings.theme;
}

export async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  await db.setKV('settings', S.settings);
  if ('startDate' in patch) rebuildContent();
  applySettings();
}

// ---------- Kemajuan unit ----------
export function unitStates() {
  return mastery.unitStates(S.units, S.quiz, S.learned);
}
export const masteredIds = () => S.units.filter((u) => unitStates()[u.id].mastered).map((u) => u.id);

export function plan() {
  const t = today();
  const baseline = sched.buildBaseline(S.blocks.filter((b) => b.available));
  const mastered = masteredIds();
  const resched = sched.reschedule(
    S.blocks.filter((b) => b.available),
    mastered,
    t,
  );
  const status = sched.progressStatus(baseline, mastered, t);
  return { baseline, ...resched, status, quota: sched.newUnitQuota(resched.items, t) };
}

// ---------- Kartu SRS ----------
export function dueCards() {
  const t = today();
  return [...S.cards.values()].filter((c) => c.due <= t && S.registry.has(c.id));
}

export async function introduceUnit(unit) {
  const t = today();
  const fresh = [];
  for (const def of S.registry.values()) {
    if (def.unitId !== unit.id || def.drill || S.cards.has(def.id)) continue; // kartu latihan bebas tidak masuk SRS
    const c = fsrs.newCard(def.id, unit.id, t);
    S.cards.set(c.id, c);
    fresh.push(c);
  }
  await db.putMany('cards', fresh);
  return fresh;
}

export async function markLearned(unit) {
  S.learned[unit.id] = today();
  await db.setKV('learned', S.learned);
  await introduceUnit(unit);
}

function dayRecord() {
  const date = dayISO();
  if (!S.days.has(date)) S.days.set(date, { date, seconds: 0, reviews: 0, correct: 0, sessions: [] });
  return S.days.get(date);
}

let lastTouch = 0;
/** Catat waktu aktif: tiap interaksi menambah selisih waktu (maks 45 detik per jeda). */
export function touch() {
  const now = Date.now();
  if (lastTouch) dayRecord().seconds += Math.min(45, (now - lastTouch) / 1000);
  lastTouch = now;
}
export function endActivity() {
  lastTouch = 0;
  return db.put('days', dayRecord());
}

/** Catat jawaban. rating hanya diberikan untuk kartu SRS (mode review/praktik baru). */
export async function recordAnswer(def, correct, rating = null) {
  touch();
  const t = today();
  const d = dayRecord();
  d.reviews += 1;
  if (correct) d.correct += 1;
  const prev = S.errors.get(def.id);
  const entry = errs.recordAnswer(prev, def.id, correct);
  if (prev || !correct) {
    S.errors.set(def.id, entry);
    await db.put('errors', entry);
  }
  if (rating && S.cards.has(def.id)) {
    const card = S.cards.get(def.id);
    const weak = entry.active;
    const next = fsrs.review(card, rating, t, weak ? { maxInterval: errs.WEAK_MAX_INTERVAL } : {});
    S.cards.set(next.id, next);
    await db.put('cards', next);
    await db.put('reviews', { ts: Date.now(), id: def.id, rating });
  }
  await db.put('days', d);
}

export async function recordQuiz(unitId, correct, total) {
  const score = mastery.scoreOf(correct, total);
  const prev = S.quiz[unitId];
  const rec = {
    unitId,
    best: Math.max(prev ? prev.best : 0, score),
    correct,
    total,
    tries: (prev ? prev.tries : 0) + 1,
    lastScore: score,
  };
  S.quiz[unitId] = rec;
  await db.put('quiz', rec);
  return rec;
}

export async function recordWeekly(correct, total) {
  const t = today();
  const rec = { week: streakLib.weekOf(t), date: dayISO(t), correct, total };
  S.weekly = [...S.weekly, rec];
  await db.setKV('weekly', S.weekly);
  return rec;
}

export function weeklyDoneThisWeek() {
  const wk = streakLib.weekOf(today());
  return S.weekly.some((r) => r.week === wk);
}

export async function recordWriting(ch, mistakes) {
  const prev = S.writing[ch] || { done: 0, mistakes: 0 };
  S.writing[ch] = { done: prev.done + 1, mistakes: prev.mistakes + mistakes, last: dayISO() };
  await db.setKV('writing', S.writing);
}

/** Kata kosakata dari unit yang sudah dipelajari. */
export function learnedWords() {
  return S.units.filter((u) => S.learned[u.id] && u.kind === 'vocab').flatMap((u) => u.words.map((w) => ({ ...w, unitId: u.id })));
}

export async function completeDay(kind) {
  const t = today();
  S.streak = streakLib.markStudied(S.streak, t);
  const d = dayRecord();
  if (!d.sessions.includes(kind)) d.sessions.push(kind);
  await db.setKV('streak', S.streak);
  await endActivity();
}

export function weakDefs() {
  return [...S.errors.values()].filter((e) => e.active && S.registry.has(e.id)).map((e) => S.registry.get(e.id));
}

export function weekSeconds() {
  const t = today();
  const wk = streakLib.weekOf(t);
  let s = 0;
  for (const d of S.days.values()) if (streakLib.weekOf(streakLib.isoToDay(d.date)) === wk) s += d.seconds;
  return s;
}

export function todayDone() {
  const d = S.days.get(dayISO());
  return d ? d.sessions : [];
}

/** Statistik untuk dasbor. */
export function dashboard() {
  const t = today();
  const states = unitStates();
  const mastered = new Set(masteredIds());
  const p = plan();
  const blocks = S.blocks
    .filter((b) => b.available)
    .map((b) => {
      const total = b.units.length;
      const done = b.units.filter((u) => mastered.has(u.id)).length;
      const expected = p.baseline.filter((x) => x.blockId === b.id && x.date < t).length;
      return { id: b.id, title: b.title, total, done, expected, start: b.start, end: b.end };
    });
  // jam belajar per minggu (6 minggu terakhir)
  const wk = streakLib.weekOf(t);
  const weeks = [];
  for (let i = 5; i >= 0; i--) weeks.push({ week: wk - i, seconds: 0 });
  const days14 = [];
  for (let i = 13; i >= 0; i--) days14.push({ day: t - i, seconds: 0 });
  let rev7 = 0, cor7 = 0;
  for (const d of S.days.values()) {
    const dn = streakLib.isoToDay(d.date);
    const w = weeks.find((x) => x.week === streakLib.weekOf(dn));
    if (w) w.seconds += d.seconds;
    const dd = days14.find((x) => x.day === dn);
    if (dd) dd.seconds += d.seconds;
    if (t - dn < 7) { rev7 += d.reviews; cor7 += d.correct; }
  }
  const cards = [...S.cards.values()];
  const buckets = {
    baru: cards.filter((c) => c.state === 'new').length,
    belajar: cards.filter((c) => c.state !== 'new' && c.stability < 7).length,
    mantap: cards.filter((c) => c.state !== 'new' && c.stability >= 7 && c.stability < 21).length,
    matang: cards.filter((c) => c.stability >= 21).length,
  };
  return { blocks, status: p.status, weeks, days14, accuracy7: rev7 ? cor7 / rev7 : null, rev7, buckets, states, weak: weakDefs().slice(0, 8), t };
}
