// Pembuat kartu: kartu dibangun dari konten unit (JSON), bukan disimpan. Yang disimpan di database
// hanya status SRS per id kartu, jadi konten bisa diperbarui tanpa kehilangan progres.
//
// Definisi kartu:
// { id, unitId, type: 'choice' | 'type', dir, prompt: {label, hanzi?, text?, audio?},
//   answer, accept?, getOptions?(), explain }

import { toMarked, markVariants, normalize, toneOf } from './pinyin.js';

export const shuffle = (arr, rng = Math.random) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const opt = (v, label = v) => ({ v, label });

function pickDistractors(pool, correct, n, prefer = [], rng = Math.random) {
  const first = prefer.filter((x) => x !== correct && pool.includes(x));
  const rest = shuffle(pool.filter((x) => x !== correct && !first.includes(x)), rng);
  return [...first, ...rest].slice(0, n);
}

function choiceFromPool(pool, correct, prefer = [], n = 3) {
  return () => shuffle([correct, ...pickDistractors(pool, correct, n, prefer)]).map((x) => opt(x));
}

function typeCard(id, unitId, dir, prompt, answerPy, explain) {
  return { id, unitId, type: 'type', dir, prompt, answer: answerPy, accept: [answerPy], explain };
}

function fmt(hz, py) {
  return `${hz} = ${toMarked(py)}`;
}

function buildTones(u) {
  const out = [];
  for (const set of u.sets.filter((s) => u.srsSets.includes(s.base))) {
    for (const [hz, py] of set.items) {
      const tone = toneOf(py);
      out.push({
        id: `${u.id}:${py}:hear`,
        unitId: u.id,
        type: 'choice',
        dir: 'hear→nada',
        prompt: { label: 'Dengarkan. Nada berapa?', audio: hz, big: '🔊' },
        answer: String(tone),
        getOptions: () => [1, 2, 3, 4].map((n) => opt(String(n), `Nada ${n}`)),
        explain: fmt(hz, py),
      });
    }
  }
  for (const t of u.tones) {
    out.push(
      typeCard(`${u.id}:${t.ex[1]}:type`, u.id, 'hanzi→pinyin', { label: 'Ketik pinyin dengan angka nada (nada netral = 5)', hanzi: t.ex[0] }, t.ex[1], fmt(t.ex[0], t.ex[1])),
    );
  }
  return out;
}

export function allToneDrill(u) {
  // semua kata di set tone untuk latihan bebas (bukan kartu SRS)
  const out = [];
  for (const set of u.sets)
    for (const [hz, py] of set.items) {
      out.push({
        id: `${u.id}:${py}:hear`,
        unitId: u.id,
        drill: true,
        type: 'choice',
        dir: 'hear→nada',
        prompt: { label: 'Dengarkan. Nada berapa?', audio: hz, big: '🔊' },
        answer: String(toneOf(py)),
        getOptions: () => [1, 2, 3, 4].map((n) => opt(String(n), `Nada ${n}`)),
        explain: fmt(hz, py),
      });
    }
  return out;
}

function buildPairs(u) {
  const pats = u.pairs.map((p) => p.pat);
  const out = [];
  u.pairs.forEach((p) => {
    const [hz, py, mean] = p.words[0];
    const near = pats.filter((x) => x.split('-')[0] === p.pat.split('-')[0] || x.split('-')[1] === p.pat.split('-')[1]);
    out.push({
      id: `${u.id}:${p.pat}:hear`,
      unitId: u.id,
      type: 'choice',
      dir: 'hear→pola',
      prompt: { label: 'Dengarkan. Apa pola nadanya?', audio: hz, big: '🔊' },
      answer: p.pat,
      getOptions: choiceFromPool(pats, p.pat, near),
      explain: `${hz} ${toMarked(py)} (${mean}), pola ${p.pat}`,
    });
    const w = p.words[1] || p.words[0];
    out.push(
      typeCard(`${u.id}:${p.pat}:type`, u.id, 'hanzi→pinyin', { label: 'Ketik pinyin dengan angka nada. Contoh: ni3 hao3', hanzi: w[0] }, w[1], `${w[0]} = ${toMarked(w[1])} (${w[2]})`),
    );
  });
  return out;
}

function buildSounds(u, noun) {
  const pool = u.items.map((i) => i.s);
  const out = [];
  for (const it of u.items) {
    const [hz, py] = it.ex;
    const prefer = it.partner ? [it.partner] : [];
    out.push({
      id: `${u.id}:${it.s}:hear`,
      unitId: u.id,
      type: 'choice',
      dir: `hear→${noun}`,
      prompt: { label: `Dengarkan. Apa ${noun}nya?`, audio: hz, big: '🔊' },
      answer: it.s,
      getOptions: choiceFromPool(pool, it.s, prefer),
      explain: `${fmt(hz, py)} → ${noun} ${it.s}`,
    });
    out.push(typeCard(`${u.id}:${it.s}:see`, u.id, 'hanzi→pinyin', { label: 'Ketik pinyin dengan angka nada. Contoh: ba1', hanzi: hz }, py, `${fmt(hz, py)} → ${noun} ${it.s}`));
    out.push(typeCard(`${u.id}:${it.s}:ear`, u.id, 'audio→pinyin', { label: 'Dengarkan, lalu ketik pinyin dengan angka nada', audio: hz, big: '🔊' }, py, `${fmt(hz, py)} → ${noun} ${it.s}`));
  }
  return out;
}

function buildRules(u) {
  const out = u.rules.map((r, i) => ({
    id: `${u.id}:r${i}`,
    unitId: u.id,
    type: 'choice',
    dir: 'aturan',
    prompt: { label: r.q },
    answer: r.a,
    getOptions: () => shuffle(r.opts).map((x) => opt(x)),
    explain: r.why,
  }));
  for (const syl of u.marks) {
    const answer = toMarked(syl);
    out.push({
      id: `${u.id}:m:${syl}`,
      unitId: u.id,
      type: 'choice',
      dir: 'tanda nada',
      prompt: { label: `Tanda nada yang benar untuk "${syl}" (nada ${toneOf(syl)}):` },
      answer,
      getOptions: () => shuffle([answer, ...markVariants(syl).filter((v) => v !== answer)]).slice(0, 4).map((x) => opt(x)),
      explain: `${syl} → ${answer} (a > e > ou(o) > vokal terakhir)`,
    });
  }
  return out;
}

function sandhiOptions(item) {
  const set = new Set([item.surface, item.base]);
  const syl = item.base.split(' ');
  const tones = [1, 2, 3, 4];
  let guard = 0;
  while (set.size < 4 && guard++ < 30) {
    const i = Math.floor(Math.random() * syl.length);
    const t = tones[Math.floor(Math.random() * 4)];
    const copy = [...syl];
    copy[i] = copy[i].replace(/\d$/, String(t));
    set.add(copy.join(' '));
  }
  return shuffle([...set]).slice(0, 4);
}

function buildSandhi(u) {
  const out = [];
  u.items.forEach((it, i) => {
    out.push({
      id: `${u.id}:${i}:pick`,
      unitId: u.id,
      type: 'choice',
      dir: 'sandhi-pilih',
      prompt: { label: 'Dengarkan. Bagaimana bunyi yang sebenarnya?', hanzi: it.hz, audio: it.hz },
      answer: normalize(it.surface),
      getOptions: () => {
        const opts = sandhiOptions(it);
        if (!opts.includes(it.surface)) opts[0] = it.surface;
        return shuffle(opts).map((s) => opt(normalize(s), toMarked(s)));
      },
      explain: `${it.hz}: ${toMarked(it.base)} → dibaca ${toMarked(it.surface)}. ${it.rule}`,
    });
    if (i % 2 === 0) {
      const c = typeCard(`${u.id}:${i}:type`, u.id, 'sandhi-ketik', { label: 'Ketik pinyin (angka nada) sesuai bunyi sebenarnya', hanzi: it.hz, audio: it.hz }, it.surface, `${it.hz}: dibaca ${toMarked(it.surface)}. ${it.rule}`);
      if (it.alt) c.accept = [it.surface, ...it.alt];
      out.push(c);
    }
  });
  return out;
}

const shortMean = (w) => w.arti.split(';').slice(0, 2).join(';').trim();

function vocabOptions(u, w) {
  return () => {
    const label = shortMean(w);
    const sameCat = u.pool.filter((x) => x.hanzi !== w.hanzi && x.kategori === w.kategori);
    const sameUnit = u.words.filter((x) => x.hanzi !== w.hanzi);
    const picked = [];
    const labels = new Set([label]);
    for (const x of [...shuffle(sameCat), ...shuffle(sameUnit), ...shuffle(u.pool)]) {
      if (picked.length >= 3) break;
      const l = shortMean(x);
      if (x.hanzi === w.hanzi || labels.has(l)) continue;
      labels.add(l);
      picked.push(x);
    }
    return shuffle([w, ...picked]).map((x) => opt(x.hanzi, shortMean(x)));
  };
}

/** Pecah kalimat jadi kata (pencocokan terpanjang ke leksikon); tanda baca dibuang. */
export function tokenize(hanzi, lex) {
  const set = new Set(lex);
  const chars = [...hanzi].filter((c) => /[\u4e00-\u9fff]/.test(c));
  const out = [];
  for (let i = 0; i < chars.length; ) {
    let n = Math.min(5, chars.length - i);
    while (n > 1 && !set.has(chars.slice(i, i + n).join(''))) n--;
    out.push(chars.slice(i, i + n).join(''));
    i += n;
  }
  return out;
}

function orderCards(u) {
  const out = [];
  (u.examples || []).forEach((e, i) => {
    const tokens = tokenize(e.hanzi, u.lex || u.words.map((w) => w.hanzi));
    if (tokens.length < 3) return;
    out.push({
      id: `${u.id}:ex${i}:order`,
      unitId: u.id,
      drill: true,
      type: 'order',
      prompt: { label: 'Susun kalimat dari kata-kata berikut', text: e.arti, audio: null },
      tokens,
      answer: tokens.join(' '),
      getTiles: () => shuffleDifferent(tokens),
      explain: `${e.hanzi}  ${toMarked(e.pinyin)} = ${e.arti}`,
      sentence: e.hanzi,
    });
  });
  return out;
}

function shuffleDifferent(tokens) {
  let t = shuffle(tokens);
  for (let k = 0; k < 5 && t.join(' ') === tokens.join(' '); k++) t = shuffle(tokens);
  return t;
}

function buildVocab(u) {
  const out = [...orderCards(u)];
  for (const w of u.words) {
    const syl = w.pinyin.split(' ').length;
    const explain = `${w.hanzi}  ${toMarked(w.pinyin)} = ${w.arti}${w.perlu_dicek ? ' (perlu dicek)' : ''}`;
    out.push({
      id: `${u.id}:${w.hanzi}:hz2mean`,
      unitId: u.id,
      type: 'choice',
      dir: 'hanzi→arti',
      prompt: { label: 'Apa artinya?', hanzi: w.hanzi, audio: w.hanzi },
      answer: w.hanzi,
      getOptions: vocabOptions(u, w),
      explain,
    });
    const t = typeCard(`${u.id}:${w.hanzi}:mean2py`, u.id, 'arti→pinyin', { label: `Ketik pinyin dengan angka nada · ${w.kategori} · ${syl} suku kata`, text: shortMean(w) }, w.pinyin, explain);
    if (w.alt) t.accept = [w.pinyin, ...w.alt];
    out.push(t);
    out.push({
      id: `${u.id}:${w.hanzi}:au2mean`,
      unitId: u.id,
      type: 'choice',
      dir: 'audio→arti',
      prompt: { label: 'Dengarkan. Apa artinya?', audio: w.hanzi, big: '🔊' },
      answer: w.hanzi,
      getOptions: vocabOptions(u, w),
      explain,
    });
  }
  return out;
}

export function buildCards(unit) {
  switch (unit.kind) {
    case 'tones':
      return buildTones(unit);
    case 'pairs':
      return buildPairs(unit);
    case 'initials':
      return buildSounds(unit, 'inisial');
    case 'finals':
      return buildSounds(unit, 'final');
    case 'rules':
      return buildRules(unit);
    case 'sandhi':
      return buildSandhi(unit);
    case 'vocab':
      return buildVocab(unit);
    default:
      return [];
  }
}

/** Registri semua kartu dari daftar unit: Map id -> definisi. */
export function buildRegistry(units) {
  const map = new Map();
  for (const u of units) for (const c of buildCards(u)) map.set(c.id, c);
  return map;
}
