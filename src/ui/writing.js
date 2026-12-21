// Latihan menulis karakter dengan Hanzi Writer (MIT). Data goresan: hanzi-writer-data (Arphic Public License), disajikan lokal dari /strokes.

import { h, mount, toast, go } from './ui.js';
import { speak } from '../core/tts.js';
import { toMarked } from '../core/pinyin.js';
import { S, learnedWords, recordWriting, completeDay, endActivity, touch } from '../core/state.js';

const strokeUrl = (c) => new URL(`strokes/${encodeURIComponent(c)}.json`, document.baseURI).href;

/** Karakter dari kata yang sudah dipelajari (satu entri per karakter, dengan kata contoh). */
export function writableChars() {
  const map = new Map();
  for (const w of learnedWords()) {
    const chars = [...w.hanzi].filter((c) => /[\u4e00-\u9fff]/.test(c));
    chars.forEach((c, i) => {
      if (map.has(c)) return;
      // pinyin satu suku kata kalau kata berkarakter satu; kalau tidak, tampilkan kata asal
      map.set(c, { ch: c, word: w, py: w.pinyin.split(' ').length === chars.length ? w.pinyin.split(' ')[i] : null });
    });
  }
  return [...map.values()];
}

export async function writingView() {
  const chars = writableChars();
  if (!chars.length) {
    return mount(h('h1', null, 'Latihan menulis'), h('div', { class: 'card' }, 'Belum ada karakter dari unit yang sudah dipelajari.'), h('button', { class: 'big', onclick: () => go('#/practice') }, 'Kembali'));
  }
  // prioritas: yang belum pernah ditulis / paling banyak salah
  const score = (x) => (S.writing[x.ch] ? S.writing[x.ch].done * 2 - S.writing[x.ch].mistakes : -5) + Math.random();
  const queue = [...chars].sort((a, b) => score(a) - score(b)).slice(0, 10);
  const { default: HanziWriter } = await import('hanzi-writer');
  let idx = 0;

  async function step() {
    if (idx >= queue.length) {
      await completeDay('write');
      await endActivity();
      toast('Latihan menulis selesai 👏');
      return go('#/practice');
    }
    const it = queue[idx];
    const box = h('div', { id: 'write-box' });
    const msg = h('div', { class: 'muted', style: 'text-align:center;min-height:1.4em' }, 'Tulis goresan satu per satu. Salah tiga kali → petunjuk muncul.');
    const next = h('button', { class: 'primary big', hidden: true, onclick: () => { idx++; step(); } }, idx + 1 === queue.length ? 'Selesai' : 'Karakter berikutnya');
    mount(
      h('div', { class: 'row spread' }, h('h1', null, 'Latihan menulis'), h('button', { class: 'small ghost', onclick: () => go('#/practice') }, '✕ Keluar')),
      h('div', { class: 'muted' }, `${idx + 1}/${queue.length}`),
      h('div', { class: 'card', style: 'text-align:center' }, h('div', { class: 'muted' }, it.py ? `${toMarked(it.py)} · ${it.word.arti}` : `Dari kata ${it.word.hanzi} (${toMarked(it.word.pinyin)}) = ${it.word.arti}`), h('button', { class: 'play small', onclick: () => speak(it.ch) }, '🔊')),
      box,
      msg,
      h('div', { class: 'row wrap', style: 'justify-content:center;margin:8px 0' }, h('button', { onclick: () => { writer.animateCharacter(); } }, '▶ Lihat urutan'), h('button', { onclick: () => start() }, '↻ Ulangi')),
      next,
      h('button', { class: 'ghost', style: 'margin-top:8px', onclick: () => { idx++; step(); } }, 'Lewati'),
    );
    const size = Math.min(320, window.innerWidth - 48);
    const writer = HanziWriter.create(box, it.ch, {
      width: size,
      height: size,
      padding: 10,
      showOutline: true,
      showCharacter: false,
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 250,
      drawingWidth: 18,
      showHintAfterMisses: 3,
      charDataLoader: (c, onLoad, onErr) => {
        fetch(strokeUrl(c)).then((r) => (r.ok ? r.json() : Promise.reject(new Error('data goresan tidak ada')))).then(onLoad).catch(onErr);
      },
      onLoadCharDataError: () => (msg.textContent = 'Data goresan karakter ini belum tersedia (offline?).'),
    });
    function start() {
      next.hidden = true;
      msg.textContent = 'Tulis goresan satu per satu. Salah tiga kali → petunjuk muncul.';
      writer.quiz({
        onCorrectStroke: () => touch(),
        onComplete: async (s) => {
          msg.textContent = s.totalMistakes === 0 ? '✓ Sempurna!' : `✓ Selesai (${s.totalMistakes} salah)`;
          next.hidden = false;
          await recordWriting(it.ch, s.totalMistakes);
        },
      });
    }
    start();
  }
  step();
}
