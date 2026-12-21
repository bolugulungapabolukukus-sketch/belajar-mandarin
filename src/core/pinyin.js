// Utilitas pinyin: konversi nada angka <-> tanda nada, normalisasi jawaban ketikan.

const MARKS = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};
const REVERSE = {};
for (const [base, arr] of Object.entries(MARKS)) arr.forEach((ch, i) => (REVERSE[ch] = [base, i + 1]));

const VOWELS = 'aeiouü';

/** Pecah teks pinyin berangka ("ni3hao3", "ni3 hao3") menjadi daftar suku kata. */
export function splitSyllables(text) {
  return String(text)
    .trim()
    .replace(/([0-5])(?=[a-zA-Zü])/g, '$1 ')
    .replace(/['’]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Posisi huruf yang menerima tanda nada: a > e > ou(o) > vokal terakhir. */
export function markIndex(base) {
  if (base.includes('a')) return base.indexOf('a');
  if (base.includes('e')) return base.indexOf('e');
  if (base.includes('ou')) return base.indexOf('o');
  let idx = -1;
  for (let i = 0; i < base.length; i++) if (VOWELS.includes(base[i])) idx = i;
  return idx;
}

/** "ni3 hao3" -> "nǐ hǎo". Nada 5/0/tanpa angka = nada netral (tanpa tanda). */
export function toMarked(numbered) {
  return splitSyllables(numbered.toLowerCase().replace(/u:|v/g, 'ü'))
    .map((syl) => {
      const m = syl.match(/^([a-zü]+?)([0-5])?$/);
      if (!m) return syl;
      const [, base, d] = m;
      const tone = d ? Number(d) : 5;
      if (tone < 1 || tone > 4) return base;
      const i = markIndex(base);
      if (i < 0) return base;
      return base.slice(0, i) + MARKS[base[i]][tone - 1] + base.slice(i + 1);
    })
    .join(' ');
}

/** Varian salah penempatan tanda nada (untuk pengecoh kuis). */
export function markVariants(numbered) {
  const m = numbered.toLowerCase().match(/^([a-zü]+)([1-4])$/);
  if (!m) return [];
  const [, base, d] = m;
  const out = [];
  for (let i = 0; i < base.length; i++) {
    if (VOWELS.includes(base[i])) out.push(base.slice(0, i) + MARKS[base[i]][Number(d) - 1] + base.slice(i + 1));
  }
  return out;
}

/** Ubah satu string campuran (tanda nada / angka / v / u:) menjadi bentuk kanonik berangka. */
export function normalize(input) {
  let s = String(input).toLowerCase().trim();
  s = s.replace(/u:/g, 'ü').replace(/v/g, 'ü');
  const chars = [...s];
  let out = '';
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (!REVERSE[ch]) {
      out += ch;
      i++;
      continue;
    }
    // huruf bertanda nada: ambil sisa suku kata (vokal berikutnya, lalu -n/-ng/-r di akhir), lalu tulis angka nada
    const [base, tone] = REVERSE[ch];
    out += base;
    i++;
    while (i < chars.length && VOWELS.includes(chars[i])) out += chars[i++];
    const isV = (c) => c !== undefined && VOWELS.includes(c);
    if (chars[i] === 'n') {
      if (chars[i + 1] === 'g' && !isV(chars[i + 2])) {
        out += 'ng';
        i += 2;
      } else if (!isV(chars[i + 1])) {
        out += 'n'; // termasuk "fànguǎn": n + g awal suku kata berikutnya
        i++;
      }
    } else if (chars[i] === 'r' && !isV(chars[i + 1])) {
      out += 'r';
      i++;
    }
    out += tone;
  }
  return splitSyllables(out)
    .map((syl) => {
      const m = syl.match(/^([a-zü]+)([0-5])?$/);
      if (!m) return syl;
      const tone = m[2] === undefined || m[2] === '0' ? '5' : m[2];
      return m[1] + tone;
    })
    .join(' ');
}

/** Cocokkan jawaban pengguna dengan daftar jawaban benar. */
export function checkPinyin(input, accepted) {
  const n = normalize(input);
  if (!n) return false;
  return accepted.some((a) => normalize(a) === n);
}

export function toneOf(numberedSyllable) {
  const m = numberedSyllable.match(/([0-5])$/);
  return m ? (m[1] === '0' ? 5 : Number(m[1])) : 5;
}

/** "nǐ hǎo" -> "ni3 hao3" (nada netral tanpa angka tetap 5). */
export function toNumbered(text) {
  return normalize(text);
}
