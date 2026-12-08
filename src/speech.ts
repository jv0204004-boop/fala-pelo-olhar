// Voz do sistema (speechSynthesis), preferindo vozes em português instaladas no aparelho.

export function ptVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  const all = speechSynthesis.getVoices();
  const pt = all.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('pt'));
  const rank = (v: SpeechSynthesisVoice) =>
    (v.lang.toLowerCase().replace('_', '-') === 'pt-br' ? 0 : 2) + (v.localService ? 0 : 1);
  return pt.sort((a, b) => rank(a) - rank(b));
}

export function pickVoice(uri: string): SpeechSynthesisVoice | null {
  const list = ptVoices();
  return list.find((v) => v.voiceURI === uri) ?? list[0] ?? null;
}

export function onVoicesReady(cb: () => void): void {
  if (!('speechSynthesis' in window)) return cb();
  cb();
  speechSynthesis.addEventListener?.('voiceschanged', cb);
}

export function speak(text: string, voiceURI: string): void {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(voiceURI);
  if (v) u.voice = v;
  u.lang = v?.lang ?? 'pt-BR';
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
