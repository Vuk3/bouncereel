import type { ApiErrorBody } from '../../shared/api.ts';

/** An error that maps directly to an HTTP response with a JSON error body. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: HeadersInit | undefined;

  constructor(status: number, code: string, message: string, headers?: HeadersInit) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

/**
 * The headers every API answer carries. public/_headers covers the pages and their files
 * but never a Worker's response, so noindex is repeated here.
 */
function apiHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  // Live data: never let browsers or intermediaries serve a stale copy.
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return headers;
}

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = apiHeaders(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * A stored file for a signed-in browser (worker/files.ts): its key changes whenever it does, so the
 * browser may keep it for good, but no shared cache may (`private`).
 */
export function privateFile(body: ReadableStream, contentType: string, etag: string): Response {
  const headers = apiHeaders({ 'Content-Type': contentType, ETag: etag });
  headers.set('Cache-Control', 'private, max-age=31536000, immutable');
  return new Response(body, { headers });
}

export function noContent(): Response {
  return new Response(null, { status: 204, headers: apiHeaders() });
}

export function errorResponse(status: number, code: string, message: string, headers?: HeadersInit): Response {
  const body: ApiErrorBody = { error: { code, message } };
  return json(body, status, headers);
}

/**
 * The most a body read as text may carry. The largest real one, a video's save with its config
 * (64 KB at most, validate.ts), is about 70 KB; Paddle's events are a few. Anything bigger is
 * refused before it is parsed: parsing megabytes would spend the request's 10 ms of CPU for
 * nothing, and Cloudflare itself stops a body only at 100 MB. A picture has its own limit (files.ts).
 */
const MAX_BODY_BYTES = 256 * 1024;

function bodyTooLarge(): HttpError {
  return new HttpError(413, 'body_too_large', `Request body must be under ${MAX_BODY_BYTES / 1024} KB.`);
}

/** The body as UTF-8 text, as `request.text()` reads it, refused past MAX_BODY_BYTES: by its Content-Length before reading, by its size after. */
export async function readText(request: Request): Promise<string> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) throw bodyTooLarge();
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) throw bodyTooLarge();
  return new TextDecoder().decode(bytes);
}

/** Reads a required JSON object body. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get('Content-Type') ?? '';
  if (type.toLowerCase().split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, 'unsupported_media_type', 'Request body must be application/json.');
  }
  const text = await readText(request);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON.');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_body', 'Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}
