// Error log ("kelemahan"): jawaban salah masuk daftar, dikeluarkan setelah benar 3x berturut-turut.
// Selama di daftar, interval SRS kartu dibatasi supaya diulang lebih sering.

export const CLEAR_AFTER = 3;
export const WEAK_MAX_INTERVAL = 3; // hari

export function recordAnswer(entry, cardId, correct, now = Date.now()) {
  const e = entry ? { ...entry } : { id: cardId, wrong: 0, streak: 0, lastWrong: null, active: false };
  if (correct) {
    e.streak += 1;
    if (e.active && e.streak >= CLEAR_AFTER) e.active = false;
  } else {
    e.wrong += 1;
    e.streak = 0;
    e.lastWrong = now;
    e.active = true;
  }
  return e;
}

/** Bobot pengambilan sampel: makin sering salah dan makin baru, makin besar. */
export function weight(entry) {
  if (!entry || !entry.active) return 0;
  return 1 + Math.min(entry.wrong, 5) - entry.streak * 0.5;
}

export function weakIds(entries) {
  return entries.filter((e) => e.active).map((e) => e.id);
}

/** Pilih n id dari daftar kelemahan berbobot (tanpa pengulangan). */
export function sampleWeak(entries, n, rng = Math.random) {
  const pool = entries.filter((e) => weight(e) > 0).map((e) => ({ id: e.id, w: Math.max(0.1, weight(e)) }));
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, x) => s + x.w, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < pool.length; idx++) {
      r -= pool[idx].w;
      if (r <= 0) break;
    }
    out.push(pool.splice(Math.min(idx, pool.length - 1), 1)[0].id);
  }
  return out;
}
