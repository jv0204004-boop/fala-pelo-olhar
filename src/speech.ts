// Voz do sistema (speechSynthesis), preferindo vozes em português do aparelho.
// Cuidados para celular:
// - Chrome no Android descarta a fala se speak() vem logo depois de cancel(): esperamos um pouco.
// - O Chrome pode apagar a fala da memória antes de terminar: guardamos a referência.
// - iPhone e Android só liberam a voz depois de uma fala iniciada por um toque (ver unlockSpeech).

export type SpeechReport = (msg: string, ok: boolean) => void;

let report: SpeechReport = () => {};
export function onSpeechReport(cb: SpeechReport): void {
  report = cb;
}

const live = new Set<SpeechSynthesisUtterance>();
let pendingTimer: number | undefined;

export const hasSpeech = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

const norm = (lang: string) => lang.toLowerCase().replace('_', '-');

// Nomes de vozes conhecidas (iPhone, Android/Chrome, Windows/Edge). A voz do app deve ser feminina.
const FEMALE = /luciana|joana|catarina|francisca|thalita|maria|heloisa|leila|raquel|fernanda|camila|vit[oó]ria|yara|manuela|brenda|elza|giovanna|leticia|let[ií]cia|flo\b|grandma|sandy|shelley|google portugu[eê]s|female|feminin|-x-af[a-z]/i;
const MALE = /felipe|daniel|ant[oô]nio|ricardo|duarte|cristiano|eddy|grandpa|reed|rocko|donato|fabio|f[aá]bio|julio|j[uú]lio|humberto|nicolau|valerio|\bmale\b|masculin/i;

export type VoiceGender = 'f' | 'm' | '?';
export function voiceGender(v: { name: string; voiceURI?: string }): VoiceGender {
  const s = `${v.name} ${v.voiceURI ?? ''}`;
  if (MALE.test(v.name)) return 'm';
  if (FEMALE.test(s)) return 'f';
  return '?';
}

/** Vozes em português: femininas do Brasil primeiro (Luciana no iPhone), masculinas por último. */
export function ptVoices(): SpeechSynthesisVoice[] {
  if (!hasSpeech()) return [];
  const pt = speechSynthesis.getVoices().filter((v) => norm(v.lang).startsWith('pt'));
  const rank = (v: SpeechSynthesisVoice) => {
    const g = voiceGender(v);
    return (g === 'f' ? 0 : g === '?' ? 10 : 20)
      + (norm(v.lang) === 'pt-br' ? 0 : 4)
      + (/luciana/i.test(v.name) ? 0 : 1)
      + (/premium|enhanced|melhorad|aprimorad/i.test(v.name) ? -0.5 : 0)
      + (v.localService ? 0 : 2);
  };
  return pt.sort((a, b) => rank(a) - rank(b));
}

/** A voz salva, se for feminina ou desconhecida; senão a primeira feminina. */
export function pickVoice(uri: string): SpeechSynthesisVoice | null {
  const list = ptVoices();
  const saved = list.find((v) => v.voiceURI === uri);
  if (saved && voiceGender(saved) !== 'm') return saved;
  return list[0] ?? null;
}

export function onVoicesReady(cb: () => void): void {
  if (!hasSpeech()) return cb();
  cb();
  speechSynthesis.addEventListener?.('voiceschanged', cb);
  // Alguns Android nunca disparam o evento: tentamos de novo algumas vezes.
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    if (speechSynthesis.getVoices().length || tries > 10) {
      clearInterval(t);
      cb();
    }
  }, 500);
}

function makeUtterance(text: string, voiceURI: string, volume = 1): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(voiceURI);
  if (v) u.voice = v;
  u.lang = v?.lang ?? 'pt-BR';
  u.rate = 0.95;
  u.volume = volume;
  return u;
}

function sendNow(u: SpeechSynthesisUtterance): void {
  live.add(u);
  let started = false;
  const done = () => live.delete(u);
  u.onstart = () => { started = true; report('', true); };
  u.onend = done;
  u.onerror = (e) => {
    done();
    const err = (e as SpeechSynthesisErrorEvent).error;
    if (err === 'interrupted' || err === 'canceled') return;
    report(
      err === 'not-allowed'
        ? 'A voz foi bloqueada pelo navegador. Toque na tela uma vez e tente de novo.'
        : `A voz falhou (${err || 'erro'}). Confira o volume e a voz em Ajustes.`,
      false,
    );
  };
  if (speechSynthesis.paused) speechSynthesis.resume();
  speechSynthesis.speak(u);
  // Vigia: se a fala não começar, tenta destravar e avisa.
  window.setTimeout(() => {
    if (started || !live.has(u)) return;
    speechSynthesis.resume();
    window.setTimeout(() => {
      if (started || !live.has(u)) return;
      live.delete(u);
      report('A voz não saiu. Aumente o volume de mídia e teste a voz em Ajustes.', false);
    }, 2500);
  }, 1500);
}

export function speak(text: string, voiceURI: string): void {
  if (!text) return;
  if (!hasSpeech()) {
    report('Este navegador não tem voz. Use o Chrome no Android ou o Safari no iPhone.', false);
    return;
  }
  const u = makeUtterance(text, voiceURI);
  clearTimeout(pendingTimer);
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
    pendingTimer = window.setTimeout(() => sendNow(u), 120);
  } else {
    sendNow(u);
  }
}

/** Chamar dentro de um toque: a primeira fala libera as próximas no celular. */
export function unlockSpeech(voiceURI: string, text = 'Pronto.'): void {
  if (!hasSpeech()) return;
  sendNow(makeUtterance(text, voiceURI));
}
