// Voz da ElevenLabs (opcional): mais natural que a voz do aparelho.
// A chave é colada pelo cuidador nos Ajustes e fica só neste celular.
// O áudio toca pelo Web Audio (liberado no toque em Começar), porque no iPhone um <audio>
// não toca sem um toque, e quem usa o app escolhe só com o olhar.
// Qualquer falha (sem internet, sem crédito, chave errada, demora) volta para a voz do aparelho.

const API = 'https://api.elevenlabs.io';

export type ElevenModel = 'eleven_flash_v2_5' | 'eleven_multilingual_v2';
export const ELEVEN_MODELS: { id: ElevenModel; label: string }[] = [
  { id: 'eleven_flash_v2_5', label: 'Rápida (Flash v2.5)' },
  { id: 'eleven_multilingual_v2', label: 'Mais natural (Multilingual v2)' },
];

export interface ElevenVoice { id: string; name: string; pt: boolean; female: boolean }

/** Vozes da conta (as da Biblioteca precisam ser adicionadas em "Minhas vozes"). Femininas em português primeiro. */
export async function listVoices(key: string): Promise<ElevenVoice[]> {
  const res = await fetch(`${API}/v1/voices`, { headers: { 'xi-api-key': key } });
  if (!res.ok) throw Object.assign(new Error(`ElevenLabs ${res.status}`), { status: res.status });
  const data = (await res.json()) as { voices?: { voice_id: string; name: string; labels?: Record<string, string | undefined>; verified_languages?: { language?: string }[] }[] };
  const voices = (data.voices ?? []).map((v) => {
    const labels = Object.values(v.labels ?? {}).join(' ').toLowerCase();
    const langs = (v.verified_languages ?? []).map((l) => l.language ?? '').join(' ').toLowerCase();
    const pt = /portugu|brazil|brasil|\bpt\b/.test(`${labels} ${langs} ${v.name.toLowerCase()}`);
    const female = /^(female|feminino|feminina|woman|mulher)$/.test((v.labels?.gender ?? '').toLowerCase());
    return { id: v.voice_id, name: v.name, pt, female };
  });
  // Femininas em português primeiro, depois as outras femininas; masculinas por último.
  const rank = (v: ElevenVoice) => (v.female ? 0 : 2) + (v.pt ? 0 : 1);
  return voices.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Áudios já gerados (frases repetidas tocam na hora e não gastam crédito de novo). */
const cache = new Map<string, Promise<ArrayBuffer>>();

function fetchAudio(text: string, key: string, voice: string, model: ElevenModel): Promise<ArrayBuffer> {
  const id = `${voice}|${model}|${text}`;
  let p = cache.get(id);
  if (!p) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    p = fetch(`${API}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: model,
        ...(model === 'eleven_flash_v2_5' ? { language_code: 'pt' } : {}),
      }),
      signal: ctl.signal,
    }).then(async (res) => {
      clearTimeout(timer);
      if (!res.ok) throw Object.assign(new Error(`ElevenLabs ${res.status}`), { status: res.status });
      return res.arrayBuffer();
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

let current: AudioBufferSourceNode | null = null;
/** Número do último pedido de fala. */
let turn = 0;
let prefetchTurn = 0;

/** Fala com a ElevenLabs. Lança erro se não der (quem chama usa a voz do aparelho). */
export async function elevenSpeak(ctx: AudioContext, text: string, key: string, voice: string, model: ElevenModel): Promise<void> {
  const mine = ++turn;
  const buf = await fetchAudio(text, key, voice, model);
  // decodeAudioData consome o buffer: decodifica uma cópia para o cache continuar valendo.
  const audio = await ctx.decodeAudioData(buf.slice(0));
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
    // O iPhone às vezes não libera o som sem um toque: aí a voz do aparelho fala no lugar.
    if ((ctx.state as string) !== 'running') throw new Error('áudio bloqueado');
  }
  // Enquanto este áudio chegava, ela escolheu outra frase: vale a mais nova.
  if (mine !== turn) return;
  try { current?.stop(); } catch { /* já parou */ }
  const src = ctx.createBufferSource();
  src.buffer = audio;
  src.connect(ctx.destination);
  src.start();
  current = src;
}

/**
 * Gera antes as frases prontas, para tocarem sem espera. Uma por vez: a ElevenLabs limita os
 * pedidos simultâneos, e pedir todas juntas fazia a maioria falhar. Erros são ignorados.
 */
export async function prefetch(texts: string[], key: string, voice: string, model: ElevenModel): Promise<void> {
  const mine = ++prefetchTurn;
  for (const t of texts) {
    if (mine !== prefetchTurn) return;
    try { await fetchAudio(t, key, voice, model); } catch { /* fica para quando for falada */ }
  }
}

export function elevenErrorText(err: unknown): string {
  const s = (err as { status?: number })?.status;
  if (s === 401) return 'Chave da ElevenLabs inválida. Usando a voz do aparelho.';
  if (s === 402 || s === 429) return 'ElevenLabs sem crédito ou ocupada. Usando a voz do aparelho.';
  if (!navigator.onLine) return 'Sem internet: usando a voz do celular.';
  return 'ElevenLabs indisponível agora. Usando a voz do aparelho.';
}
