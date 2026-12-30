// 기기에 들어 있는 기본 음성으로 읽어 준다.
const synth = window.speechSynthesis;
let voices = [], timer = 0;
const load = () => { voices = synth?.getVoices() || []; };
if (synth) { load(); synth.addEventListener?.('voiceschanged', load); }

const norm = l => l.replace('_', '-').toLowerCase();
export function voiceFor(lang) {
  if (!voices.length) load();
  const exact = voices.filter(v => norm(v.lang) === lang.toLowerCase()), same = voices.filter(v => norm(v.lang).startsWith(lang.slice(0, 2).toLowerCase()));
  const list = exact.length ? exact : same;
  return list.find(v => v.localService && /samantha|google|natural/i.test(v.name)) || list.find(v => v.localService) || list[0] || null;
}
// 기기에 목소리가 없으면 웹 버전이 제공하는 목소리(studyTts)를 쓴다
export const canSpeak = lang => (!!synth && !!voiceFor(lang)) || !!self.studyTts;
/** 음성 목록은 조금 늦게 오는 기기가 많아서 잠깐 기다린다. */
export const voicesReady = async () => { for (let i = 0; i < 15 && synth && !voices.length; i++) { await new Promise(r => setTimeout(r, 100)); load(); } };

export function speak(text, lang, { slow = false, onend } = {}) {
  if (!synth || !voiceFor(lang)) {
    if (!self.studyTts) return onend?.();
    self.studyTts.speak(text, { rate: slow ? 0.7 : 1, language: lang.slice(0, 2) }).catch(() => {}).finally(() => onend?.());
    return;
  }
  synth.cancel(); clearTimeout(timer);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang; u.rate = slow ? 0.55 : 0.9;
  const v = voiceFor(lang); if (v) u.voice = v;
  let done = false; const end = () => { if (!done) { done = true; clearTimeout(timer); onend?.(); } };
  u.onend = u.onerror = end;
  timer = setTimeout(end, 9000);
  setTimeout(() => synth.speak(u), 40); // cancel 직후 바로 말하면 소리가 안 나는 기기가 있다
}
export const stopSpeak = () => { synth?.cancel(); try { self.studyTts?.stop(); } catch { /* 말하는 중이 아님 */ } };

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !self.STUDY_WEB && !!Rec && window.isSecureContext && navigator.onLine;
export function listen(lang) {
  return new Promise((ok, no) => {
    const r = new Rec(); let got = null;
    r.lang = lang; r.maxAlternatives = 5; r.interimResults = false;
    r.onresult = e => { got = [...e.results[0]].map(a => a.transcript); };
    r.onerror = e => no(new Error(e.error)); r.onend = () => (got ? ok(got) : no(new Error('no-speech')));
    setTimeout(() => { try { r.stop(); } catch { /* 이미 끝남 */ } }, 7000);
    r.start();
  });
}
const plain = s => s.toLowerCase().replace(/[^a-z0-9가-힣 ]/g, '').trim().split(/\s+/);
/** 들린 말이 문장의 절반 이상이면 '잘 들렸어요'. 점수로는 쓰지 않는다. */
export const heardWell = (target, heard) => heard.some(h => { const w = plain(target), g = new Set(plain(h)); return w.filter(x => g.has(x)).length / w.length >= 0.6; });
