import type { OnlineServices } from '../services/OnlineServices';
import type { Lang } from '../types';

export type VoiceProblem = 'MIC_DENIED' | 'MIC_UNSUPPORTED' | 'MIC_EMPTY';

interface RecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface Recognition {
  lang: string;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const MAX_SECONDS = 7;
const QUIET_SECONDS = 1.1;

/**
 * One spoken command at a time. The microphone opens only while the button is active and the track is closed
 * straight after. Uses ElevenLabs Scribe through our server, or the browser's own recogniser without a key.
 */
export class VoiceInput {
  onState: (listening: boolean) => void = () => {};
  onText: (text: string) => void = () => {};
  onProblem: (problem: VoiceProblem) => void = () => {};
  private stopCurrent: (() => void) | null = null;

  constructor(private services: OnlineServices) {}

  get listening(): boolean {
    return this.stopCurrent !== null;
  }

  toggle(lang: Lang): void {
    if (this.stopCurrent) this.stopCurrent();
    else void this.listen(lang);
  }

  cancel(): void {
    const stop = this.stopCurrent;
    this.onceText = null;
    stop?.();
  }

  private onceText: ((text: string) => void) | null = null;

  private async listen(lang: Lang): Promise<void> {
    this.onceText = (text) => (text.trim() ? this.onText(text.trim()) : this.onProblem('MIC_EMPTY'));
    if (this.services.status.transcribe && 'mediaDevices' in navigator && typeof MediaRecorder !== 'undefined') await this.record(lang);
    else this.recognise(lang);
  }

  private setActive(stop: (() => void) | null): void {
    this.stopCurrent = stop;
    this.onState(stop !== null);
  }

  private async record(lang: Lang): Promise<void> {
    let stream: MediaStream;
    this.setActive(() => {});
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      this.setActive(null);
      this.onProblem('MIC_DENIED');
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);

    // Stop by itself once the player has spoken and gone quiet.
    const ctx = new AudioContext();
    const meter = new AnalyserNode(ctx, { fftSize: 512 });
    new MediaStreamAudioSourceNode(ctx, { mediaStream: stream }).connect(meter);
    const samples = new Float32Array(512);
    let spoke = false;
    let quiet = 0;
    let total = 0;
    const poll = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length);
      total += 0.1;
      if (level > 0.018) {
        spoke = true;
        quiet = 0;
      } else quiet += 0.1;
      if ((spoke && quiet > QUIET_SECONDS) || total > MAX_SECONDS) stop();
    }, 100);
    const stop = (): void => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    recorder.onstop = async () => {
      clearInterval(poll);
      for (const track of stream.getTracks()) track.stop();
      void ctx.close();
      this.setActive(null);
      if (!this.onceText) return;
      try {
        this.onceText(spoke ? await this.services.transcribe(new Blob(chunks, { type: recorder.mimeType }), lang) : '');
      } catch {
        this.onceText?.('');
      }
    };
    recorder.start();
    this.setActive(stop);
  }

  private recognise(lang: Lang): void {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Recogniser = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recogniser) {
      this.onProblem('MIC_UNSUPPORTED');
      return;
    }
    const r = new Recogniser();
    r.lang = lang === 'mn' ? 'mn-MN' : 'en-US';
    r.maxAlternatives = 1;
    let text = '';
    let problem: VoiceProblem | null = null;
    r.onresult = (e) => (text = e.results[0]?.[0]?.transcript ?? '');
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'audio-capture') problem = 'MIC_DENIED';
      else if (e.error === 'no-speech' || e.error === 'aborted') problem = 'MIC_EMPTY';
      else problem = 'MIC_UNSUPPORTED';
    };
    r.onend = () => {
      this.setActive(null);
      if (!this.onceText) return;
      if (problem) this.onProblem(problem);
      else this.onceText(text);
    };
    try {
      r.start();
      this.setActive(() => r.stop());
    } catch {
      this.onProblem('MIC_UNSUPPORTED');
    }
  }
}
