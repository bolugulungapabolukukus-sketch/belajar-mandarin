// Penjadwalan: rencana dasar, auto-reschedule, status progres, dan penyusun sesi harian.

import { urgency } from './fsrs.js';

/**
 * Sebar n item merata ke `days` hari. Mengembalikan offset hari (0..days-1) per item,
 * tidak menurun. Contoh: distribute(10, 10) = [0..9]; distribute(4, 2) = [0,0,1,1].
 */
export function distribute(n, days) {
  if (n <= 0) return [];
  if (days <= 0) return Array(n).fill(0);
  return Array.from({ length: n }, (_, i) => Math.min(days - 1, Math.floor((i * days) / n)));
}

/**
 * Rencana dasar (baseline) dari awal: unit tiap blok disebar merata di rentang tanggal blok.
 * blocks: [{id, start, end, units:[{id}]}] dengan start/end berupa nomor hari.
 * Hasil: [{unitId, blockId, date}]
 */
export function buildBaseline(blocks) {
  const out = [];
  for (const b of blocks) {
    const days = b.end - b.start + 1;
    const offs = distribute(b.units.length, days);
    b.units.forEach((u, i) => out.push({ unitId: u.id, blockId: b.id, date: b.start + offs[i] }));
  }
  return out;
}

/**
 * Auto-reschedule: unit yang belum lulus dijadwalkan ulang mulai `today`, dibagi rata
 * sampai batas blok (bukan ditumpuk di satu hari). Maks `maxPerDay` unit baru per hari;
 * kalau tidak muat, sisanya melewati tenggat blok dan ditandai `late`.
 * Kursor berlanjut ke blok berikutnya sehingga keterlambatan memampatkan blok sesudahnya merata.
 */
export function reschedule(blocks, masteredIds, today, { maxPerDay = 2 } = {}) {
  const mastered = new Set(masteredIds);
  const out = [];
  let cursor = today;
  let lateUnits = 0;
  for (const b of blocks) {
    const rest = b.units.filter((u) => !mastered.has(u.id));
    if (!rest.length) continue;
    const from = Math.max(cursor, b.start);
    const window = Math.max(0, b.end - from + 1);
    const capacity = window * maxPerDay;
    let offs;
    if (rest.length <= capacity) {
      offs = distribute(rest.length, window);
    } else {
      // tidak muat: isi penuh sampai tenggat lalu lanjut lewat tenggat (terlambat)
      offs = rest.map((_, i) => Math.floor(i / maxPerDay));
    }
    let last = from;
    rest.forEach((u, i) => {
      const date = from + offs[i];
      const late = date > b.end;
      if (late) lateUnits++;
      out.push({ unitId: u.id, blockId: b.id, date, late });
      last = Math.max(last, date);
    });
    cursor = Math.max(cursor, last);
  }
  return { items: out, lateUnits };
}

/**
 * Status vs target: bandingkan unit lulus dengan baseline.
 * diff = today - tanggal baseline unit pertama yang belum lulus.
 * diff > 0 tertinggal; diff = 0 sesuai; diff < 0 lebih cepat.
 */
export function progressStatus(baseline, masteredIds, today) {
  const mastered = new Set(masteredIds);
  const first = baseline.find((x) => !mastered.has(x.unitId));
  if (!first) return { state: 'done', days: 0 };
  const diff = today - first.date;
  if (diff > 0) return { state: 'behind', days: diff };
  if (diff === 0) return { state: 'on_track', days: 0 };
  return { state: 'ahead', days: -diff };
}

/**
 * Berapa unit baru yang boleh dipelajari hari ini. Unit yang dijadwalkan hari ini atau
 * sudah lewat tanggalnya dihitung; dibatasi `maxPerDay` agar beban dibagi rata, bukan ditumpuk.
 */
export function newUnitQuota(planItems, today, maxPerDay = 2) {
  const due = planItems.filter((x) => x.date <= today).length;
  return Math.min(maxPerDay, Math.max(1, due));
}

export const SEC_PER_REVIEW = 14;
export const SEC_PER_PRACTICE = 15;

/** Tambahan bobot untuk kartu di daftar kelemahan (angka lebih kecil = lebih mendesak). */
function priority(card, today, weakSet) {
  return urgency(card, today) - (weakSet.has(card.id) ? 0.15 : 0);
}

/**
 * Pilih kartu review untuk sesi. Hanya kartu jatuh tempo (due <= today).
 * mode 'busy' = batasi sampai muat `minutes` menit (kartu paling mendesak dulu),
 * sisanya tetap menunggu (tidak ditumpuk ke sesi ini).
 */
export function pickReviews(cards, today, { mode = 'normal', weakIds = [], minutes = 15, maxNormal = 80 } = {}) {
  const weak = new Set(weakIds);
  const due = cards.filter((c) => c.due <= today).sort((a, b) => priority(a, today, weak) - priority(b, today, weak));
  const cap = mode === 'busy' ? Math.floor((minutes * 60) / SEC_PER_REVIEW) : maxNormal;
  return due.slice(0, cap);
}

/** Estimasi menit untuk tampilan "Sesi hari ini". */
export function estimateMinutes({ reviews = 0, quiz = 0, lessonMinutes = 0, practice = 0 }) {
  const review = (reviews * SEC_PER_REVIEW) / 60;
  const q = (quiz * SEC_PER_PRACTICE) / 60;
  const p = (practice * SEC_PER_PRACTICE) / 60;
  const total = review + q + lessonMinutes + p;
  const r = (x) => Math.max(0, Math.round(x));
  return { review: r(review), quiz: r(q), lesson: r(lessonMinutes), practice: r(p), total: r(total) };
}

/** Interleaving sederhana: gabungkan beberapa daftar secara bergantian (round-robin) lalu acak ringan. */
export function interleave(lists, rng = Math.random) {
  const pools = lists.map((l) => [...l]).filter((l) => l.length);
  pools.forEach((p) => p.sort(() => rng() - 0.5));
  const out = [];
  while (pools.some((p) => p.length)) {
    for (const p of pools) if (p.length) out.push(p.pop());
  }
  return out;
}
