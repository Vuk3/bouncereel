import { CLIP_MAX_BYTES, type ApiErrorBody, type ClipPartResponse, type ClipResponse, type ClipUploadResponse, type VideoClip } from '../shared/api.ts';
import { api, ApiError } from './api.ts';

// A superadmin's recording up to the server, where it stays for the days the Publishing page sets, to be published to Instagram
// from the Videos page (docs/video-library.md §7). The studio sends each take as soon as the library
// has it; the Videos page sends one again from the disk when its days are over or it never went up.
//
// In parts the server sizes (worker/files.ts CLIP_PART_BYTES: a request body has a limit the
// longest take is over), one after another, each tried again on a dropped connection or a server
// error. A part goes with XMLHttpRequest rather than api.ts's fetch, for its upload progress. Then
// the file's first frame, drawn here, goes up beside it: YouTube's thumbnail (the cover every
// BounceReel post has), which the server cannot cut from the file itself.

/** One part; answers its etag. `sent` is called with the bytes of it sent so far. */
function sendPart(path: string, blob: Blob, sent: (bytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', path);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => sent(event.loaded);
    xhr.onerror = () => reject(new ApiError(0, 'offline', 'The server cannot be reached'));
    xhr.onload = () => {
      const data = xhr.response as (ClipPartResponse & Partial<ApiErrorBody>) | null;
      if (xhr.status >= 200 && xhr.status < 300 && data?.etag) resolve(data.etag);
      else reject(new ApiError(xhr.status, data?.error?.code ?? 'http_error', data?.error?.message.replace(/\.$/, '') ?? `The server answered ${xhr.status}`));
    };
    xhr.send(blob);
  });
}

/** Up to three tries: a dropped connection or a server error may pass; the server refusing the part will not. */
async function retried<T>(attempt: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (err) {
      const passing = err instanceof ApiError && (err.status === 0 || err.status >= 500);
      if (!passing || tries === 3) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1500 * tries));
    }
  }
}

/** Sends a video's file to the server; `progress` hears how much of it is there, 0 to 1. */
export async function uploadClip(videoId: number, file: Blob, progress: (fraction: number) => void): Promise<VideoClip> {
  if (file.size === 0) throw new Error('The file is empty');
  if (file.size > CLIP_MAX_BYTES) throw new Error(`The file is too large: Instagram takes ${CLIP_MAX_BYTES / 1e6} MB at most`);
  const base = `/api/admin/videos/${videoId}/clip`;
  const { uploadId, partBytes } = await api<ClipUploadResponse>('POST', base);
  const parts: { part: number; etag: string }[] = [];
  for (let start = 0, part = 1; start < file.size; start += partBytes, part++) {
    const blob = file.slice(start, start + partBytes);
    const path = `${base}/parts/${part}?upload=${encodeURIComponent(uploadId)}`;
    const etag = await retried(() => sendPart(path, blob, (bytes) => progress(Math.min(0.99, (start + bytes) / file.size))));
    parts.push({ part, etag });
  }
  const { clip } = await retried(() => api<ClipResponse>('POST', `${base}/complete`, { uploadId, parts }));
  // The clip is up whatever happens to its first frame: without one, YouTube's thumbnail is set by hand.
  try {
    await api('PUT', `${base}/cover`, await firstFrame(file));
  } catch (err) {
    console.warn('BounceReel: the first frame did not go up', err instanceof Error ? err.message : err);
  }
  progress(1);
  return clip;
}

/**
 * The video's first frame as a JPEG: the title frame it opens on (both sides, VS, the question), the
 * same one the bouncereel-post skill saves as the thumbnail. Drawn from the file in a video element
 * that is never shown, at the file's own size, 1080×1920.
 */
async function firstFrame(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const loaded = new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('The file could not be read as a video')), { once: true });
    });
    video.src = url;
    await loaded;
    // Seeking to the start makes sure the frame on show is the first one decoded; two seconds at most.
    await new Promise<void>((resolve) => {
      video.addEventListener('seeked', () => resolve(), { once: true });
      setTimeout(resolve, 2000);
      video.currentTime = 0;
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width) throw new Error('The first frame could not be drawn');
    ctx.drawImage(video, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The first frame could not be drawn'))), 'image/jpeg', 0.9),
    );
  } finally {
    // Let go of the decoder now rather than whenever the element is collected: the next take may
    // already be recording, and the browser's video hardware is better left to it.
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

// ── Back down: a recording's file from the server, saved by the browser ───────────────────────────
//
// A take no longer in Downloads, saved again from the server: the Videos page's drawer and its
// Download N, the Publishing page's rows and its Download all. The server answers with the file as a download under the name Record gave it
// (worker/files.ts downloadClip); the browser saves it as it comes, never through the page's memory.

/** Milliseconds between the downloads of a batch, so the browser starts each one rather than dropping some. */
const DOWNLOAD_GAP = 900;

/**
 * Saves a recording's file from the server. Looked at first (HEAD), so a file gone past its days is
 * an error here, not an empty download in the browser's list. Rejects with the server's error.
 */
export async function downloadClip(videoId: number): Promise<void> {
  const path = `/api/admin/videos/${videoId}/clip/file`;
  const head = await fetch(path, { method: 'HEAD', credentials: 'same-origin' });
  if (!head.ok) throw new ApiError(head.status, head.status === 409 ? 'no_clip' : 'http_error', head.status === 409 ? 'Its file is not on the server any more' : `The server answered ${head.status}`);
  const link = Object.assign(document.createElement('a'), { href: path, download: '' });
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

/**
 * Saves several, one after another; `each` hears how far it is (done, of all) and of a file that
 * could not be had, which is skipped. Chrome asks once, for the second, whether the site may save
 * several files: allowed, the rest follow. Answers how many were saved.
 */
export async function downloadClips(videoIds: number[], each: (done: number, all: number, failed: number | null) => void): Promise<number> {
  let saved = 0;
  for (const [i, id] of videoIds.entries()) {
    try {
      await downloadClip(id);
      saved++;
      each(i + 1, videoIds.length, null);
    } catch {
      each(i + 1, videoIds.length, id);
    }
    if (i < videoIds.length - 1) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP));
  }
  return saved;
}
