// Pemutar kartu: pilihan ganda dan ketik pinyin (angka nada). Dipakai sesi harian, kuis, dan latihan bebas.

import { h, mount, go } from './ui.js';
import { speak } from '../core/tts.js';
import { checkPinyin, toMarked } from '../core/pinyin.js';
import { touch } from '../core/state.js';

function audioBtn(text) {
  if (!text) return null;
  return h(
    'div',
    { class: 'row', style: 'justify-content:center;gap:12px' },
    h('button', { class: 'play', 'aria-label': 'Putar suara', onclick: () => speak(text) }, '🔊'),
    h('button', { class: 'play small', 'aria-label': 'Putar pelan', onclick: () => speak(text, { rate: 0.5 }) }, '🐢 pelan'),
  );
}

function promptView(def) {
  const p = def.prompt;
  return h(
    'div',
    { class: 'prompt' },
    h('div', { class: 'label' }, p.label),
    p.hanzi && h('div', { class: 'big-hz' }, p.hanzi),
    p.text && h('div', { class: 'big-text' }, p.text),
    audioBtn(p.audio),
  );
}

function answerLabel(def) {
  if (def.type === 'order') return def.sentence;
  if (def.type === 'type') return `${toMarked(def.answer)}  (${def.answer})`;
  const o = def.getOptions().find((x) => x.v === def.answer);
  return o ? o.label : def.answer;
}

/**
 * Tampilkan satu kartu. onDone({correct, rating}) dipanggil setelah pengguna menekan Lanjut.
 * srs=true: jawaban benar diberi pilihan Ragu-ragu / Lanjut / Mudah (rating 2/3/4).
 */
export function cardView(def, { srs = false, onDone }) {
  const root = h('div', { 'data-card-id': def.id });
  const body = h('div', { class: 'card' });
  const fb = h('div');
  root.append(body, fb);
  body.append(promptView(def));
  if (def.prompt.audio) setTimeout(() => speak(def.prompt.audio), 150);

  let answered = false;
  function finish(correct, userValue) {
    if (answered) return;
    answered = true;
    touch();
    const shown = h('div', { class: `fb ${correct ? 'right' : 'wrong'}` });
    shown.append(h('div', { class: 'verdict' }, correct ? '✓ Benar!' : '✗ Belum tepat'));
    if (!correct) shown.append(h('div', null, 'Jawaban: ', h('b', null, answerLabel(def))));
    shown.append(h('div', { class: 'muted', style: 'margin-top:4px' }, def.explain));
    const audio = def.prompt.audio || def.prompt.hanzi || def.sentence;
    if (audio) shown.append(h('div', { style: 'margin-top:6px' }, h('button', { class: 'play small', onclick: () => speak(audio) }, '🔊 Dengar lagi')));
    if (srs && correct) {
      shown.append(
        h(
          'div',
          { class: 'rate' },
          h('button', { onclick: () => onDone({ correct, rating: 2 }) }, 'Ragu-ragu'),
          h('button', { class: 'primary', onclick: () => onDone({ correct, rating: 3 }) }, 'Lanjut'),
          h('button', { onclick: () => onDone({ correct, rating: 4 }) }, 'Mudah'),
        ),
      );
    } else {
      shown.append(h('button', { class: 'primary big', style: 'margin-top:10px', onclick: () => onDone({ correct, rating: correct ? 3 : 1 }) }, 'Lanjut'));
    }
    fb.replaceChildren(shown);
    shown.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return userValue;
  }

  if (def.type === 'choice') {
    const grid = h('div', { class: 'opts' });
    for (const o of def.getOptions()) {
      const b = h('button', { 'data-v': o.v }, o.label);
      b.addEventListener('click', () => {
        if (answered) return;
        const ok = o.v === def.answer;
        b.classList.add(ok ? 'right' : 'wrong');
        if (!ok) grid.querySelector(`[data-v="${CSS.escape(def.answer)}"]`)?.classList.add('right');
        grid.querySelectorAll('button').forEach((x) => (x.disabled = true));
        finish(ok, o.v);
      });
      grid.append(b);
    }
    body.append(grid);
  } else if (def.type === 'order') {
    const chosen = [];
    const line = h('div', { class: 'order-line', 'aria-label': 'Kalimatmu' });
    const bank = h('div', { class: 'order-bank' });
    const tiles = def.getTiles().map((t, i) => ({ t, i, btn: null }));
    const check = h('button', { class: 'primary big', disabled: true, onclick: submit }, 'Periksa');
    const redraw = () => {
      line.replaceChildren(...chosen.map((x) => h('button', { class: 'tile', disabled: answered, onclick: () => { chosen.splice(chosen.indexOf(x), 1); redraw(); } }, x.t)));
      if (!chosen.length) line.append(h('span', { class: 'muted' }, 'Ketuk kata di bawah sesuai urutan'));
      for (const x of tiles) x.btn.hidden = chosen.includes(x);
      check.disabled = answered || chosen.length !== tiles.length;
    };
    for (const x of tiles) {
      x.btn = h('button', { class: 'tile', disabled: false, onclick: () => { if (!answered) { chosen.push(x); redraw(); } } }, x.t);
      bank.append(x.btn);
    }
    function submit() {
      if (answered) return;
      const ok = chosen.map((x) => x.t).join(' ') === def.answer;
      line.classList.add(ok ? 'right' : 'wrong');
      bank.querySelectorAll('button').forEach((b) => (b.disabled = true));
      check.disabled = true;
      finish(ok, chosen.map((x) => x.t).join(' '));
    }
    body.append(line, bank, check);
    redraw();
  } else {
    const input = h('input', {
      class: 'answer',
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'none',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': 'Jawaban pinyin dengan angka nada',
      placeholder: 'mis. ni3 hao3',
    });
    const check = h('button', { class: 'primary big', onclick: submit }, 'Periksa');
    function submit() {
      if (answered || !input.value.trim()) return;
      const ok = checkPinyin(input.value, def.accept);
      input.classList.add(ok ? 'right' : 'wrong');
      input.disabled = true;
      check.disabled = true;
      finish(ok, input.value);
    }
    input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    const keys = h(
      'div',
      { class: 'keys' },
      ['1', '2', '3', '4', '5', 'ü'].map((k) =>
        h(
          'button',
          {
            type: 'button',
            'aria-label': k === 'ü' ? 'huruf ü' : `nada ${k}`,
            onpointerdown: (e) => e.preventDefault(), // jaga keyboard tetap terbuka
            onclick: () => {
              if (answered) return;
              input.value += k;
              input.focus();
            },
          },
          k,
        ),
      ),
    );
    body.append(input, keys, check);
    setTimeout(() => input.focus({ preventScroll: true }), 200);
  }
  return root;
}

/**
 * Putar daftar kartu berurutan dengan bar progres.
 * opts: { label, srs, requeueWrong, onAnswer(def, correct, rating, isRepeat), isGraded(def) }
 * Mengembalikan results [{def, correct}] (hanya jawaban pertama per kartu).
 */
export function playCards(defs, opts = {}) {
  const { label = '', srs = false, requeueWrong = false, onAnswer } = opts;
  return new Promise((resolve) => {
    const queue = defs.map((d) => ({ def: d, repeat: false }));
    const total = defs.length;
    const results = [];
    let done = 0;

    function next() {
      if (!queue.length) return resolve(results);
      const { def, repeat } = queue.shift();
      const wrapper = h('div');
      const head = h(
        'div',
        { style: 'margin-bottom:6px' },
        h('div', { class: 'row spread muted' }, h('span', null, label), h('span', null, `${Math.min(done + 1, total)}/${total}`), h('button', { class: 'small ghost', 'aria-label': 'Keluar dari sesi', onclick: () => go('#/') }, '✕ Keluar')),
        h('div', { class: 'bar' }, h('i', { style: `width:${(done / total) * 100}%` })),
      );
      const view = cardView(def, {
        srs: srs && !repeat,
        onDone: async ({ correct, rating }) => {
          if (onAnswer) await onAnswer(def, correct, repeat ? null : rating, repeat);
          if (!repeat) {
            results.push({ def, correct });
            done += 1;
          }
          if (!correct && requeueWrong && !repeat) {
            const pos = Math.min(queue.length, 3);
            queue.splice(pos, 0, { def, repeat: true });
          }
          next();
        },
      });
      wrapper.append(head, view);
      mount(wrapper);
    }
    next();
  });
}
