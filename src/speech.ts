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

export function ptVoices(): SpeechSynthesisVoice[] {
  if (!hasSpeech()) return [];
  const pt = speechSynthesis.getVoices().filter((v) => norm(v.lang).startsWith('pt'));
  const rank = (v: SpeechSynthesisVoice) => (norm(v.lang) === 'pt-br' ? 0 : 2) + (v.localService ? 0 : 1);
  return pt.sort((a, b) => rank(a) - rank(b));
}

export function pickVoice(uri: string): SpeechSynthesisVoice | null {
  const list = ptVoices();
  return list.find((v) => v.voiceURI === uri) ?? list[0] ?? null;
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
