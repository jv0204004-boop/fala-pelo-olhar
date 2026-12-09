// Aviso sonoro repetido, gerado no próprio aparelho.
let ctx: AudioContext | null = null;
let timer: number | undefined;

/** Precisa ser chamado num toque ou clique, para o navegador liberar o som. */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
  } catch { /* sem áudio */ }
}

function beep(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [start, freq] of [[0, 880], [0.25, 660]] as const) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t + start);
    g.gain.exponentialRampToValueAtTime(0.4, t + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + start + 0.22);
    o.connect(g).connect(ctx.destination);
    o.start(t + start);
    o.stop(t + start + 0.24);
  }
}

export function startAlarm(): void {
  stopAlarm();
  unlockAudio();
  beep();
  timer = window.setInterval(beep, 900);
  navigator.vibrate?.([400, 200, 400]);
}

export function stopAlarm(): void {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
  navigator.vibrate?.(0);
}

/** Som curto de confirmação (ponto captado). */
export function tick(ok = true): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = ok ? 1046 : 330;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.16);
  try { navigator.vibrate?.(ok ? 30 : [60, 60, 60]); } catch { /* sem vibração */ }
}

/** O contexto de áudio já liberado pelo toque em Começar (para tocar vozes sem toque). */
export function audioContext(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
  } catch { return null; }
  return ctx;
}
