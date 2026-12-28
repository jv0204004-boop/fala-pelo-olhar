import './style.css';
import { AppState, Button, CATEGORIES, CATEGORY_LABELS, Effect, HUBS, SCREEN_TITLES, buttonsFor, initialState, reduce } from './model';
import { iconSvg, isPicto } from './icons';
import { DwellTimer, SteadyTarget } from './dwell';
import { deviceName, isMobile } from './device';
import { DuoPicker, duoItems, sideOf } from './duo';
import { emptyLearned, learnedLines, loadLearned, saveLearned } from './learn';
import { ScanCycler } from './scan';
import { DEFAULT_SETTINGS, Settings, loadSettings, normalize, openStore, saveSettings, setGlasses, setProfile, storeModel, profileKey } from './settings';
import { onSpeechReport, onVoicesReady, pickVoice, ptVoices, speak, voiceGender, unlockSpeech } from './speech';
import { audioContext, startAlarm, stopAlarm, tick as confirmSound, unlockAudio } from './alarm';
import { BlinkDetector, BlinkGesture, CENTER, distance, adaptModel, closeThreshold, featureScale, median, tuneBias, GazeSmoother, Head, Model, N_CLASSES, acceptPoint, classify, headWarning, pointAccuracy, train } from './gaze';
import type { Camera, Frame } from './camera';
import { AI_MODELS, aiErrorText, aiSuggest } from './ai';
import { ELEVEN_MODELS, elevenErrorText, elevenSpeak, listVoices, prefetch } from './eleven';
import { TestResult, confusionLines, emptyTest, emptyUsage, loadTest, loadUsage, saveTest, saveUsage, testLines, usageLines } from './stats';

{
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const corners = [...document.querySelectorAll<HTMLButtonElement>('.corner')];
  const { store, persistent } = openStore();
  // No notebook a tela é sempre deitada: mudar o tamanho da janela não troca de calibração.
  const isLandscape = () => !isMobile() || innerWidth > innerHeight;
  let settings: Settings = setProfile(loadSettings(store), loadSettings(store).glasses, isLandscape());
  let state: AppState = { ...initialState(), learned: loadLearned(store) };
  let savedLearned = state.learned;
  let buttons: Button[] = [];
  let started = false;
  const duoAll = () => duoItems(settings.phrases, state.learned.slots.filter(Boolean));
  const duo = new DuoPicker(duoAll());
  let duoLastAt = 0;
  const isDuo = () => settings.layout === 'duo' && !test;

  // ---------- Desenho da tela ----------
  function renderDuo(): void {
    document.body.classList.add('duo');
    const calling = state.screen.name === 'call';
    const sides = duo.sides;
    [0, 1].forEach((i) => {
      const el = corners[i];
      const lines = calling ? ['Parar'] : sides[i].map((it) => it.label);
      const box = el.querySelector('span')!;
      box.replaceChildren(...lines.map((t) => {
        const it = document.createElement('b');
        it.className = 'it';
        it.textContent = t;
        return it;
      }));
      el.querySelector('.pic')!.replaceChildren();
      el.className = 'corner duo-side';
      if (calling) el.classList.add('alert');
      else if (lines.length === 1) el.classList.add(sides[i][0].kind ?? 'answer');
      el.style.setProperty('--n', String(lines.length));
      el.setAttribute('aria-label', lines.join(', '));
    });
    $('center').classList.remove('writing');
    $('title').textContent = calling ? 'Chamando' : duo.atStart ? 'Olhe para um lado' : 'Continue: olhe para um lado';
    const text = $('text');
    text.classList.remove('typing');
    text.textContent = calling ? 'Chamando! Este aviso não liga para ninguém.' : state.lastSpoken;
    setFocus(focusIndex, 0);
  }

  /** Desenho do cartão: um sinal, um desenho em fundo branco ou as miniaturas do grupo. */
  function drawIcon(el: HTMLElement, b: Button): void {
    const box = el.querySelector<HTMLElement>('.pic')!;
    const names = b.preview ?? (b.icon ? [b.icon] : []);
    box.className = `pic${b.preview ? ' many' : ''}`;
    box.replaceChildren(...names.map((n) => {
      const it = document.createElement('i');
      it.className = isPicto(n) ? 'picto' : 'sign';
      it.innerHTML = iconSvg(n); // só desenhos do próprio app (icons.ts)
      return it;
    }));
  }

  function render(): void {
    if (state.learned !== savedLearned) {
      savedLearned = state.learned;
      saveLearned(store, state.learned);
      if (isDuo() && duo.atStart) duo.reset(duoAll());
    }
    if (isDuo()) return renderDuo();
    document.body.classList.remove('duo');
    maybeFetchAi();
    buttons = test ? testButtons() : buttonsFor(state, settings.phrases);
    const s = state.screen.name;
    corners.forEach((el, i) => {
      const b = buttons[i];
      el.querySelector('span')!.textContent = b.label;
      drawIcon(el, b);
      el.className = 'corner';
      if (b.kind) el.classList.add(b.kind);
      if (!test && !state.freq && (s === 'write' || s === 'group') && i < 3) el.classList.add('letters');
      if (!test && s === 'trio' && i < 3) el.classList.add('letter');
      if (!test && s === 'keys' && buttons[i].action.type === 'letter') el.classList.add('letter');
      if (!test && state.freq && s === 'write' && i < 2) el.classList.add('letters');
      if (!test && (s === 'others' || s === 'rare') && buttons[i].action.type === 'go' && (buttons[i].action as { screen: { name: string } }).screen.name === 'keys') el.classList.add('letters');
      if (b.icon || b.preview) el.classList.add('pictured');
      if (b.phrase) el.classList.add('phrase');
      if (!test && s === 'suggest' && i < 2) el.classList.add('sentence');
      el.style.removeProperty('--n');
      el.setAttribute('aria-label', b.label || 'vazio');
    });
    document.querySelectorAll('#mini span').forEach((el, i) => { el.textContent = buttons[i]?.label ?? ''; });
    const writing = ['write', 'group', 'trio', 'menu', 'suggest', 'spoken', 'keys', 'others', 'rare'].includes(s);
    $('title').textContent = test ? 'Teste de precisão' : state.screen.name === 'category' ? CATEGORY_LABELS[state.screen.cat] : state.screen.name === 'hub' ? HUBS[state.screen.hub].label : SCREEN_TITLES[s];
    const text = $('text');
    text.classList.toggle('typing', writing && !test);
    $('center').classList.toggle('writing', writing && !test);
    if (test) text.textContent = `Alvo ${test.trial} de ${test.total} · ${test.hits} acertos`;
    else if (s === 'call') text.textContent = 'Chamando! Este aviso não liga para ninguém.';
    else text.textContent = writing ? state.text : state.lastSpoken;
    setFocus(focusIndex, 0);
  }

  // ---------- IA na escrita ----------
  // Enquanto a pessoa escreve, as sugestões já vão sendo pedidas, para estarem prontas
  // quando ela abrir Sugestões. Cada texto é pedido uma vez só (cache).
  const aiCache = new Map<string, string[]>();
  let aiFor = '';
  let aiFailedAt = 0;
  let aiTimer: number | undefined;
  let aiAbort: AbortController | null = null;
  const AI_SCREENS = ['write', 'group', 'trio', 'menu', 'suggest', 'keys', 'others', 'rare'];
  function maybeFetchAi(): void {
    state.ai = !!settings.aiKey;
    state.freq = settings.writeLayout === 'freq';
    if (!state.ai || !AI_SCREENS.includes(state.screen.name)) return;
    const key = `${state.text.trim()}|${state.history.slice(-3).join('|')}`;
    if (key === aiFor) {
      // Mesmo texto (por exemplo, ao aceitar uma frase): usa o que já chegou.
      state.aiSuggestions ??= aiCache.get(key) ?? null;
      // Depois de uma falha, só tenta de novo passado um tempo; enquanto isso valem as palavras do app.
      if (!aiFailedAt || performance.now() - aiFailedAt < 15000) return;
    } else {
      state.aiSuggestions = null;
    }
    aiFor = key;
    aiFailedAt = 0;
    clearTimeout(aiTimer);
    aiAbort?.abort();
    const cached = aiCache.get(key);
    if (cached) { state.aiSuggestions = cached; return; }
    const text = state.text, history = [...state.history];
    aiTimer = window.setTimeout(() => {
      const ctl = new AbortController();
      aiAbort = ctl;
      aiSuggest(text, history, settings.aiKey, settings.aiModel, ctl.signal)
        .then((list) => {
          aiCache.set(key, list);
          if (aiFor !== key) return;
          state.aiSuggestions = list;
          // A palavra do canto (escrita por frequência) também vem das frases da IA.
          if (state.screen.name === 'suggest' || state.screen.name === 'write') render();
        })
        .catch((err) => {
          if (aiFor !== key || ctl.signal.aborted) return;
          // Sem IA agora: a tela de sugestões mostra as palavras do próprio app.
          state.aiSuggestions = [];
          aiFailedAt = performance.now();
          const msg = aiErrorText(err);
          if (msg) status(msg);
          if (state.screen.name === 'suggest') render();
        });
    }, 250);
  }

  let focusIndex: number | null = null;
  function setFocus(i: number | null, progress: number): void {
    focusIndex = i;
    corners.forEach((el, k) => {
      el.classList.toggle('focus', k === i);
      el.style.setProperty('--p', k === i ? String(progress) : '0');
    });
    document.querySelectorAll('#mini span').forEach((el, k) => el.classList.toggle('on', k === i));
  }

  function status(msg: string): void {
    // Sem aviso, no modo piscada, lembra como escolher.
    if (!msg && settings.inputMode === 'gaze' && settings.confirm === 'blink' && !test && settings.gazeModel) {
      msg = 'Olhe até a opção encher e pisque · 2 piscadas: apagar ou voltar';
    }
    $('status').textContent = msg;
  }

  // ---------- Escolha ----------
  /** byGaze: escolha feita com os olhos (só essas contam no acerto e ajustam a calibração). */
  function choose(i: number, byGaze = false): void {
    if (!started) return;
    const before = state.screen;
    applyChoice(i, byGaze);
    // Mudou a tela: no modo piscada, o mesmo canto só vale de novo depois de o olhar sair dele.
    // Sem isso, uma piscada natural logo depois de Chamar parava o alarme.
    // Na mesma tela (Apagar, Sim) dá para repetir sem sair do canto.
    leaveCorner = isDuo() || state.screen !== before ? i : null;
    // Depois do desenho da tela, que refaz as classes dos cantos.
    const el = corners[i];
    el.classList.remove('picked');
    void el.offsetWidth;
    el.classList.add('picked');
  }
  function applyChoice(i: number, byGaze: boolean): void {
    dwell.consume();
    armSince = performance.now();
    confirmSound(true);
    if (test) return testChoose(i);
    if (isDuo()) {
      if (i > 1) return;
      duoLastAt = performance.now();
      if (state.screen.name === 'call') {
        const r = reduce(state, { type: 'stopCall' });
        state = r.state;
        r.effects.forEach(run);
      } else {
        const item = duo.choose(i as 0 | 1);
        if (item) {
          const r = reduce(state, item.action);
          state = r.state;
          r.effects.forEach(run);
        }
      }
      return render();
    }
    const b = buttons[i];
    if (!b) return;
    const t = b.action.type;
    if (byGaze) noteChoice(i, t === 'erase' || t === 'clear' || (t === 'go' && b.kind === 'back' && b.label === 'Voltar'));
    const r = reduce(state, b.action);
    state = r.state;
    r.effects.forEach(run);
    render();
  }

  // ---------- Voz: ElevenLabs (se configurada) ou a voz do aparelho ----------
  const useEleven = () => !!(settings.elKey && settings.elVoice);
  let elWarned = false;
  function say(text: string): void {
    const ctx = useEleven() ? audioContext() : null;
    if (!ctx) { speak(text, settings.voiceURI); return; }
    elevenSpeak(ctx, text, settings.elKey, settings.elVoice, settings.elModel).catch((err) => {
      speak(text, settings.voiceURI);
      if (!elWarned) { elWarned = true; status(elevenErrorText(err)); }
    });
  }
  function prefetchPhrases(): void {
    if (!useEleven()) return;
    const texts = [...Object.values(settings.phrases).flat(), 'Sim', 'Não', 'Não sei'];
    void prefetch(texts, settings.elKey, settings.elVoice, settings.elModel);
  }

  function run(e: Effect): void {
    if (e.type === 'speak') say(e.text);
    else if (e.type === 'alarmStart') startAlarm();
    else if (e.type === 'alarmStop') stopAlarm();
  }

  // ---------- Entrada: mouse e toque ----------
  const dwell = new DwellTimer(settings.dwellMs);
  let hover: number | null = null;
  const steady = new SteadyTarget();
  corners.forEach((el, i) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover = i; });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && hover === i) hover = null; });
    el.addEventListener('click', (e) => {
      e.preventDefault();
      // O Tobii também pode clicar sozinho (auto clique ou piscada). Se o app já escolheu com
      // esta mesma olhada, o clique dele não pode escolher de novo na tela seguinte.
      if (settings.inputMode === 'tobii') {
        if (dwell.waiting) return;
        steady.force(i);
      }
      // Toque ou clique do cuidador sempre escolhe na hora, exceto na varredura.
      if (settings.inputMode !== 'scan') choose(i);
    });
  });

  // ---------- Entrada: varredura ----------
  const scan = new ScanCycler();
  let scanTimer: number | undefined;
  function startScan(): void {
    stopScan();
    scan.reset();
    setFocus(scan.current, 0);
    scanTimer = window.setInterval(() => {
      let n = scan.next();
      while (isDuo() && n > 1) n = scan.next();
      setFocus(n, 0);
    }, settings.scanMs);
  }
  function stopScan(): void {
    if (scanTimer !== undefined) clearInterval(scanTimer);
    scanTimer = undefined;
  }
  function scanSelect(): void {
    if (settings.inputMode !== 'scan' || !started || isOverlayOpen()) return;
    const i = scan.select();
    choose(i);
    startScan();
  }
  window.addEventListener('keydown', (e) => {
    if ((e.code === 'Space' || e.code === 'Enter') && !isOverlayOpen()) {
      e.preventDefault();
      if (!e.repeat) scanSelect();
    }
  });
  $('board').addEventListener('pointerdown', (e) => {
    if (settings.inputMode === 'scan' && !(e.target as HTMLElement).closest('#gear')) {
      e.preventDefault();
      scanSelect();
    }
  });

  // ---------- Entrada: câmera ----------
  let camera: Camera | null = null;
  const smoother = new GazeSmoother();
  const blink = new BlinkDetector(settings.blinkMs);
  // Piscada normal (leve) por padrão; "firme" exige uns 0,4 s de olhos fechados.
  const gesture = new BlinkGesture();
  const applyBlinkFirm = () => { gesture.minMs = settings.blinkFirm ? 400 : 0; gesture.gapMs = settings.blinkFirm ? 900 : 650; };
  applyBlinkFirm();
  // Últimos focos com horário: na piscada vale o que estava aceso um pouco antes de fechar
  // (ao fechar, a íris desce e o olhar parece ir para baixo).
  // armed: o olhar ficou parado na opção o tempo todo (ela encheu). Só então a piscada vale,
  // assim piscadas espontâneas enquanto a pessoa lê ou descansa no centro não escolhem nada.
  const focusLog: { t: number; f: number | null; armed: boolean }[] = [];
  let heldFocus: number | null = null;
  let undoOk = false;
  let armTarget: number | null = null;
  let armSince = 0;
  /** Canto recém-escolhido, que o olhar precisa deixar antes de valer de novo (modo piscada). */
  let leaveCorner: number | null = null;
  const armMs = () => Math.round(settings.dwellMs * 0.5);
  const blinkMode = () => settings.inputMode === 'gaze' && settings.confirm === 'blink' && !test;
  function focusBefore(t: number): { f: number | null; armed: boolean } {
    let r: { f: number | null; armed: boolean } = { f: null, armed: false };
    for (const e of focusLog) { if (e.t <= t) r = e; else break; }
    return r;
  }
  function undoStep(): void {
    if (!started) return;
    noteChoice(-1, true);
    confirmSound(false);
    if (isDuo()) {
      if (state.screen.name === 'call') {
        const r = reduce(state, { type: 'stopCall' });
        state = r.state; r.effects.forEach(run);
      } else duo.reset();
      duoLastAt = performance.now();
      return render();
    }
    const r = reduce(state, { type: 'undo' });
    state = r.state;
    r.effects.forEach(run);
    render();
  }
  let gazeTarget: number | null = null;
  let faceLostSince = 0;
  let frameHook: ((f: Frame, v: number[] | null) => void) | null = null;
  // Classe do olhar com os olhos abertos (para o limite de piscada) e limite usado na calibração.
  let lastCls: number | null = CENTER;
  let calThr = 0.5;
  let lastFrameAt = 0;

  // ---------- Recalibração com o uso e acerto real ----------
  // Cada escolha com o olhar guarda os sinais de pouco antes dela. Se a pessoa não corrigir
  // em 4 s (duas piscadas, Apagar ou Voltar), o canto escolhido se ajusta um pouco a eles.
  const featLog: { t: number; v: number[] }[] = [];
  let pending: { k: number; samples: number[][]; timer: number; model: unknown } | null = null;
  let usage = loadUsage(store);
  let lastChoice: { k: number; at: number } | null = null;
  function noteChoice(k: number, isCorrection: boolean): void {
    const now = performance.now();
    // Uma correção logo depois de uma escolha marca a escolha anterior como erro.
    if (isCorrection) {
      if (pending) { clearTimeout(pending.timer); pending = null; }
      if (lastChoice && now - lastChoice.at < 4000) { usage.corrected[lastChoice.k]++; saveUsage(store, usage); lastChoice = null; }
    }
    if (settings.inputMode !== 'gaze' || test || isDuo() || !settings.gazeModel || k < 0 || k > 3) return;
    usage.chosen[k]++;
    saveUsage(store, usage);
    if (isCorrection) return;
    lastChoice = { k, at: now };
    // Sinais de 700 a 150 ms antes da escolha (na piscada, antes de os olhos fecharem).
    const end = (blinkMode() && gesture.closedAt ? gesture.closedAt : now) - 150;
    const samples = featLog.filter((e) => e.t >= end - 550 && e.t <= end).map((e) => e.v);
    if (pending) clearTimeout(pending.timer);
    pending = {
      k, samples, model: settings.gazeModel,
      timer: window.setTimeout(() => {
        // Só ajusta se ainda é a mesma calibração (não mudou óculos nem girou o celular).
        if (!pending || !settings.gazeModel || settings.gazeModel !== pending.model) { pending = null; return; }
        const m = adaptModel(settings.gazeModel, pending.k, pending.samples);
        pending = null;
        if (m !== settings.gazeModel) { settings = storeModel(settings, m); saveSettings(store, settings); }
      }, 4000),
    };
  }
  /** Recomeço limpo do olhar e da piscada (rosto voltou, tela voltou a aparecer). */
  function freshStart(): void {
    smoother.reset();
    blink.reset();
    gesture.reset();
    heldFocus = null;
    armTarget = null;
    gazeTarget = null;
    focusLog.length = 0;
  }
  // Ao voltar para o app (outra janela, tela apagada), não religa a câmera à toa:
  // dá tempo para os quadros voltarem e recomeça o olhar limpo.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    lastFrameAt = performance.now();
    freshStart();
  });
  const headSum: Head[] = [];
  let lastHeadCheck = 0;
  let headMsg = '';
  const avgOf = (hs: Head[], k: keyof Head) => hs.reduce((a, h) => a + h[k], 0) / hs.length;

  // ---------- Recentrar: corrige a posição quando a pessoa volta ou se acomoda diferente ----------
  // Ela olha 1 segundo para o centro; a diferença para o centro da calibração é descontada
  // de todos os sinais. Acontece sozinho ao tocar em Começar, quando o rosto volta depois de
  // sumir e quando a cabeça fica num lugar bem diferente de onde estava.
  let anchor: { key: string; off: number[] | null; head: Head | null } = { key: '', off: null, head: null };
  let anchoring: { since: number; samples: { t: number; v: number[] }[] } | null = null;
  let anchorWanted = false;
  let lastAnchorAt = -1e9;
  const curKey = () => profileKey(settings.glasses, settings.landscape === true);
  function anchorReset(): void { anchor = { key: curKey(), off: null, head: null }; }
  function anchored(x: number[]): number[] {
    if (anchor.key !== curKey()) anchorReset();
    const off = anchor.off;
    return off ? x.map((a, i) => a - off[i]) : x;
  }
  function startAnchor(now: number): void {
    anchorWanted = false;
    if (!started || calibrating || test || settings.inputMode !== 'gaze' || !settings.gazeModel || isOverlayOpen() || anchoring) return;
    anchoring = { since: now, samples: [] };
    lastAnchorAt = now;
    gazeTarget = null;
    $('center').classList.add('anchor');
    status('Olhe para o centro da tela por um instante…');
  }
  function endAnchor(now: number, ok: boolean): void {
    anchoring = null;
    lastAnchorAt = now;
    $('center').classList.remove('anchor');
    freshStart();
    status(ok ? '' : 'Não deu para recentrar. Fique de frente para a câmera.');
  }
  function anchorFrame(f: Frame, now: number): void {
    const a = anchoring!;
    const m = settings.gazeModel;
    if (!$('status').textContent?.startsWith('Olhe para o centro')) status('Olhe para o centro da tela por um instante…');
    if (!m) return endAnchor(now, false);
    // Só olhos abertos (pelo limite do centro).
    if (f.features && f.blink < closeThreshold(m, CENTER)) a.samples.push({ t: now, v: f.features });
    const el = now - a.since;
    if (el < 1300) return;
    const use = a.samples.filter((s) => s.t >= a.since + 600).map((s) => s.v);
    if (use.length < 6) { if (el > 4500) endAnchor(now, false); return; }
    const med = use[0].map((_, d) => median(use.map((u) => u[d])));
    // Se pela correção atual ela olhava com certeza para um canto, não estava no centro: não mexe.
    const cur = anchored(med);
    const k = classify(m, cur);
    const dc = distance(m, cur, CENTER);
    if (k !== null && k !== CENTER && distance(m, cur, k) < 0.5 * dc) {
      if (el > 4500) return endAnchor(now, false);
      a.since = now - 600; a.samples = []; return;
    }
    const c = m.centroids[CENTER];
    anchor = { key: curKey(), off: med.map((x, d) => x - c[d]), head: headSum.length ? { x: avgOf(headSum, 'x'), y: avgOf(headSum, 'y'), w: avgOf(headSum, 'w') } : null };
    endAnchor(now, true);
  }

  function onFrame(f: Frame): void {
    lastFrameAt = performance.now();
    const eye = $('eye');
    eye.style.setProperty('--b', '0');
    if (!f.face || !f.features) {
      if (!faceLostSince) faceLostSince = f.now;
      if (f.now - faceLostSince > 600 && !anchoring) status('Rosto não encontrado. Fique de frente para a câmera.');
      gazeTarget = null;
      smoother.reset();
      frameHook?.(f, null);
      return;
    }
    if (faceLostSince) {
      // O rosto voltou: recomeça limpo na hora (nada de piscada "presa" de quando saiu)
      // e, se ficou fora mais de 1 segundo, recentra.
      const away = f.now - faceLostSince;
      if (away > 600) status('');
      faceLostSince = 0;
      freshStart();
      if (away > 1000) anchorWanted = true;
    }
    if (f.head) {
      headSum.push(f.head);
      if (headSum.length > 15) headSum.shift();
      if (settings.inputMode === 'gaze' && !calibrating && f.now - lastHeadCheck > 1000) {
        lastHeadCheck = f.now;
        const avg = { x: avgOf(headSum, 'x'), y: avgOf(headSum, 'y'), w: avgOf(headSum, 'w') };
        // Cabeça bem longe de onde estava no último recentrar (ou na calibração): recentra.
        const ref = anchor.key === curKey() && anchor.head ? anchor.head : settings.gazeModel?.head;
        if (ref && ref.w && headSum.length >= 10 && f.now - lastAnchorAt > 5000) {
          const dx = Math.abs(avg.x - ref.x) / ref.w, dy = Math.abs(avg.y - ref.y) / ref.w, sc = avg.w / ref.w;
          if (dx > 0.12 || dy > 0.12 || sc < 0.9 || sc > 1.11) anchorWanted = true;
        }
        // Depois de recentrar, a referência é a posição do recentrar (essa já está compensada).
        let warn = headWarning(anchor.key === curKey() && anchor.head ? anchor.head : settings.gazeModel?.head, avg);
        // Muitos saltos na íris com a cabeça parada: quase sempre reflexo nos óculos ou pouca luz.
        if (!warn && smoother.jitter > 0.25) {
          warn = settings.glasses
            ? `Reflexo nos óculos? Incline ${deviceName() === 'celular' ? 'o celular' : 'a tela'} um pouco ou mude a luz de lugar.`
            : 'Imagem tremida: coloque mais luz de frente para o rosto.';
        }
        // Longe demais só o recentrar não resolve: o aviso continua.
        if (warn !== headMsg && !anchoring) { headMsg = warn; status(warn); }
      }
    }
    if (anchorWanted && !anchoring) startAnchor(f.now);
    if (anchoring) { anchorFrame(f, f.now); frameHook?.(f, null); return; }

    const model = settings.gazeModel;
    // Olhando para baixo a pálpebra desce. Os sinais só ficam de fora com os olhos fechados de
    // verdade (acima do limite mais alto, o dos cantos de baixo); assim o olhar consegue
    // chegar aos cantos de baixo e o limite da piscada passa a ser o deles.
    const thrMax = calibrating ? calThr : Math.max(...Array.from({ length: N_CLASSES }, (_, k) => closeThreshold(model, k)));
    let v: number[] | null = null;
    let stable: number | null = null;
    if (f.blink < thrMax) {
      smoother.scale = featureScale(model);
      v = smoother.smooth(calibrating || !model ? f.features : anchored(f.features), f.now);
      if (!calibrating && settings.inputMode === 'gaze' && model) {
        stable = smoother.push(classify(model, v), f.now);
        lastCls = stable ?? CENTER;
      }
    }
    const thr = calibrating ? calThr : closeThreshold(model, lastCls);
    const b = blink.update(f.blink, f.now, thr);
    eye.style.setProperty('--b', String(b.progress));
    if (blinkMode() && started && !calibrating && !isOverlayOpen()) {
      const g = gesture.update(f.blink, f.now, thr);
      eye.style.setProperty('--b', String(g.progress));
      // Guarda o foco de ~250 ms antes de os olhos começarem a fechar.
      // Vale o que estava aceso um instante antes de fechar (ao fechar, a íris desce).
      if (g.started && !gesture.pending) {
        const e = focusBefore(gesture.closedAt - 150);
        heldFocus = e.armed ? e.f : null;
        undoOk = e.f !== null;
      }
      if (g.event === 'single' && heldFocus !== null) { const k = heldFocus; heldFocus = null; choose(k, true); }
      else if (g.event === 'double' && undoOk) { heldFocus = null; undoStep(); }
      else if (g.event) heldFocus = null;
    }
    // A piscada longa só escolhe na varredura. No modo olhar, fechar os olhos
    // para descansar nunca pode acionar um botão.
    if (b.long && settings.blinkSelect && settings.inputMode === 'scan') scanSelect();
    // No modo esquerda e direita, a piscada longa só recomeça a lista (não fala nada).
    else if (b.long && isDuo() && settings.inputMode === 'gaze' && !blinkMode() && !calibrating && !duo.atStart) {
      duo.reset();
      render();
      status('Voltou para a lista completa.');
    }
    // Olhos fechados: sem alvo.
    if (b.closed || !v) { frameHook?.(f, null); gazeTarget = null; return; }
    frameHook?.(f, v);
    featLog.push({ t: f.now, v: [...v] });
    while (featLog.length && f.now - featLog[0].t > 2500) featLog.shift();
    if (settings.inputMode === 'gaze' && model && !calibrating) {
      gazeTarget = isDuo() ? sideOf(stable) : stable;
    }
  }

  // Uma ligação por vez: Começar pede a câmera em dois lugares, e duas ligações juntas
  // deixavam duas câmeras analisando o rosto ao mesmo tempo (metade da velocidade).
  let cameraStarting: Promise<boolean> | null = null;
  function ensureCamera(): Promise<boolean> {
    if (camera?.running) return Promise.resolve(true);
    cameraStarting ??= startCamera().finally(() => { cameraStarting = null; });
    return cameraStarting;
  }
  async function startCamera(): Promise<boolean> {
    try {
      if (!camera) {
        let mod: typeof import('./camera');
        try {
          mod = await import('./camera');
        } catch {
          // Arquivo antigo depois de uma atualização: recarrega a página uma vez.
          let tried = '1';
          try { tried = sessionStorage.getItem('olhar.reload') ?? ''; sessionStorage.setItem('olhar.reload', '1'); } catch { /* sem armazenamento */ }
          if (!tried) location.reload();
          throw new Error('não foi possível carregar o leitor de rosto. Feche e abra o app de novo.');
        }
        camera = new mod.Camera($<HTMLVideoElement>('video'), onFrame);
      }
      await camera.start((m) => { status(m); $('camInfo').textContent = m; });
      lastFrameAt = performance.now();
      $('eye').classList.add('on');
      updateCamUi();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const nice = /Permission|NotAllowed/i.test(msg) ? 'Permissão da câmera negada. Libere a câmera nas configurações do navegador.' : `Não foi possível ligar a câmera: ${msg}`;
      status(nice);
      $('camInfo').textContent = nice;
      return false;
    }
  }
  function stopCamera(): void {
    camera?.stop();
    $('eye').classList.remove('on');
    gazeTarget = null;
    updateCamUi();
  }
  function updateCamUi(): void {
    $('camBtn').textContent = camera?.running ? 'Desligar câmera' : 'Ligar câmera';
    const base = !window.isSecureContext
      ? 'A câmera só funciona quando o app é aberto por um endereço https.'
      : (settings.gazeModel ? 'Olhar calibrado' : 'Olhar ainda não calibrado')
        + ` (${settings.glasses ? 'com' : 'sem'} óculos${isMobile() ? `, celular ${settings.landscape ? 'deitado' : 'em pé'}` : ', notebook'}).`;
    const diag = camera?.running
      ? ` Câmera: ${camera.fps} quadros/s, ${camera.delegate === 'GPU' ? 'placa de vídeo' : 'processador'}${camera.errors ? `, ${camera.errors} erros (${camera.lastError.slice(0, 80)})` : ''}.`
      : '';
    $('camInfo').textContent = base + diag;
  }
  // No iPhone, depois de bloquear a tela ou trocar de app, o vídeo da câmera pode parar.
  // Sem quadros por 5 s com a tela à vista: religa a câmera sozinho.
  setInterval(() => {
    if (!started || !camera?.running || document.visibilityState !== 'visible') return;
    if (performance.now() - lastFrameAt < 5000) return;
    lastFrameAt = performance.now();
    status('Religando a câmera…');
    camera.stop();
    void ensureCamera().then((ok) => { if (ok) status(''); });
  }, 2500);
  // Atualiza o diagnóstico enquanto os ajustes estão abertos.
  setInterval(() => { if ($('settings').classList.contains('show')) updateCamUi(); }, 2000);

  // ---------- Laço principal: tempo de permanência ----------
  function tick(now: number): void {
    if (started && !isOverlayOpen() && settings.inputMode !== 'scan') {
      const target = settings.inputMode === 'gaze' ? gazeTarget : settings.inputMode === 'tobii' ? steady.update(hover, now) : hover;
      if (blinkMode()) {
        // Modo piscada: o olhar só acende. Com os olhos fechados, fica aceso o que estava antes.
        if (target !== armTarget) { armTarget = target; armSince = now; }
        // Olhos fechados também deixam sem alvo, mas piscar não é sair do canto.
        if (leaveCorner !== null && target !== leaveCorner && !(target === null && blink.closed)) leaveCorner = null;
        const locked = leaveCorner !== null;
        if (locked) armSince = now;
        const p = target === null || locked ? 0 : Math.min(1, (now - armSince) / armMs());
        focusLog.push({ t: now, f: target, armed: p >= 1 });
        while (focusLog.length && now - focusLog[0].t > 3000) focusLog.shift();
        // Enchendo = olhar firmando; cheio = pronta para a piscada.
        if (gesture.closed || gesture.pending) setFocus(heldFocus, heldFocus === null ? 0 : 1);
        else setFocus(target, p);
        corners.forEach((el) => el.classList.toggle('ready', p >= 1 && el.classList.contains('focus')));
        $('center').classList.toggle('wait', locked);
      } else {
        const u = dwell.update(target, now);
        setFocus(u.focus, u.progress);
        // Depois de uma escolha, o centro pisca até o olhar voltar para ele.
        $('center').classList.toggle('wait', u.waitingCenter && settings.inputMode !== 'mouse');
        if (u.selected !== null) choose(u.selected, settings.inputMode === 'gaze');
      }
    }
    // Sem escolha por 20 s no meio da divisão, volta para a lista completa.
    if (started && isDuo() && !duo.atStart && now - duoLastAt > 20000) {
      duo.reset();
      render();
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- Calibração ----------
  let calibrating = false;
  // Cada canto é calibrado em dois lugares (perto do rótulo e no meio do botão),
  // para valer para o botão inteiro. O centro aparece três vezes.
  const LABEL_POS: [number, number][] = [[16, 13], [84, 13], [16, 75], [84, 75], [50, 50]];
  const MID_POS: [number, number][] = [[26, 28], [74, 28], [30, 86], [70, 86], [50, 50]];
  const DEEP_POS: [number, number][] = [[8, 6], [92, 6], [8, 94], [92, 94], [50, 50]];
  const CAL_STEPS: [number, [number, number][]][] = [
    [CENTER, LABEL_POS], [0, LABEL_POS], [1, LABEL_POS], [3, LABEL_POS], [2, LABEL_POS],
    [CENTER, LABEL_POS], [0, MID_POS], [1, MID_POS], [3, MID_POS], [2, MID_POS],
    [CENTER, LABEL_POS], [2, LABEL_POS], [3, LABEL_POS], [1, LABEL_POS], [0, LABEL_POS],
    // Os cantos de baixo são os mais difíceis (a pálpebra cobre a íris): mais pontos neles.
    [2, DEEP_POS], [3, DEEP_POS], [2, MID_POS], [3, MID_POS],
  ];
  const CORNER_NAMES = ['superior esquerdo', 'superior direito', 'inferior esquerdo', 'inferior direito', 'centro'];

  /** Coleta as amostras de um ponto, mostrando o progresso no próprio ponto. */
  async function capturePoint(k: number, pos: [number, number][], isCancelled: () => boolean, heads: Head[], lids: number[]): Promise<number[][]> {
    const dot = $('dot');
    const [x, y] = pos[k];
    dot.style.left = `${x}%`; dot.style.top = `${y}%`;
    dot.className = '';
    dot.textContent = '';
    dot.style.setProperty('--c', '0');
    await wait(900);
    dot.className = 'collect';
    const got: number[][] = [];
    const levels: number[] = [];
    calThr = 0.5;
    const t0 = performance.now();
    const NEED = 25;
    await new Promise<void>((res) => {
      const finish = () => { frameHook = null; clearInterval(guard); res(); };
      const guard = window.setInterval(() => {
        if (isCancelled() || performance.now() - t0 > 7000) finish();
      }, 200);
      frameHook = (f, v) => {
        // Nível da pálpebra neste ponto: olhando para baixo ela desce sem ser piscada.
        if (f.face) {
          levels.push(f.blink);
          if (levels.length >= 4) calThr = Math.min(0.85, Math.max(0.5, median(levels) + 0.3));
        }
        if (v) { got.push([...v]); if (f.head) heads.push(f.head); }
        dot.style.setProperty('--c', String(Math.min(1, got.length / NEED)));
        if (isCancelled() || got.length >= NEED || performance.now() - t0 > 7000) finish();
      };
    });
    if (got.length >= 10) lids.push(median(levels));
    return got;
  }

  async function showMark(ok: boolean, text: string): Promise<void> {
    const dot = $('dot');
    dot.className = ok ? 'ok' : 'retry';
    dot.textContent = ok ? '✓' : '!';
    $('calMsg').textContent = text;
    $('calMsg').className = 'low';
    confirmSound(ok);
    await wait(ok ? 450 : 1600);
    $('calMsg').textContent = '';
  }

  let calibrationAsked = false;
  async function calibrate(): Promise<void> {
    // Enquanto a câmera liga, outro pedido não pode abrir uma segunda calibração.
    if (calibrating || calibrationAsked) return;
    calibrationAsked = true;
    const ok = await ensureCamera();
    calibrationAsked = false;
    if (!ok) return;
    calibrating = true;
    // Um recentrar em andamento seguraria os quadros da calibração.
    anchoring = null; anchorWanted = false;
    $('center').classList.remove('anchor');
    closeSettings();
    const ov = $('calib'), dot = $('dot'), msg = $('calMsg');
    ov.classList.add('show');
    const classSamples: number[][][] = Array.from({ length: N_CLASSES }, () => []);
    const steps: { k: number; pos: [number, number][]; samples: number[][] }[] = [];
    const heads: Head[] = [];
    const lids: number[][] = Array.from({ length: N_CLASSES }, () => []);
    let cancelled = false;
    const isCancelled = () => cancelled;
    $('calCancel').onclick = () => { cancelled = true; };
    msg.className = '';
    msg.textContent = 'Olhe para o ponto amarelo sem mexer a cabeça. Cada ponto mostra um ✓ quando for captado.'
      + (settings.glasses ? ' De óculos: confira se não há reflexo de luz nas lentes.' : '');
    dot.className = ''; dot.textContent = '';
    dot.style.left = '50%'; dot.style.top = '50%';
    say('Olhe para o ponto amarelo.');
    await wait(3000);
    msg.textContent = '';

    let provisional: Model | null = null;
    const runStep = async (k: number, pos: [number, number][]): Promise<number[][] | null> => {
      for (let attempt = 1; attempt <= 3 && !cancelled; attempt++) {
        const got = await capturePoint(k, pos, isCancelled, heads, lids[k]);
        if (cancelled) return null;
        const r = acceptPoint(got, k, provisional);
        if (r.ok) {
          await showMark(true, '');
          return got;
        }
        if (attempt === 3) {
          // Depois de três tentativas, segue com o que tiver, se der.
          if (got.length >= 10) { await showMark(false, 'Ponto fraco. Seguindo, ele será conferido no fim.'); return got; }
          await showMark(false, 'Não consegui captar este ponto.');
          return null;
        }
        await showMark(false, r.reason === 'poucas'
          ? 'Não vi o rosto direito. Olhe de novo para o ponto.'
          : 'O olhar pareceu ir para outro lugar. Olhe de novo para o ponto.');
      }
      return null;
    };

    for (let i = 0; i < CAL_STEPS.length && !cancelled; i++) {
      const [k, pos] = CAL_STEPS[i];
      $('calStep').textContent = `Ponto ${i + 1} de ${CAL_STEPS.length}`;
      const got = await runStep(k, pos);
      if (got) { classSamples[k].push(...got); steps.push({ k, pos, samples: got }); }
      // Depois da primeira volta, um modelo provisório confere os próximos pontos.
      if (i >= 4) {
        try { provisional = train(classSamples); } catch { provisional = null; }
      }
    }

    // Verificação final: cada ponto é conferido com a calibração completa.
    let model: Model | null = null;
    const head = () => (heads.length ? { x: avgOf(heads, 'x'), y: avgOf(heads, 'y'), w: avgOf(heads, 'w') } : undefined);
    if (!cancelled) {
      try { model = train(classSamples, head()); } catch { model = null; }
      if (model) {
        const weak = steps.filter((s) => pointAccuracy(model!, s.samples, s.k) < 0.7);
        if (weak.length && weak.length <= 6) {
          msg.className = ''; dot.className = ''; dot.textContent = '';
          msg.textContent = `Conferindo: vou repetir ${weak.length} ${weak.length === 1 ? 'ponto' : 'pontos'}.`;
          await wait(1800);
          msg.textContent = '';
          provisional = model;
          $('calStep').textContent = 'Repetindo pontos fracos';
          for (const s of weak) {
            if (cancelled) break;
            const got = await runStep(s.k, s.pos);
            if (got) {
              const arr = classSamples[s.k];
              // Troca as amostras fracas pelas novas.
              for (const v of s.samples) { const j = arr.indexOf(v); if (j >= 0) arr.splice(j, 1); }
              arr.push(...got);
              s.samples = got;
            }
          }
          try { model = train(classSamples, head()); } catch { /* mantém o anterior */ }
        }
      }
    }

    frameHook = null;
    dot.className = ''; dot.textContent = '';
    $('calStep').textContent = '';
    if (cancelled) {
      ov.classList.remove('show');
      calibrating = false;
      applyMode();
      return status('Calibração cancelada.');
    }
    if (!model) {
      ov.classList.remove('show');
      calibrating = false;
      applyMode();
      return status('Não deu para calibrar: o rosto sumiu muitas vezes. Tente com mais luz.');
    }

    // Equilibra os cantos (o mais fraco ganha um empurrão) antes do resumo.
    try { model.bias = tuneBias(model, classSamples); } catch { /* segue sem ajuste */ }
    // Resumo por canto.
    const perCorner = [0, 1, 2, 3, CENTER].map((k) => {
      const ss = steps.filter((s) => s.k === k).flatMap((s) => s.samples);
      return Math.round(pointAccuracy(model!, ss, k) * 100);
    });
    const worst = Math.min(...perCorner.slice(0, 4));
    model.summary = perCorner;
    msg.className = '';
    msg.innerHTML = '';
    const title = document.createElement('b');
    title.textContent = worst >= 85 ? 'Calibração verificada ✓' : 'Calibração feita, com cantos fracos';
    msg.append(title);
    perCorner.forEach((p, k) => {
      const line = document.createElement('div');
      line.textContent = `${p >= 85 ? '✓' : '!'} ${CORNER_NAMES[k]}: ${p}%`;
      msg.append(line);
    });
    await wait(3500);
    msg.textContent = '';
    ov.classList.remove('show');
    calibrating = false;

    model.blinkBase = lids.map((l) => (l.length ? median(l) : 0));
    settings = storeModel(settings, model);
    anchorReset();
    settings.inputMode = 'gaze';
    saveSettings(store, settings);
    smoother.reset();
    dwell.reset();
    applyMode();
    status(worst >= 85
      ? (settings.confirm === 'blink' ? 'Pronto! Olhe até a opção encher e pisque.' : 'Pronto! Olhe para um botão para escolher.')
      : 'Alguns cantos ficaram fracos. Ajuste a luz e a posição e calibre de novo.');
    // Se o celular girou durante a calibração, passa agora para a posição certa.
    syncOrientation();
  }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // ---------- Teste de precisão ----------
  let test: { trial: number; total: number; hits: number; target: number; timer?: number; order: number[]; result: TestResult } | null = null;
  /** 20 alvos, 5 por canto, em ordem embaralhada sem repetir o mesmo canto seguido. */
  function testOrder(): number[] {
    for (;;) {
      const a = [0, 1, 2, 3].flatMap((k) => [k, k, k, k, k]);
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      if (a.every((x, i) => i === 0 || x !== a[i - 1])) return a;
    }
  }
  function testButtons(): Button[] {
    return [0, 1, 2, 3].map((i) =>
      i === test!.target
        ? { label: 'Olhe aqui', action: { type: 'clear' }, kind: 'answer' as const }
        : { label: '', action: { type: 'clear' }, kind: 'back' as const });
  }
  function nextTarget(): void {
    if (!test) return;
    if (test.trial >= test.total) return finishTest();
    test.trial++;
    test.target = test.order[test.trial - 1];
    clearTimeout(test.timer);
    // Sem escolha em 8 s: conta como "nenhum" para este alvo.
    test.timer = window.setTimeout(() => { if (test) { recordTest(test.target, 4); nextTarget(); } }, 8000);
    render();
  }
  function recordTest(target: number, chosen: number): void {
    if (!test) return;
    test.result.total[target]++;
    test.result.confusion[target][chosen]++;
    if (chosen === target) { test.hits++; test.result.hits[target]++; }
  }
  function testChoose(i: number): void {
    if (!test) return;
    recordTest(test.target, i);
    nextTarget();
  }
  async function startTest(): Promise<void> {
    // Com o Tobii o teste usa o cursor: não precisa de câmera nem da calibração do app.
    const tobii = settings.inputMode === 'tobii';
    if (!tobii) {
      if (!settings.gazeModel) { $('camInfo').textContent = 'Calibre o olhar antes do teste.'; return; }
      if (!(await ensureCamera())) return;
    }
    // Fecha antes de trocar o modo: fechar relê o formulário, que ainda pode estar em varredura.
    closeSettings();
    if (!tobii) settings.inputMode = 'gaze';
    applyMode();
    test = { trial: 0, total: 20, hits: 0, target: -1, order: testOrder(), result: emptyTest() };
    nextTarget();
  }
  function finishTest(): void {
    if (!test) return;
    clearTimeout(test.timer);
    const { hits, total, result } = test;
    test = null;
    saveTest(store, result);
    render();
    const ok = hits >= 18;
    state = { ...state, lastSpoken: `Teste: ${hits} de ${total}.` };
    render();
    status(ok ? 'Boa precisão para usar o olhar.' : settings.inputMode === 'tobii' ? 'Precisão baixa: refaça a calibração no programa da Tobii.' : 'Precisão baixa: recalibre ou use a varredura com piscada longa.');
  }

  // ---------- Modos ----------
  const needsCamera = () => settings.inputMode === 'gaze' || (settings.inputMode === 'scan' && settings.blinkSelect);
  function applyMode(): void {
    stopScan();
    dwell.reset();
    dwell.dwellMs = settings.dwellMs;
    // No olhar, o botão primeiro só acende (tempo para ler), depois começa a encher.
    dwell.readMs = settings.inputMode === 'gaze' || settings.inputMode === 'tobii' ? 600 : 0;
    steady.reset();
    $('gear').textContent = settings.inputMode === 'tobii' ? 'Ajustes (segure)' : 'Ajustes';
    blink.longMs = settings.blinkMs;
    setFocus(null, 0);
    if (settings.inputMode === 'scan') startScan();
    if (settings.inputMode === 'gaze' && !settings.gazeModel) status('Olhar não calibrado: em Ajustes, toque em Calibrar o olhar.');
    // A câmera acompanha o modo: olhar e varredura com piscada precisam dela; os outros, não.
    if (needsCamera()) { if (started) void ensureCamera(); }
    else if (camera?.running && !calibrating) stopCamera();
  }

  // ---------- Ajustes ----------
  const isOverlayOpen = () => document.querySelector('.overlay.show') !== null;
  function openSettings(): void {
    if (test) { clearTimeout(test.timer); test = null; render(); }
    stopScan();
    fillForm();
    showTab('basico');
    $('settings').classList.add('show');
  }
  function closeSettings(): void {
    if ($('settings').classList.contains('show')) readForm();
    saveSettings(store, settings);
    aiFor = ''; aiCache.clear();
    elWarned = false;
    if (started) prefetchPhrases();
    $('settings').classList.remove('show');
    duo.reset(duoAll());
    // O aviso de antes pode ser do modo antigo (como a dica da piscada).
    status('');
    applyMode();
    render();
    gesture.reset(); heldFocus = null; leaveCorner = null; applyBlinkFirm();
    // Trocou para um perfil (com ou sem óculos) ainda sem calibração: calibra agora.
    if (started && settings.inputMode === 'gaze' && !settings.gazeModel && !calibrating) void calibrate();
  }
  // Com o Tobii, o auto clique pode cair no botão Ajustes enquanto a pessoa descansa o olhar no
  // centro. Por isso, nesse modo, só abre segurando o botão do mouse (ou com a tecla A).
  let gearHold: number | undefined;
  $('gear').addEventListener('click', (e) => { e.stopPropagation(); if (settings.inputMode !== 'tobii') openSettings(); });
  $('gear').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    clearTimeout(gearHold);
    if (settings.inputMode === 'tobii') gearHold = window.setTimeout(openSettings, 800);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => $('gear').addEventListener(t, () => clearTimeout(gearHold)));
  $('closeSet').addEventListener('click', closeSettings);
  // ---------- Notebook: textos, cursor, teclado do cuidador ----------
  const NOTEBOOK_TIP = 'O cuidador deixa o notebook de frente para o rosto e clica em Começar. Na primeira vez, o app calibra o olhar sozinho.';
  if (!isMobile()) {
    $('calTip').textContent = 'Notebook firme, tela de frente para o rosto, a uns 50 a 70 cm. A câmera deve ficar na altura dos olhos: se ficar bem acima, as pálpebras escondem os olhos quando ela olha para baixo (apoie o notebook em livros ou num suporte). Luz de frente, nunca uma janela atrás da pessoa. Ela só precisa olhar para o ponto amarelo.';
  }
  // Quem lê o olhar: a webcam ou o Tobii. Só no computador; é o mesmo ajuste de Avançado, à mão.
  const modeRadio = (v: string) => document.querySelector<HTMLInputElement>(`input[name=mode][value=${v}]`)!;
  function syncReader(): void {
    const mode = document.querySelector<HTMLInputElement>('input[name=mode]:checked')?.value;
    document.querySelectorAll<HTMLInputElement>('input[name=reader]').forEach((r) => { r.checked = r.value === mode; });
    document.querySelectorAll<HTMLElement>('.camOnly').forEach((el) => { el.hidden = mode === 'tobii'; });
    $('tobiiHelp').hidden = mode !== 'tobii';
  }
  function syncStart(): void {
    const tobii = settings.inputMode === 'tobii';
    $('readerBtn').textContent = tobii ? 'Usar a webcam em vez do Tobii' : 'Usar com o Tobii';
    if (tobii) $('startTip').textContent = 'Usando o Tobii: ligue o Mouse Emulation no programa da Tobii, confira se o cursor segue o olhar e clique em Começar.';
    else if (!isMobile()) $('startTip').textContent = NOTEBOOK_TIP;
  }
  document.querySelectorAll<HTMLInputElement>('input[name=reader]').forEach((r) => r.addEventListener('change', () => {
    modeRadio(r.value).checked = true;
    syncReader();
  }));
  document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => r.addEventListener('change', syncReader));
  $('readerBtn').hidden = isMobile();
  $('readerBox').hidden = isMobile();
  $('readerBtn').addEventListener('click', () => {
    settings.inputMode = settings.inputMode === 'tobii' ? 'gaze' : 'tobii';
    saveSettings(store, settings);
    status('');
    applyMode();
    syncStart();
  });
  syncStart();
  // O cursor do mouse some quando ninguém mexe nele (no modo olhar ele só atrapalha a vista).
  let cursorTimer: number | undefined;
  window.addEventListener('mousemove', () => {
    document.body.classList.remove('nocursor');
    clearTimeout(cursorTimer);
    cursorTimer = window.setTimeout(() => {
      if (started && settings.inputMode !== 'mouse' && settings.inputMode !== 'tobii' && !isOverlayOpen()) document.body.classList.add('nocursor');
    }, 2500);
  });
  // Esc fecha os Ajustes; R recentra (atalhos do cuidador no teclado).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('settings').classList.contains('show')) closeSettings();
    else if ((e.key === 'a' || e.key === 'A') && settings.inputMode === 'tobii' && started && !isOverlayOpen()) openSettings();
    else if ((e.key === 'r' || e.key === 'R') && !isOverlayOpen() && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
      anchorWanted = true;
    }
  });
  $('anchorBtn').addEventListener('click', () => { closeSettings(); anchorWanted = true; });

  $('setForm').addEventListener('submit', (e) => e.preventDefault());

  // Ajustes em abas: cada assunto numa página curta, com as abas sempre à vista.
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('#setTabs button')];
  function showTab(name: string): void {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    document.querySelectorAll<HTMLElement>('.page').forEach((p) => { p.hidden = p.id !== `tab-${name}`; });
    $('setBody').scrollTop = 0;
  }
  tabs.forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab!)));

  function fillForm(): void {
    const f = $<HTMLFormElement>('setForm');
    (f.querySelector(`input[name=mode][value=${settings.inputMode}]`) as HTMLInputElement).checked = true;
    syncReader();
    $<HTMLInputElement>('blinkSelect').checked = settings.blinkSelect;
    document.querySelectorAll<HTMLInputElement>('input[name=layout]').forEach((r) => { r.checked = r.value === settings.layout; });
    document.querySelectorAll<HTMLInputElement>('input[name=confirm]').forEach((r) => { r.checked = r.value === settings.confirm; });
    document.querySelectorAll<HTMLInputElement>('input[name=writeLayout]').forEach((r) => { r.checked = r.value === settings.writeLayout; });
    $<HTMLInputElement>('aiKey').value = settings.aiKey;
    const am = $<HTMLSelectElement>('aiModel');
    am.replaceChildren(...AI_MODELS.map((m) => { const o = document.createElement('option'); o.value = m.id; o.textContent = m.label; return o; }));
    am.value = settings.aiModel;
    $('aiInfo').textContent = settings.aiKey ? 'IA ligada.' : 'IA desligada (sem chave).';
    fillPrecision();
    $<HTMLInputElement>('elKey').value = settings.elKey;
    const em = $<HTMLSelectElement>('elModel');
    em.replaceChildren(...ELEVEN_MODELS.map((m) => { const o = document.createElement('option'); o.value = m.id; o.textContent = m.label; return o; }));
    em.value = settings.elModel;
    const ev = $<HTMLSelectElement>('elVoice');
    if (settings.elVoice && ![...ev.options].some((o) => o.value === settings.elVoice)) {
      const o = document.createElement('option'); o.value = settings.elVoice; o.textContent = 'Voz escolhida antes';
      ev.append(o);
    }
    ev.value = settings.elVoice;
    $('elInfo').textContent = useEleven() ? 'Voz da ElevenLabs ligada.' : 'Usando a voz do aparelho.';
    document.querySelectorAll<HTMLInputElement>('input[name=blinkFirm]').forEach((r) => { r.checked = (r.value === 'firme') === settings.blinkFirm; });
    document.querySelectorAll<HTMLInputElement>('input[name=glasses]').forEach((r) => { r.checked = (r.value === 'com') === settings.glasses; });
    $<HTMLInputElement>('blinkMs').value = String(settings.blinkMs);
    $<HTMLInputElement>('dwellMs').value = String(settings.dwellMs);
    syncSpeed();
    $<HTMLInputElement>('scanMs').value = String(settings.scanMs);
    fillVoices();
    const pf = $('phraseFields');
    pf.replaceChildren();
    for (const cat of CATEGORIES) {
      const h = document.createElement('div');
      h.className = 'cat';
      h.textContent = CATEGORY_LABELS[cat];
      pf.append(h);
      settings.phrases[cat].forEach((p, i) => {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = p;
        inp.dataset.cat = cat;
        inp.dataset.i = String(i);
        inp.setAttribute('aria-label', `${CATEGORY_LABELS[cat]}, frase ${i + 1}`);
        pf.append(inp);
      });
    }
    $('storeInfo').textContent = persistent ? 'Os ajustes ficam guardados neste aparelho.' : 'Este navegador não deixa guardar: os ajustes valem até fechar o app.';
    updateOutputs();
    updateCamUi();
  }
  function readForm(): void {
    const g = document.querySelector<HTMLInputElement>('input[name=glasses]:checked');
    if (g && (g.value === 'com') !== settings.glasses) settings = setGlasses(settings, g.value === 'com');
    const f = $<HTMLFormElement>('setForm');
    const mode = (f.querySelector('input[name=mode]:checked') as HTMLInputElement | null)?.value;
    const phrases = structuredClone(settings.phrases);
    f.querySelectorAll<HTMLInputElement>('#phraseFields input').forEach((inp) => {
      phrases[inp.dataset.cat as keyof typeof phrases][Number(inp.dataset.i)] = inp.value;
    });
    settings = normalize({
      ...settings,
      inputMode: mode,
      blinkSelect: $<HTMLInputElement>('blinkSelect').checked,
      layout: (f.querySelector('input[name=layout]:checked') as HTMLInputElement | null)?.value,
      confirm: (f.querySelector('input[name=confirm]:checked') as HTMLInputElement | null)?.value,
      blinkFirm: (f.querySelector('input[name=blinkFirm]:checked') as HTMLInputElement | null)?.value === 'firme',
      aiKey: $<HTMLInputElement>('aiKey').value,
      elKey: $<HTMLInputElement>('elKey').value,
      elVoice: $<HTMLSelectElement>('elVoice').value,
      elModel: $<HTMLSelectElement>('elModel').value,
      writeLayout: (f.querySelector('input[name=writeLayout]:checked') as HTMLInputElement | null)?.value,
      aiModel: $<HTMLSelectElement>('aiModel').value,
      blinkMs: Number($<HTMLInputElement>('blinkMs').value),
      dwellMs: Number($<HTMLInputElement>('dwellMs').value),
      scanMs: Number($<HTMLInputElement>('scanMs').value),
      // Lista ainda vazia (vozes carregando): mantém a voz escolhida antes.
      voiceURI: $<HTMLSelectElement>('voice').value || settings.voiceURI,
      phrases,
    });
  }
  const sec = (ms: number) => `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;
  function updateOutputs(): void {
    $('dwellOut').textContent = sec(Number($<HTMLInputElement>('dwellMs').value));
    $('scanOut').textContent = sec(Number($<HTMLInputElement>('scanMs').value));
    $('blinkOut').textContent = sec(Number($<HTMLInputElement>('blinkMs').value));
  }
  ['dwellMs', 'scanMs', 'blinkMs'].forEach((id) => $(id).addEventListener('input', () => { updateOutputs(); syncSpeed(); }));
  // Botões simples Devagar/Normal/Rápido controlam o mesmo tempo do controle exato.
  function syncSpeed(): void {
    const ms = Number($<HTMLInputElement>('dwellMs').value);
    document.querySelectorAll<HTMLInputElement>('input[name=speed]').forEach((r) => { r.checked = Number(r.value) === ms; });
  }
  document.querySelectorAll<HTMLInputElement>('input[name=speed]').forEach((r) => r.addEventListener('change', () => {
    $<HTMLInputElement>('dwellMs').value = r.value;
    updateOutputs();
  }));

  function fillVoices(): void {
    const sel = $<HTMLSelectElement>('voice');
    const voices = ptVoices();
    sel.replaceChildren();
    for (const v of voices) {
      const o = document.createElement('option');
      o.value = v.voiceURI;
      const g = voiceGender(v);
      o.textContent = `${v.name} (${v.lang})${g === 'f' ? ' · feminina' : g === 'm' ? ' · masculina' : ''}${v.localService ? '' : ' · precisa de internet'}`;
      sel.append(o);
    }
    const cur = pickVoice(settings.voiceURI);
    if (cur) sel.value = cur.voiceURI;
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('voiceInfo').textContent = voices.length
      ? (ios ? 'No iPhone, tire do modo silencioso e aumente o volume. ' : '') + 'Prefira uma voz sem a marca “precisa de internet”.'
      : 'Nenhuma voz em português encontrada. Instale uma voz em português nas configurações do aparelho' + (isMobile() ? '.' : ' (no Windows: Configurações > Hora e idioma > Fala > Adicionar vozes > Português (Brasil)).');
  }
  onVoicesReady(() => {
    if ($('settings').classList.contains('show')) fillVoices();
    const noVoice = 'Sem voz em português neste aparelho. Veja em Ajustes.';
    if (started && !ptVoices().length && 'speechSynthesis' in window && speechSynthesis.getVoices().length) status(noVoice);
    else if ($('status').textContent === noVoice && ptVoices().length) status('');
  });

  // ---------- Precisão: resumo nos Ajustes e relatório para copiar ----------
  function precisionReport(): string[] {
    const m = settings.gazeModel;
    const lines: string[] = [];
    if (settings.inputMode === 'tobii') lines.push('Olhar lido pelo Tobii (cursor do Windows).');
    lines.push(`Aparelho: ${deviceName()}. Perfil: ${settings.glasses ? 'com' : 'sem'} óculos, ${settings.landscape ? 'deitado' : 'em pé'}; escolha: ${settings.confirm === 'blink' ? 'olhar e piscar' : 'só olhar'}; tela: ${settings.layout === 'duo' ? 'esquerda e direita' : 'quatro cantos'}.`);
    if (m?.summary) lines.push(`Calibração (acerto por canto): ${['sup. esq.', 'sup. dir.', 'inf. esq.', 'inf. dir.', 'centro'].map((n, k) => `${n} ${m.summary![k]}%`).join(', ')}.`);
    else lines.push(m ? 'Calibração sem resumo (feita numa versão anterior).' : 'Sem calibração neste perfil.');
    if (m) lines.push(`Ajustes automáticos com o uso: ${m.adapted ?? 0}.`);
    const t = loadTest(store);
    if (t) {
      lines.push(`Último teste (${t.date}): ${testLines(t).join('; ')}.`);
      const c = confusionLines(t);
      if (c.length) lines.push(`Erros do teste: ${c.join('; ')}.`);
    } else lines.push('Nenhum teste de precisão feito ainda.');
    lines.push(`Uso desde ${usage.since}: ${usageLines(usage).join('; ')}.`);
    if (camera?.running) lines.push(`Câmera: ${camera.fps} quadros/s, ${camera.delegate === 'GPU' ? 'placa de vídeo' : 'processador'}${camera.errors ? `, ${camera.errors} erros` : ''}.`);
    lines.push(`Aparelho: ${navigator.userAgent.replace(/\s+/g, ' ').slice(0, 140)}.`);
    return lines;
  }
  function fillLearn(): void {
    const lines = learnedLines(state.learned);
    $('learnInfo').textContent = lines.length ? `Mais ditas: ${lines.join(' · ')}` : 'Ainda nada aprendido.';
  }
  $('resetLearn').addEventListener('click', () => {
    state = { ...state, learned: emptyLearned() };
    savedLearned = state.learned; saveLearned(store, state.learned);
    duo.reset(duoAll());
    fillLearn();
  });
  function fillPrecision(): void {
    fillLearn();
    const box = $('precInfo');
    box.replaceChildren(...precisionReport().slice(0, -1).map((l) => { const p = document.createElement('p'); p.textContent = l; return p; }));
  }
  $('testBtn2').addEventListener('click', () => { readForm(); void startTest(); });
  $('copyReport').addEventListener('click', async () => {
    const text = 'Relatório de precisão do Fala pelo Olhar\n' + precisionReport().map((l) => `- ${l}`).join('\n');
    try { await navigator.clipboard.writeText(text); $('copyInfo').textContent = 'Copiado. Cole na conversa para enviar.'; }
    catch { $('copyInfo').textContent = 'Não deu para copiar sozinho: segure o dedo no texto acima e copie.'; }
  });
  $('resetUsage').addEventListener('click', () => { usage = emptyUsage(); saveUsage(store, usage); fillPrecision(); });
  $('elLoad').addEventListener('click', async () => {
    const key = $<HTMLInputElement>('elKey').value.trim();
    const info = $('elInfo');
    if (!key) { info.textContent = 'Cole a chave primeiro.'; return; }
    info.textContent = 'Buscando vozes…';
    try {
      const voices = await listVoices(key);
      const ev = $<HTMLSelectElement>('elVoice');
      const keep = ev.value;
      ev.replaceChildren(...voices.map((v) => {
        const o = document.createElement('option'); o.value = v.id;
        o.textContent = v.name + (v.female ? ' · feminina' : '') + (v.pt ? ' · português' : '');
        return o;
      }));
      // Sem escolha anterior (ou se era masculina), já deixa a primeira feminina escolhida e salva.
      const keepV = voices.find((v) => v.id === keep);
      if (keepV && (keepV.female || !voices.some((v) => v.female))) ev.value = keep;
      else if (voices.length) {
        ev.value = voices[0].id;
        settings = { ...settings, elKey: key, elVoice: voices[0].id };
        saveSettings(store, settings);
      }
      info.textContent = voices.length ? `${voices.length} vozes. Escolha uma e toque em Testar.` : 'Nenhuma voz na conta. Adicione uma em "Minhas vozes" no site.';
    } catch (err) {
      info.textContent = elevenErrorText(err).replace(/ Usando a voz do (celular|aparelho)\./, '');
    }
  });
  $('elTest').addEventListener('click', async () => {
    readForm();
    unlockAudio();
    const info = $('elInfo');
    const ctx = audioContext();
    if (!settings.elKey || !settings.elVoice || !ctx) { info.textContent = 'Cole a chave, busque as vozes e escolha uma.'; return; }
    info.textContent = 'Testando…';
    const t0 = performance.now();
    try {
      await elevenSpeak(ctx, 'Olá. Esta é a minha nova voz.', settings.elKey, settings.elVoice, settings.elModel);
      info.textContent = `Funcionou: o áudio chegou em ${((performance.now() - t0) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s.`;
    } catch (err) {
      info.textContent = elevenErrorText(err);
    }
  });
  $('aiTest').addEventListener('click', async () => {
    readForm();
    const info = $('aiInfo');
    if (!settings.aiKey) { info.textContent = 'Cole a chave primeiro.'; return; }
    info.textContent = 'Testando…';
    const t0 = performance.now();
    try {
      const list = await aiSuggest('QUERO AG', ['Oi.'], settings.aiKey, settings.aiModel);
      const s = ((performance.now() - t0) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      info.textContent = `Funcionou em ${s} s. Para "QUERO AG" sugeriu: ${list.join(' / ')}`;
    } catch (err) {
      info.textContent = aiErrorText(err) || 'Não deu certo.';
    }
  });
  $('testVoice').addEventListener('click', () => {
    readForm();
    $('voiceInfo').textContent = 'Testando…';
    unlockSpeech(settings.voiceURI, 'Olá. Esta é a minha voz.');
  });
  onSpeechReport((msg, ok) => {
    if (ok) { if ($('voiceInfo').textContent === 'Testando…') $('voiceInfo').textContent = 'A voz começou a falar.'; return; }
    status(msg);
    $('voiceInfo').textContent = msg;
  });
  $('camBtn').addEventListener('click', async () => {
    if (camera?.running) stopCamera(); else await ensureCamera();
  });
  $('calBtn').addEventListener('click', () => { readForm(); void calibrate(); });
  $('testBtn').addEventListener('click', () => { readForm(); void startTest(); });
  $('resetBtn').addEventListener('click', () => {
    settings = normalize({
      ...DEFAULT_SETTINGS, inputMode: settings.inputMode === 'tobii' ? 'tobii' : DEFAULT_SETTINGS.inputMode, glasses: settings.glasses, gazeModels: settings.gazeModels, landscape: settings.landscape,
      aiKey: settings.aiKey, aiModel: settings.aiModel, elKey: settings.elKey, elVoice: settings.elVoice, elModel: settings.elModel,
    });
    fillForm();
  });

  // ---------- Início ----------
  // No iPhone, o Safari não tem tela cheia: aberto pela Tela de Início, o app ocupa a tela toda.
  {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ios && !standalone) {
      $('a2hs').textContent = 'Dica: para usar a tela inteira, toque em Compartilhar e depois em "Adicionar à Tela de Início". Abra o app pelo ícone.';
    }
  }
  $('startBtn').addEventListener('click', () => {
    // Entra primeiro; o resto é opcional e não pode travar a entrada.
    $('startOverlay').classList.remove('show');
    started = true;
    const safe = (fn: () => unknown) => { try { const r = fn(); if (r instanceof Promise) r.catch(() => {}); } catch { /* opcional */ } };
    safe(unlockAudio);
    safe(() => unlockSpeech(settings.voiceURI));
    safe(() => document.documentElement.requestFullscreen?.());
    safe(() => (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock?.request('screen'));
    safe(applyMode);
    safe(prefetchPhrases);
    if (settings.inputMode === 'gaze' && !settings.gazeModel) {
      // Primeira vez: calibra direto, sem precisar abrir os ajustes.
      void calibrate();
    } else if (settings.inputMode === 'gaze' || (settings.blinkSelect && settings.inputMode === 'scan')) {
      // Ao começar, recentra na posição de hoje (ela pode estar sentada diferente da calibração).
      if (settings.inputMode === 'gaze') anchorWanted = true;
      void ensureCamera();
    }
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && started) {
      lastFrameAt = performance.now();
      try { await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock?.request('screen'); } catch { /* opcional */ }
    }
  });

  // Em pé e deitado têm calibrações separadas: ao girar, troca sozinho para a certa.
  function syncOrientation(): void {
    const land = isLandscape();
    // Durante a calibração não troca: ela é salva para a posição em que começou.
    if (calibrating || land === (settings.landscape === true)) return;
    settings = setProfile(settings, settings.glasses, land);
    smoother.reset();
    dwell.reset();
    render();
    if (!started || settings.inputMode !== 'gaze' || calibrating) return;
    if (settings.gazeModel) status(land ? 'Celular deitado: usando a calibração deitado.' : 'Celular em pé: usando a calibração em pé.');
    else void calibrate();
  }
  window.addEventListener('resize', syncOrientation);

  render();
}
