import { CLIP_MAX_BYTES, type ApiErrorBody, type ClipPartResponse, type ClipResponse, type ClipUploadResponse, type VideoClip } from '../shared/api.ts';
import { api, ApiError } from './api.ts';

// A superadmin's recording up to the server, where it stays a week to be published to Instagram
// from the Videos page (docs/video-library.md §7). The studio sends each take as soon as the library
// has it; the Videos page sends one again from the disk when its week is over or it never went up.
//
// In parts the server sizes (worker/files.ts CLIP_PART_BYTES: a request body has a limit the
// longest take is over), one after another, each tried again on a dropped connection or a server
// error. A part goes with XMLHttpRequest rather than api.ts's fetch, for its upload progress.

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
  progress(1);
  return clip;
}
