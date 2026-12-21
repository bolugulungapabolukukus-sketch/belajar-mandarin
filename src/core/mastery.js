// Mastery gate: unit berikutnya terbuka hanya jika kuis unit sebelumnya >= 85%.

export const PASS_THRESHOLD = 0.85;

export function scoreOf(correct, total) {
  return total > 0 ? correct / total : 0;
}

/** Lulus jika skor >= 85% (dibandingkan dengan toleransi floating point). */
export function passed(correct, total, threshold = PASS_THRESHOLD) {
  return total > 0 && correct / total + 1e-9 >= threshold;
}

/** Jumlah jawaban benar minimum agar lulus untuk total soal tertentu. */
export function minCorrect(total, threshold = PASS_THRESHOLD) {
  return Math.ceil(total * threshold - 1e-9);
}

/**
 * Status tiap unit. `quiz` = { [unitId]: { best, total, correct } }.
 * Urutan `units` menentukan prasyarat: unit i terbuka jika unit i-1 lulus.
 */
export function unitStates(units, quiz, learned = {}, threshold = PASS_THRESHOLD) {
  const states = {};
  let prevMastered = true;
  for (const u of units) {
    const q = quiz[u.id];
    const mastered = !!q && q.best + 1e-9 >= threshold;
    states[u.id] = {
      unlocked: prevMastered,
      mastered,
      learned: !!learned[u.id],
      best: q ? q.best : null,
    };
    prevMastered = prevMastered && mastered; // rantai: semua unit sebelumnya harus lulus
  }
  return states;
}

export function isUnlocked(unitId, units, quiz, threshold = PASS_THRESHOLD) {
  const st = unitStates(units, quiz, {}, threshold)[unitId];
  return !!st && st.unlocked;
}

/** Unit berikutnya yang harus dipelajari: terbuka, belum lulus. */
export function nextUnit(units, states) {
  return units.find((u) => states[u.id].unlocked && !states[u.id].mastered) || null;
}
