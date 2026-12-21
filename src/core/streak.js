// Streak dengan "freeze": maks 2 per minggu (minggu mulai Senin). Hari bolos otomatis
// ditutup freeze bila masih ada jatah, jadi satu hari libur tidak menghapus streak.

export const MAX_FREEZE_PER_WEEK = 2;

/** Nomor hari (bilangan bulat) dari Date lokal. */
export function dayNumber(date = new Date()) {
  return Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);
}
export function dayToDate(n) {
  return new Date(n * 86400000);
}
export function dayToISO(n) {
  return dayToDate(n).toISOString().slice(0, 10);
}
export function isoToDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
/** Nomor minggu (Senin = awal). 1970-01-01 adalah Kamis, jadi geser 3 hari. */
export function weekOf(day) {
  return Math.floor((day + 3) / 7);
}

export function newStreak() {
  return { count: 0, best: 0, lastDay: null, frozenDays: [], freezeWeek: null, freezesUsed: 0 };
}

function freezesUsedInWeek(s, week) {
  return s.freezeWeek === week ? s.freezesUsed : 0;
}

/**
 * Selaraskan streak sampai `today` (dipanggil saat aplikasi dibuka).
 * Hari yang terlewat antara lastDay dan today (tidak termasuk today) ditutup freeze
 * jika ada jatah; kalau tidak, streak kembali ke 0.
 */
export function reconcile(streak, today) {
  const s = { ...streak, frozenDays: [...streak.frozenDays] };
  if (s.lastDay === null || s.count === 0) return s;
  for (let d = s.lastDay + 1; d < today; d++) {
    const wk = weekOf(d);
    const used = freezesUsedInWeek(s, wk);
    if (used < MAX_FREEZE_PER_WEEK) {
      s.freezeWeek = wk;
      s.freezesUsed = used + 1;
      s.frozenDays.push(d);
      s.lastDay = d; // hari ini dianggap "terjaga" oleh freeze (tidak menambah hitungan)
    } else {
      s.count = 0;
      s.lastDay = null;
      return s;
    }
  }
  return s;
}

/** Catat bahwa hari `today` sudah belajar (sesi selesai atau mode sibuk selesai). */
export function markStudied(streak, today) {
  let s = reconcile(streak, today);
  if (s.lastDay === today && !s.frozenDays.includes(today)) return s; // sudah tercatat hari ini
  s = { ...s };
  s.count = s.count + 1;
  s.lastDay = today;
  s.best = Math.max(s.best, s.count);
  return s;
}

export function freezesLeft(streak, today) {
  return MAX_FREEZE_PER_WEEK - freezesUsedInWeek(streak, weekOf(today));
}
