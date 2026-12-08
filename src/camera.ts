// Câmera frontal + MediaPipe Face Landmarker. O vídeo é processado só no aparelho.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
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
  private stream: MediaStream | null = null;
  private raf = 0;
  private lastTime = -1;
  running = false;
  errors = 0;

  constructor(private video: HTMLVideoElement, private onFrame: (f: Frame) => void) {}

  static supported(): boolean {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  async start(onStatus: (msg: string) => void): Promise<void> {
    if (this.running) return;
    if (!window.isSecureContext) throw new Error('A câmera só funciona em endereço https.');
    if (!Camera.supported()) throw new Error('Este navegador não permite usar a câmera.');
    onStatus('Pedindo permissão da câmera…');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    if (!this.landmarker) {
      onStatus('Carregando o leitor de rosto…');
      const files = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
      const opts = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: `${BASE}mediapipe/face_landmarker.task`, delegate },
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      try {
        this.landmarker = await FaceLandmarker.createFromOptions(files, opts('GPU'));
      } catch {
        this.landmarker = await FaceLandmarker.createFromOptions(files, opts('CPU'));
      }
    }
    this.running = true;
    onStatus('');
    this.loop();
  }

  private loop = (): void => {
    if (!this.running || !this.landmarker) return;
    const v = this.video;
    try {
      if (v.readyState >= 2 && v.currentTime !== this.lastTime) {
        this.lastTime = v.currentTime;
        const now = performance.now();
        const r = this.landmarker.detectForVideo(v, now);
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
      if (this.errors === 1 || this.errors % 100 === 0) console.error('Erro no quadro da câmera', err);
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
