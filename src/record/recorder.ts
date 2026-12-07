import { FPS } from '../layout.ts';

// Records the canvas and the audio engine's output straight to a file.
//
// The first type the browser can encode wins. Recent Chrome and Safari write
// MP4 (H.264 + AAC), which YouTube, TikTok and Instagram take as is; otherwise
// it is WebM (VP9 + Opus), which YouTube takes and TikTok/Instagram want
// converted: docs/recording-and-export.md has the one ffmpeg line for that.
//
// A silent video has no sound track at all, so it gets the same types without an audio codec.
const TYPES = [
  'video/mp4;codecs=avc1.64002A,mp4a.40.2', // H.264 High@4.2: the level that covers 1080×1920 at 60 fps
  'video/mp4;codecs=avc1.4D002A,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/** The type with its audio codec taken out: `video/mp4;codecs=avc1.64002A`. */
function videoOnly(type: string): string {
  return type.replace(/,(mp4a\.40\.2|opus)/, '');
}

export function pickType(audio = true): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return TYPES.map((t) => (audio ? t : videoOnly(t))).find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/**
 * Whether this is a browser recording is known to work in: Chrome or one built on it (Edge, Brave:
 * each names Chromium among its brands in navigator.userAgentData, which Firefox and Safari do not
 * have), on a computer, writing MP4. Anywhere else a take may come out badly or not at all
 * (Firefox writes WebM; Safari and phones are not tested), so the studio asks first (app.ts
 * confirmBrowser). Brave cannot be told from Chrome by its user agent, which is why the brands.
 */
export function testedBrowser(type: string | null): boolean {
  const data = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[]; mobile: boolean } }).userAgentData;
  return Boolean(type?.startsWith('video/mp4') && data && !data.mobile && data.brands.some((b) => b.brand === 'Chromium'));
}

export function describeType(type: string | null): string {
  if (!type) return 'recording not supported in this browser';
  const mp4 = type.startsWith('video/mp4');
  const codec = type.includes('avc1') ? 'H.264' : type.includes('vp9') ? 'VP9' : type.includes('vp8') ? 'VP8' : '';
  const audio = type.includes('mp4a') ? 'AAC' : type.includes('opus') ? 'Opus' : '';
  return [mp4 ? 'MP4' : 'WebM', codec, audio].filter(Boolean).join(' · ');
}

/**
 * How long a take may go without a byte from the browser before it counts as dead (app.ts
 * watchRecorder). Chrome writes an MP4 in pieces, one per keyframe: the first after about 1.8 s,
 * then one every 1.7 s at 60 fps (measured, December 2026), longer when frames come slower. When
 * the sound or the picture stops reaching it, it writes nothing at all, for as long as that lasts.
 * Six seconds is three pieces missed: no healthy take on a busy computer gets there.
 */
export const STALL_MS = 6000;

/**
 * The most a stop is waited for. Chrome never finishes stopping a recorder whose picture stopped
 * coming mid-take (measured): the take ends with what was written by then instead of never.
 */
const STOP_WAIT_MS = 4000;

/**
 * Under this, a file is not a take: Chrome's MP4 header alone is about 1.2 KB, and a second of
 * picture is about 2 MB. What the browser wrote for a take that died at its start.
 */
export const EMPTY_TAKE_BYTES = 64 * 1024;

export class Recorder {
  readonly type: string;
  private recorder: MediaRecorder;
  private chunks: Blob[] = [];
  readonly startedAt = performance.now();
  /** What the browser has written so far, and when it last wrote: how app.ts tells a dead take. */
  bytes = 0;
  lastDataAt = this.startedAt;
  /** The browser's own word, when it says the recorder failed. */
  error: string | null = null;

  /** `audio` null records the picture alone: a file with no sound track. */
  constructor(canvas: HTMLCanvasElement, audio: MediaStream | null) {
    const type = pickType(audio !== null);
    if (!type) throw new Error('MediaRecorder cannot record video in this browser');
    this.type = type;
    const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...(audio?.getAudioTracks() ?? [])]);
    // 16 Mbps: what YouTube recommends uploading for 1080p60. Platforms re-encode
    // anyway; a clean master keeps fast-moving balls and thin rings free of blocks.
    this.recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000, ...(audio ? { audioBitsPerSecond: 192_000 } : {}) });
    this.recorder.ondataavailable = (e) => {
      if (!e.data.size) return;
      this.chunks.push(e.data);
      this.bytes += e.data.size;
      this.lastDataAt = performance.now();
    };
    this.recorder.onerror = (e) => {
      const err = (e as Event & { error?: DOMException }).error;
      this.error = err ? `${err.name}: ${err.message}` : 'the recorder failed';
    };
    this.recorder.start(1000);
  }

  get extension(): string {
    return this.type.startsWith('video/mp4') ? 'mp4' : 'webm';
  }

  /** A pause the take was not to blame for (its tab hidden: nothing is drawn, so nothing is written): the wait starts again. */
  touch(): void {
    this.lastDataAt = performance.now();
  }

  /** Whether the take is dead: the recorder failed (it stops itself then), or has written nothing for STALL_MS. */
  stalled(now = performance.now()): boolean {
    return this.error !== null || (this.recorder.state === 'recording' && now - this.lastDataAt > STALL_MS);
  }

  /** What the browser's recording was doing, for the console when a take dies. */
  describe(): Record<string, unknown> {
    const tracks = this.recorder.stream.getTracks().map((t) => `${t.kind} ${t.readyState}${t.muted ? ' muted' : ''}${t.enabled ? '' : ' disabled'}`);
    return { state: this.recorder.state, bytes: this.bytes, sinceData: Math.round(performance.now() - this.lastDataAt), error: this.error, tracks };
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      let ended = false;
      const done = () => {
        if (ended) return;
        ended = true;
        resolve(new Blob(this.chunks, { type: this.type.split(';')[0] }));
      };
      this.recorder.onstop = done;
      window.setTimeout(done, STOP_WAIT_MS);
      if (this.recorder.state === 'inactive') done();
      else this.recorder.stop();
      for (const track of this.recorder.stream.getTracks()) if (track.kind === 'video') track.stop();
    });
  }
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
