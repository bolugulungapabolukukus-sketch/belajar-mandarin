// Menggabungkan konten unit (JSON) dengan jadwal blok. Blok baru (HSK 3.0 level 1/2/…) cukup menambah file JSON.

import curriculum from '../data/curriculum.json';
import pinyin from '../data/pinyin.json';
import hsk1Words from '../data/vocab/hsk30-l1.json';
import hsk1Units from '../data/hsk30-l1-units.json';
import hsk2Words from '../data/vocab/hsk30-l2.json';
import hsk2Units from '../data/hsk30-l2-units.json';
import { isoToDay } from './streak.js';

/** Unit kosakata dari file kata (vocab/*.json) + pengelompokan unit (*-units.json). Mengganti file = mengganti daftar. */
export function vocabUnits(words, spec, extraLex = []) {
  const byHz = new Map(words.map((w) => [w.hanzi, w]));
  return spec.units.map((u) => ({
    id: u.id,
    kind: 'vocab',
    title: u.title,
    minutes: u.minutes,
    intro: [`${u.words.length} kata baru. Baca pinyin, dengarkan, tebak artinya, lalu lanjut ke latihan.`],
    tips: u.notes,
    words: u.words.map((h) => {
      if (!byHz.has(h)) throw new Error(`Kata ${h} tidak ada di daftar kosakata`);
      return byHz.get(h);
    }),
    examples: u.examples,
    pool: words,
    lex: [...words, ...extraLex].map((w) => w.hanzi),
  }));
}

const SOURCES = { pinyin: pinyin.units, hsk1: vocabUnits(hsk1Words, hsk1Units), hsk2: vocabUnits(hsk2Words, hsk2Units, hsk1Words) };

export const roadmap = curriculum.roadmap;
export const defaultStart = curriculum.startDate;

/** Blok dengan tanggal absolut (nomor hari) berdasarkan tanggal mulai pengguna. */
export function getBlocks(startISO = curriculum.startDate) {
  const start = isoToDay(startISO);
  return curriculum.blocks.map((b) => ({
    ...b,
    start: start + b.startOffset,
    end: start + b.endOffset,
    units: (SOURCES[b.source] || []).map((u) => ({ ...u, blockId: b.id })),
  }));
}

export function activeUnits(blocks) {
  return blocks.filter((b) => b.available).flatMap((b) => b.units);
}

export function planEnd(startISO = curriculum.startDate) {
  return isoToDay(curriculum.endDate) + (isoToDay(startISO) - isoToDay(curriculum.startDate));
}
