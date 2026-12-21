// FSRS-4.5 (Free Spaced Repetition Scheduler) dengan parameter bawaan.
// Rating: 1 = Lagi (salah), 2 = Ragu (hard), 3 = Bagus (good), 4 = Mudah (easy).
// Waktu dihitung dalam "nomor hari" lokal (bilangan bulat) supaya mudah diuji.

export const W = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246,
  1.587, 0.2272, 2.8755,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const DEFAULT_RETENTION = 0.9;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clampD = (d) => clamp(d, 1, 10);

export function newCard(id, unitId, today) {
  return { id, unitId, state: 'new', stability: 0, difficulty: 0, due: today, lastDay: null, reps: 0, lapses: 0 };
}

/** Peluang ingat setelah t hari dengan stabilitas s. */
export function retrievability(t, s) {
  if (!s) return 0;
  return Math.pow(1 + (FACTOR * t) / s, DECAY);
}

/** Interval (hari) agar peluang ingat turun ke retensi target. */
export function nextInterval(s, retention = DEFAULT_RETENTION) {
  return Math.max(1, Math.round((s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1)));
}

const initStability = (g) => Math.max(0.1, W[g - 1]);
const initDifficulty = (g) => clampD(W[4] - W[5] * (g - 3));

function nextDifficulty(d, g) {
  const next = d - W[6] * (g - 3);
  return clampD(W[7] * initDifficulty(3) + (1 - W[7]) * next); // kembali ke rata-rata
}

function recallStability(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy);
}

function forgetStability(d, s, r) {
  const next = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
  return Math.min(next, s);
}

/**
 * Terapkan satu review. Mengembalikan kartu baru (tidak mengubah kartu lama).
 * opts.maxInterval: batas interval (dipakai untuk kartu "kelemahan").
 */
export function review(card, rating, today, opts = {}) {
  if (![1, 2, 3, 4].includes(rating)) throw new Error('rating harus 1-4');
  const c = { ...card, reps: card.reps + 1, lastDay: today };
  const maxI = opts.maxInterval ?? 36500;
  const retention = opts.retention ?? DEFAULT_RETENTION;

  if (card.state === 'new') {
    c.stability = initStability(rating);
    c.difficulty = initDifficulty(rating);
  } else {
    const elapsed = Math.max(0, today - (card.lastDay ?? today));
    const r = retrievability(elapsed, card.stability);
    c.difficulty = nextDifficulty(card.difficulty, rating);
    if (rating === 1) {
      c.stability = Math.max(0.1, forgetStability(card.difficulty, card.stability, r));
      c.lapses = card.lapses + 1;
    } else {
      c.stability = recallStability(card.difficulty, card.stability, r, rating);
    }
  }

  if (rating === 1) {
    c.state = 'relearn';
    c.due = today; // muncul lagi dalam sesi yang sama
  } else {
    c.state = 'review';
    c.due = today + Math.min(maxI, nextInterval(c.stability, retention));
  }
  return c;
}

/** Urgensi kartu: makin kecil = makin mendesak (peluang ingat terendah). */
export function urgency(card, today) {
  if (card.state === 'new') return -1; // kartu baru diperkenalkan dulu
  const elapsed = Math.max(0, today - (card.lastDay ?? today));
  return retrievability(elapsed, card.stability);
}
