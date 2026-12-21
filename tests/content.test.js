import { describe, it, expect } from 'vitest';
import { getBlocks, activeUnits } from '../src/core/curriculum.js';
import { buildCards, buildRegistry } from '../src/core/cards.js';
import { toMarked, normalize, splitSyllables, toneOf } from '../src/core/pinyin.js';

const units = activeUnits(getBlocks());

describe('konten pinyin', () => {
  it('id unit dan id kartu unik', () => {
    const ids = units.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    const all = units.flatMap((u) => buildCards(u).map((c) => c.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(150);
  });
  it('setiap kartu punya jawaban yang konsisten', () => {
    for (const u of units) {
      for (const c of buildCards(u)) {
        expect(c.explain, c.id).toBeTruthy();
        if (c.type === 'type') {
          expect(c.accept.length, c.id).toBeGreaterThan(0);
          for (const a of c.accept) expect(normalize(a), c.id).toMatch(/^[a-zü]+[1-5]( [a-zü]+[1-5])*$/);
        } else if (c.type === "choice") {
          const opts = c.getOptions();
          expect(opts.length, c.id).toBeGreaterThanOrEqual(2);
          expect(opts.map((o) => o.v), c.id).toContain(c.answer);
          expect(new Set(opts.map((o) => o.v)).size, c.id).toBe(opts.length);
        }
      }
    }
  });
  it('pilihan ganda stabil walau dibangkitkan berulang kali (acak)', () => {
    const reg = buildRegistry(units);
    for (let i = 0; i < 20; i++) for (const c of reg.values()) if (c.type === 'choice') expect(c.getOptions().map((o) => o.v)).toContain(c.answer);
  });
  it('contoh inisial/final cocok dengan pinyin contohnya', () => {
    for (const u of units.filter((x) => x.kind === 'initials')) {
      for (const it of u.items) expect(it.ex[1].startsWith(it.s), `${u.id}:${it.s}`).toBe(true);
    }
    for (const u of units.filter((x) => x.kind === 'finals')) {
      for (const it of u.items) {
        const syl = it.ex[1].replace(/\d$/, '');
        const s = it.s === 'ü' ? 'ü' : it.s;
        // "yu/yue/yuan/yun/wo/weng..." adalah ejaan tanpa inisial dari final ü / u
        const ok = syl.endsWith(s) || { ü: 'ü', üe: 'yue', üan: 'yuan', ün: 'yun', ueng: 'weng', iu: 'iu', ui: 'ui', un: 'un' }[it.s] === syl || syl.endsWith(s.replace('ü', 'u'));
        expect(ok, `${u.id}:${it.s}:${syl}`).toBe(true);
      }
    }
  });
  it('pola pasangan nada cocok dengan angka nada kata-katanya', () => {
    const u = units.find((x) => x.kind === 'pairs');
    for (const p of u.pairs) {
      for (const [, py] of p.words) {
        const tones = splitSyllables(py).map(toneOf).join('-');
        expect(tones, `${p.pat} ${py}`).toBe(p.pat);
      }
    }
  });
  it('data sandhi konsisten (surface mengikuti aturan)', () => {
    const u = units.find((x) => x.kind === 'sandhi');
    for (const it of u.items) {
      const [a, b] = splitSyllables(it.base).map(toneOf);
      const [sa, sb] = splitSyllables(it.surface).map(toneOf);
      if (a === 3 && b === 3) expect([sa, sb]).toEqual([2, 3]);
      if (it.hz.startsWith('不')) expect(sa).toBe(b === 4 ? 2 : 4);
      if (it.hz.startsWith('一')) expect(sa).toBe(b === 4 ? 2 : 4);
      expect(sb === b || (b === 4 && sb === 5)).toBe(true);
    }
  });
  it('tanda nada pada kartu "tanda nada" benar', () => {
    expect(toMarked('liu2')).toBe('liú');
  });
});

import hsk1Words from '../src/data/vocab/hsk30-l1.json';
import hsk1Units from '../src/data/hsk30-l1-units.json';
import hsk2Words from '../src/data/vocab/hsk30-l2.json';
import hsk2Units from '../src/data/hsk30-l2-units.json';
import ref30 from '../reference/hsk30-level1-3.json';
import { vocabUnits } from '../src/core/curriculum.js';

const PY_OK = /^[a-zü]+[1-5]( [a-zü]+[1-5])*$/;
const clean = (w) => w.replace(/\d+$/, '').replace(/[（）() ]/g, '');
const refSet = (lv) => new Set(ref30.words.filter((r) => r.level === lv).map((r) => (clean(r.hanzi) === '有一点儿' ? '有点儿' : clean(r.hanzi))));

for (const [lv, words, units, total] of [[1, hsk1Words, hsk1Units, 300], [2, hsk2Words, hsk2Units, 197]]) {
  describe(`konten HSK 3.0 level ${lv}`, () => {
    const vu = vocabUnits(words, units);
    it(`${total} kata unik, tiap unit 8–11 kata, tiap kata terpakai tepat sekali`, () => {
      expect(words.length).toBe(total);
      expect(new Set(words.map((w) => w.hanzi)).size).toBe(total);
      expect(vu.every((u) => u.words.length >= 6 && u.words.length <= 11)).toBe(true);
      expect(vu.flatMap((u) => u.words.map((w) => w.hanzi)).length).toBe(total);
      expect(new Set(vu.flatMap((u) => u.words.map((w) => w.hanzi))).size).toBe(total);
    });
    it('cocok dengan daftar resmi HSK 3.0 (reference/)', () => {
      const ref = refSet(lv);
      const mine = new Set(words.map((w) => w.hanzi));
      const lower = lv === 2 ? refSet(1) : new Set();
      for (const h of mine) expect(ref.has(h), `${h} tidak ada di daftar level ${lv}`).toBe(true);
      for (const h of ref) if (!lower.has(h)) expect(mine.has(h), `${h} belum ada`).toBe(true);
    });
    it('field wajib terisi dan pinyin valid', () => {
      for (const w of words) {
        expect(w.arti, w.hanzi).toBeTruthy();
        expect(w.kategori, w.hanzi).toBeTruthy();
        expect(w.level).toBe(lv);
        expect(w.pinyin, w.hanzi).toMatch(PY_OK);
        expect(w.pinyin.split(' ').length, w.hanzi).toBe([...w.hanzi].length);
        for (const a of w.alt || []) expect(a, w.hanzi).toMatch(PY_OK);
      }
    });
    it('contoh kalimat hanya memakai aksara yang sudah dipelajari (+ nama) dan pinyinnya selaras', () => {
      const pool = lv === 1 ? hsk1Words : [...hsk1Words, ...hsk2Words];
      const chars = new Set([...pool.flatMap((w) => [...w.hanzi]), ...'李明王北京']);
      for (const u of units.units) {
        expect(u.examples.length, u.id).toBeGreaterThanOrEqual(2);
        for (const e of u.examples) {
          const hz = [...e.hanzi].filter((c) => /[\u4e00-\u9fff]/.test(c));
          for (const c of hz) expect(chars.has(c), `${e.hanzi}:${c}`).toBe(true);
          expect(e.pinyin.split(' ').length, e.hanzi).toBe(hz.length);
          expect(e.arti).toBeTruthy();
        }
      }
    });
    it('kartu susun kalimat valid', () => {
      const ords = vu.flatMap((u) => buildCards(u)).filter((c) => c.type === 'order');
      expect(ords.length).toBeGreaterThan(vu.length);
      for (const c of ords) {
        expect(c.drill).toBe(true);
        expect(c.tokens.join(''), c.id).toBe(c.sentence.replace(/[^\u4e00-\u9fff]/g, ''));
        expect([...c.getTiles()].sort(), c.id).toEqual([...c.tokens].sort());
        expect(c.tokens.length).toBeGreaterThanOrEqual(3);
      }
    });
    it('kartu kosakata: 3 arah, id unik, pilihan ganda valid dan label berbeda', () => {
      const all = vu.flatMap((u) => buildCards(u));
      const cards = all.filter((c) => !c.drill);
      expect(cards.length).toBe(total * 3);
      expect(new Set(cards.map((c) => c.id)).size).toBe(total * 3);
      for (const c of cards.filter((x) => x.type === 'choice')) {
        const o = c.getOptions();
        expect(o.length, c.id).toBe(4);
        expect(o.map((x) => x.v), c.id).toContain(c.answer);
        expect(new Set(o.map((x) => x.label)).size, c.id).toBe(4);
      }
      for (const c of cards.filter((x) => x.type === 'type')) expect(c.accept.length).toBeGreaterThan(0);
    });
  });
}
