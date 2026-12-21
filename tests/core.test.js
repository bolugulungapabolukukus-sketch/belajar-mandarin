import { describe, it, expect } from 'vitest';
import { normalize, checkPinyin, toMarked, toNumbered, markVariants } from '../src/core/pinyin.js';
import * as fsrs from '../src/core/fsrs.js';
import * as mastery from '../src/core/mastery.js';
import * as streak from '../src/core/streak.js';
import * as sched from '../src/core/scheduler.js';
import * as errors from '../src/core/errors.js';
import { validateBackup } from '../src/core/db.js';

describe('pinyin', () => {
  it('menempatkan tanda nada dengan benar', () => {
    expect(toMarked('hao3')).toBe('hǎo');
    expect(toMarked('liu2')).toBe('liú');
    expect(toMarked('gui4')).toBe('guì');
    expect(toMarked('dou1')).toBe('dōu');
    expect(toMarked('nü3')).toBe('nǚ');
    expect(toMarked('ma5')).toBe('ma');
    expect(toMarked('ni3 hao3')).toBe('nǐ hǎo');
  });
  it('menormalkan berbagai cara mengetik', () => {
    expect(normalize('nǐ hǎo')).toBe('ni3 hao3');
    expect(normalize('ni3hao3')).toBe('ni3 hao3');
    expect(normalize('NI3 HAO3')).toBe('ni3 hao3');
    expect(normalize('nv3')).toBe('nü3');
    expect(normalize('nu:3')).toBe('nü3');
    expect(normalize('ma')).toBe('ma5');
    expect(normalize('ma0')).toBe('ma5');
    expect(normalize('bàba')).toBe('ba4 ba5');
    expect(normalize('fànguǎn')).toBe('fan4 guan3');
    expect(normalize('xīngqī')).toBe('xing1 qi1');
  });
  it('checkPinyin membedakan nada dan menerima alternatif', () => {
    expect(checkPinyin('ba4', ['ba4'])).toBe(true);
    expect(checkPinyin('ba', ['ba4'])).toBe(false); // lupa nada = salah
    expect(checkPinyin('ba1', ['ba4'])).toBe(false);
    expect(checkPinyin('nv3', ['nü3'])).toBe(true);
    expect(checkPinyin('', ['ba4'])).toBe(false);
    expect(checkPinyin('yi2 ge5', ['yi2 ge4', 'yi2 ge5'])).toBe(true);
  });
  it('toNumbered kebalikan toMarked', () => {
    expect(toNumbered('nǐ hǎo')).toBe('ni3 hao3');
    expect(toNumbered(toMarked('liu2'))).toBe('liu2');
  });
  it('markVariants menyertakan jawaban benar dan pengecoh', () => {
    const v = markVariants('liu2');
    expect(v).toContain('liú');
    expect(v).toContain('lǐu'.replace('ǐ', 'í'));
    expect(v.length).toBe(2);
  });
});

describe('FSRS', () => {
  const today = 1000;
  it('interval = stabilitas pada retensi 90%', () => {
    expect(fsrs.nextInterval(10)).toBe(10);
    expect(fsrs.nextInterval(0.3)).toBe(1);
    expect(fsrs.retrievability(10, 10)).toBeCloseTo(0.9, 5);
  });
  it('kartu baru: Bagus -> ~4 hari, Mudah -> ~14 hari, Lagi -> hari ini', () => {
    const c = fsrs.newCard('x', 'u', today);
    expect(fsrs.review(c, 3, today).due).toBe(today + 4);
    expect(fsrs.review(c, 4, today).due).toBe(today + 14);
    const again = fsrs.review(c, 1, today);
    expect(again.due).toBe(today);
    expect(again.state).toBe('relearn');
  });
  it('review benar berturut-turut memperpanjang interval', () => {
    let c = fsrs.review(fsrs.newCard('x', 'u', today), 3, today);
    let prev = c.stability;
    let day = c.due;
    for (let i = 0; i < 5; i++) {
      c = fsrs.review(c, 3, day);
      expect(c.stability).toBeGreaterThan(prev);
      expect(c.due).toBeGreaterThan(day);
      prev = c.stability;
      day = c.due;
    }
  });
  it('lupa (Lagi) menurunkan stabilitas dan menambah lapses', () => {
    let c = fsrs.review(fsrs.newCard('x', 'u', today), 3, today);
    c = fsrs.review(c, 3, c.due);
    const before = c.stability;
    const f = fsrs.review(c, 1, c.due + 3);
    expect(f.stability).toBeLessThan(before);
    expect(f.lapses).toBe(1);
    expect(f.due).toBe(c.due + 3);
  });
  it('Ragu < Bagus < Mudah dan batas interval kelemahan dihormati', () => {
    let c = fsrs.review(fsrs.newCard('x', 'u', today), 3, today);
    const day = c.due;
    const h = fsrs.review(c, 2, day).stability;
    const g = fsrs.review(c, 3, day).stability;
    const e = fsrs.review(c, 4, day).stability;
    expect(h).toBeLessThan(g);
    expect(g).toBeLessThan(e);
    expect(fsrs.review(c, 4, day, { maxInterval: 3 }).due).toBe(day + 3);
  });
  it('rating tidak valid ditolak', () => {
    expect(() => fsrs.review(fsrs.newCard('x', 'u', today), 5, today)).toThrow();
  });
  it('kesulitan tetap di rentang 1..10', () => {
    let c = fsrs.review(fsrs.newCard('x', 'u', today), 1, today);
    for (let i = 0; i < 30; i++) c = fsrs.review(c, 1, c.due);
    expect(c.difficulty).toBeLessThanOrEqual(10);
    expect(c.difficulty).toBeGreaterThanOrEqual(1);
  });
});

describe('mastery gate', () => {
  const units = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('lulus tepat di 85%', () => {
    expect(mastery.passed(17, 20)).toBe(true);
    expect(mastery.passed(16, 20)).toBe(false);
    expect(mastery.passed(13, 15)).toBe(true);
    expect(mastery.passed(12, 15)).toBe(false);
    expect(mastery.passed(0, 0)).toBe(false);
    expect(mastery.minCorrect(15)).toBe(13);
    expect(mastery.minCorrect(20)).toBe(17);
  });
  it('unit berikutnya terkunci sampai kuis sebelumnya >= 85%', () => {
    let st = mastery.unitStates(units, {});
    expect(st.a.unlocked).toBe(true);
    expect(st.b.unlocked).toBe(false);
    st = mastery.unitStates(units, { a: { best: 0.8 } });
    expect(st.b.unlocked).toBe(false);
    st = mastery.unitStates(units, { a: { best: 0.9 } });
    expect(st.b.unlocked).toBe(true);
    expect(st.c.unlocked).toBe(false);
    expect(mastery.nextUnit(units, st).id).toBe('b');
  });
  it('tidak bisa melompati unit', () => {
    const st = mastery.unitStates(units, { b: { best: 1 } });
    expect(st.b.unlocked).toBe(false);
    expect(st.c.unlocked).toBe(false);
  });
});

describe('streak + freeze', () => {
  const d0 = 20000; // hari sembarang
  const monday = Math.ceil((d0 + 3) / 7) * 7 - 3; // hari pertama sebuah minggu
  it('naik 1 per hari belajar, idempoten dalam sehari', () => {
    let s = streak.markStudied(streak.newStreak(), monday);
    s = streak.markStudied(s, monday);
    expect(s.count).toBe(1);
    s = streak.markStudied(s, monday + 1);
    expect(s.count).toBe(2);
  });
  it('satu hari bolos ditutup freeze, streak aman', () => {
    let s = streak.markStudied(streak.newStreak(), monday);
    s = streak.markStudied(s, monday + 2);
    expect(s.count).toBe(2);
    expect(streak.freezesLeft(s, monday + 2)).toBe(1);
  });
  it('maks 2 freeze per minggu, bolos ke-3 memutus streak', () => {
    let s = streak.markStudied(streak.newStreak(), monday);
    s = streak.reconcile(s, monday + 4); // bolos hari 1,2,3 -> 2 freeze, ke-3 putus
    expect(s.count).toBe(0);
    s = streak.markStudied(streak.newStreak(), monday);
    s = streak.reconcile(s, monday + 3); // bolos hari 1,2 = 2 freeze
    expect(s.count).toBe(1);
    expect(streak.freezesLeft(s, monday + 2)).toBe(0);
  });
  it('jatah freeze reset di minggu baru', () => {
    let s = streak.markStudied(streak.newStreak(), monday + 5);
    s = streak.markStudied(s, monday + 8); // bolos 6,7 (hari 6 masih minggu lama), freeze terpakai
    expect(s.count).toBe(2);
    expect(streak.freezesLeft(s, monday + 8)).toBeGreaterThanOrEqual(1);
  });
  it('konversi tanggal', () => {
    expect(streak.dayToISO(streak.isoToDay('2026-12-28'))).toBe('2026-12-28');
    expect((streak.isoToDay('2026-12-28') + 3) % 7).toBe(0); // Senin = awal minggu
  });
});

describe('scheduler', () => {
  const mk = (id, start, end, n) => ({ id, start, end, units: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}` })) });
  it('distribute menyebar merata', () => {
    expect(sched.distribute(10, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(sched.distribute(4, 2)).toEqual([0, 0, 1, 1]);
    expect(sched.distribute(0, 5)).toEqual([]);
  });
  it('baseline mengikuti rentang tanggal blok', () => {
    const b = sched.buildBaseline([mk('p', 100, 109, 10)]);
    expect(b[0].date).toBe(100);
    expect(b[9].date).toBe(109);
  });
  it('reschedule membagi rata sisa unit, tidak menumpuk di satu hari', () => {
    const blocks = [mk('p', 100, 109, 10)];
    // hari 105, baru 2 unit lulus; sisa 8 unit untuk 5 hari (105..109) => 2 unit/hari maks
    const r = sched.reschedule(blocks, ['p0', 'p1'], 105);
    const perDay = {};
    r.items.forEach((x) => (perDay[x.date] = (perDay[x.date] || 0) + 1));
    expect(Math.max(...Object.values(perDay))).toBeLessThanOrEqual(2);
    expect(r.lateUnits).toBe(0);
    expect(Math.max(...r.items.map((x) => x.date))).toBeLessThanOrEqual(109);
    expect(r.items.length).toBe(8);
  });
  it('reschedule menandai terlambat bila tidak muat', () => {
    const blocks = [mk('p', 100, 109, 10)];
    const r = sched.reschedule(blocks, [], 108); // 10 unit, 2 hari x 2 = 4 muat
    expect(r.lateUnits).toBe(6);
    expect(r.items.filter((x) => x.late).length).toBe(6);
  });
  it('keterlambatan memampatkan blok berikutnya secara merata', () => {
    const blocks = [mk('a', 100, 104, 5), mk('b', 105, 114, 10)];
    const r = sched.reschedule(blocks, [], 103, { maxPerDay: 2 });
    const b = r.items.filter((x) => x.blockId === 'b');
    expect(b.length).toBe(10);
    expect(Math.max(...b.map((x) => x.date))).toBeLessThanOrEqual(114);
  });
  it('status vs target: sesuai, tertinggal, lebih cepat', () => {
    const base = sched.buildBaseline([mk('p', 100, 109, 10)]);
    expect(sched.progressStatus(base, [], 100).state).toBe('on_track');
    expect(sched.progressStatus(base, ['p0'], 101).state).toBe('on_track');
    const behind = sched.progressStatus(base, ['p0'], 104);
    expect(behind).toEqual({ state: 'behind', days: 3 });
    const ahead = sched.progressStatus(base, ['p0', 'p1', 'p2', 'p3'], 101);
    expect(ahead).toEqual({ state: 'ahead', days: 3 });
    expect(sched.progressStatus(base, base.map((x) => x.unitId), 105).state).toBe('done');
  });
  it('kuota unit baru dibatasi', () => {
    const plan = [{ date: 5 }, { date: 5 }, { date: 5 }, { date: 9 }];
    expect(sched.newUnitQuota(plan, 5, 2)).toBe(2);
    expect(sched.newUnitQuota(plan, 1, 2)).toBe(1);
  });
  it('pickReviews: hanya yang jatuh tempo, mode sibuk dibatasi 15 menit, paling mendesak dulu', () => {
    const today = 500;
    const cards = [];
    for (let i = 0; i < 200; i++) cards.push({ id: 'c' + i, state: 'review', stability: 5, lastDay: today - 10 - (i % 20), due: today - (i % 5) });
    cards.push({ id: 'future', state: 'review', stability: 5, lastDay: today, due: today + 3 });
    const normal = sched.pickReviews(cards, today);
    expect(normal.find((c) => c.id === 'future')).toBeUndefined();
    expect(normal.length).toBe(80);
    const busy = sched.pickReviews(cards, today, { mode: 'busy', minutes: 15 });
    expect(busy.length).toBe(Math.floor((15 * 60) / sched.SEC_PER_REVIEW));
    expect(sched.estimateMinutes({ reviews: busy.length }).total).toBeLessThanOrEqual(15);
    // paling mendesak = retrievability terendah di depan
    const u = busy.map((c) => fsrs.urgency(c, today));
    expect([...u].sort((a, b) => a - b)).toEqual(u);
  });
  it('kartu kelemahan didahulukan pada urgensi yang sama', () => {
    const today = 50;
    const a = { id: 'a', state: 'review', stability: 5, lastDay: 40, due: 49 };
    const b = { ...a, id: 'b' };
    expect(sched.pickReviews([a, b], today, { weakIds: ['b'] })[0].id).toBe('b');
  });
  it('estimateMinutes menjumlahkan komponen', () => {
    const e = sched.estimateMinutes({ reviews: 30, quiz: 12, lessonMinutes: 10, practice: 20 });
    expect(e.total).toBe(e.review + e.quiz + e.lesson + e.practice || e.total);
    expect(e.total).toBeGreaterThan(20);
  });
  it('interleave mencampur sumber secara bergantian', () => {
    const out = sched.interleave([['a1', 'a2', 'a3'], ['b1', 'b2', 'b3']], () => 0.5);
    expect(out.length).toBe(6);
    expect(out[0][0]).not.toBe(out[1][0]);
  });
});

describe('error log', () => {
  it('salah mengaktifkan, benar 3x berturut-turut membersihkan', () => {
    let e = errors.recordAnswer(null, 'c', false);
    expect(e.active).toBe(true);
    e = errors.recordAnswer(e, 'c', true);
    e = errors.recordAnswer(e, 'c', true);
    expect(e.active).toBe(true);
    e = errors.recordAnswer(e, 'c', true);
    expect(e.active).toBe(false);
  });
  it('salah lagi mereset hitungan benar', () => {
    let e = errors.recordAnswer(null, 'c', false);
    e = errors.recordAnswer(e, 'c', true);
    e = errors.recordAnswer(e, 'c', false);
    expect(e.streak).toBe(0);
    expect(e.wrong).toBe(2);
  });
  it('sampleWeak hanya memilih yang aktif tanpa duplikat', () => {
    const list = [
      { id: 'a', wrong: 3, streak: 0, active: true },
      { id: 'b', wrong: 1, streak: 0, active: true },
      { id: 'c', wrong: 5, streak: 3, active: false },
    ];
    const s = errors.sampleWeak(list, 5);
    expect(s.sort()).toEqual(['a', 'b']);
  });
});

describe('backup', () => {
  it('validateBackup menolak file salah dan menerima yang benar', () => {
    expect(validateBackup(null)).toBeTruthy();
    expect(validateBackup({ app: 'lain' })).toBeTruthy();
    const good = { app: 'belajar-mandarin', version: 1, data: { kv: [], cards: [], errors: [], quiz: [], days: [], reviews: [] } };
    expect(validateBackup(good)).toBeNull();
    expect(validateBackup({ ...good, version: 99 })).toBeTruthy();
    expect(validateBackup({ ...good, data: { kv: [] } })).toBeTruthy();
  });
});
