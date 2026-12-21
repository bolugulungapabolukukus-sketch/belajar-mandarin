// Suara Mandarin via Web Speech API (zh-CN). Tidak butuh internet bila suara terpasang di perangkat.

let voices = [];
let ready;

function loadVoices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  const get = () => window.speechSynthesis.getVoices();
  return new Promise((resolve) => {
    const v = get();
    if (v.length) return resolve(v);
    const done = () => resolve(get());
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

export function init() {
  ready = ready || loadVoices().then((v) => (voices = v));
  return ready;
}

export function zhVoices() {
  return voices.filter((v) => /^zh[-_]/i.test(v.lang) || /chinese|mandarin|普通话|中文/i.test(v.name));
}

export function hasChineseVoice() {
  return zhVoices().length > 0;
}

export const settings = { rate: 0.8, voiceURI: '' };

export function pickVoice() {
  const list = zhVoices();
  if (!list.length) return null;
  if (settings.voiceURI) {
    const found = list.find((v) => v.voiceURI === settings.voiceURI);
    if (found) return found;
  }
  return list.find((v) => /zh[-_]CN/i.test(v.lang)) || list[0];
}

export function speak(text, { rate } = {}) {
  if (!('speechSynthesis' in window)) return Promise.resolve(false);
  return init().then(
    () =>
      new Promise((resolve) => {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN';
        const v = pickVoice();
        if (v) u.voice = v;
        u.rate = rate ?? settings.rate;
        u.onend = () => resolve(true);
        u.onerror = () => resolve(false);
        window.speechSynthesis.speak(u);
      }),
  );
}
