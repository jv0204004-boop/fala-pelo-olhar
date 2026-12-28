// Câmera frontal + MediaPipe Face Landmarker. O vídeo é processado só no aparelho.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { isMobile } from './device';
import { Head, blendshapeMap, blinkScore, features, headOf } from './gaze';

export interface Frame {
  face: boolean;
  features: number[] | null;
  head: Head | null;
  blink: number;
  now: number;
}

const BASE = import.meta.env.BASE_URL;



export class Camera {
  private landmarker: FaceLandmarker | null = null;
  private files: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private stream: MediaStream | null = null;
  private raf = 0;
  private lastTime = -1;
  private badInRow = 0;
  private switching = false;
  running = false;
  private lowRes = false;
  private startedAt = 0;
  errors = 0;
  delegate: 'GPU' | 'CPU' = 'GPU';
  lastError = '';
  /** Quadros analisados por segundo (média recente). */
  fps = 0;
  private fpsCount = 0;
  private fpsSince = 0;

  constructor(private video: HTMLVideoElement, private onFrame: (f: Frame) => void) {}

  static supported(): boolean {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  private async create(delegate: 'GPU' | 'CPU'): Promise<FaceLandmarker> {
    this.files ??= await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
    const lm = await FaceLandmarker.createFromOptions(this.files, {
      baseOptions: { modelAssetPath: `${BASE}mediapipe/face_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    this.delegate = delegate;
    return lm;
  }

  async start(onStatus: (msg: string) => void): Promise<void> {
    if (this.running) return;
    if (!window.isSecureContext) throw new Error('A câmera só funciona em endereço https.');
    if (!Camera.supported()) throw new Error('Este navegador não permite usar a câmera.');
    onStatus('Pedindo permissão da câmera…');
    // iPhone: o vídeo precisa ser mudo e "inline" antes de receber a câmera.
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('muted', '');
    this.video.autoplay = true;
    this.stream = await navigator.mediaDevices.getUserMedia({
      // No computador a pessoa fica mais longe da webcam: mais resolução = mais detalhe da íris.
      video: isMobile()
        ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
        : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    try {
      await this.video.play();
    } catch {
      /* alguns iPhones só tocam depois do primeiro quadro; o laço espera */
    }
    if (!this.landmarker) {
      onStatus('Carregando o leitor de rosto…');
      try {
        this.landmarker = await this.create('GPU');
      } catch (err) {
        this.lastError = String(err);
        this.landmarker = await this.create('CPU');
      }
    }
    this.running = true;
    this.startedAt = performance.now();
    onStatus('');
    this.loop();
  }

  /** Se a placa de vídeo falhar quadro após quadro (comum em alguns iPhones), troca para o processador. */
  private async fallbackToCpu(): Promise<void> {
    if (this.switching || this.delegate === 'CPU') return;
    this.switching = true;
    try {
      const old = this.landmarker;
      this.landmarker = await this.create('CPU');
      old?.close();
      this.lastTime = -1;
      this.badInRow = 0;
    } catch (err) {
      this.lastError = String(err);
    } finally {
      this.switching = false;
    }
  }

  private loop = (): void => {
    if (!this.running) return;
    const v = this.video;
    if (this.landmarker && !this.switching) {
      try {
        if (v.paused) void v.play().catch(() => {});
        if (v.readyState >= 2 && v.videoWidth > 0 && v.currentTime !== this.lastTime) {
          this.lastTime = v.currentTime;
          const now = performance.now();
          const r = this.landmarker.detectForVideo(v, now);
          this.badInRow = 0;
          this.fpsCount++;
          if (now - this.fpsSince > 3500) {
            // Pausa (outra janela na frente, câmera religada): não é lentidão, recomeça a conta.
            this.fpsCount = 0;
            this.fpsSince = now;
          } else if (now - this.fpsSince >= 2000) {
            this.fps = Math.round((this.fpsCount * 1000) / (now - this.fpsSince));
            this.fpsCount = 0;
            this.fpsSince = now;
            // Notebook fraco: se em alta resolução ficar lento, volta para 640x480 (olhar mais rápido vale mais).
            if (!isMobile() && !this.lowRes && this.fps > 0 && this.fps < 12 && now - this.startedAt > 6000) {
              this.lowRes = true;
              void this.stream?.getVideoTracks()[0]?.applyConstraints({ width: { ideal: 640 }, height: { ideal: 480 } }).catch(() => {});
            }
          }
          const lm = r.faceLandmarks?.[0];
          if (lm && lm.length >= 478) {
            const bs = blendshapeMap(r.faceBlendshapes?.[0]?.categories);
            const m = r.facialTransformationMatrixes?.[0]?.data;
            this.onFrame({ face: true, features: features(lm, bs, m ? Array.from(m) : undefined), head: headOf(lm), blink: blinkScore(bs), now });
          } else {
            this.onFrame({ face: false, features: null, head: null, blink: 0, now });
          }
        }
      } catch (err) {
        // Um erro num quadro não pode parar a câmera.
        this.errors++;
        this.badInRow++;
        this.lastError = err instanceof Error ? err.message : String(err);
        if (this.errors === 1 || this.errors % 100 === 0) console.error('Erro no quadro da câmera', err);
        if (this.badInRow >= 5) void this.fallbackToCpu();
      }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}
