/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isHtmlFallback?: boolean;
}

/**
 * Parses an HTTP Response safely, checking Content-Type and leading HTML tags
 * before parsing JSON so `Unexpected token '<'` HTML fallback errors never throw.
 */
export async function parseJsonResponseSafely<T>(res: Response): Promise<SafeFetchResult<T>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: err instanceof Error ? err.message : 'Failed to read response body',
    };
  }

  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtmlFallback: true,
      error: `Server returned HTML instead of JSON (HTTP ${res.status}).`,
    };
  }

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      error: res.ok ? null : `Empty response (HTTP ${res.status}).`,
    };
  }

  if (!contentType.includes('application/json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Unexpected content-type "${contentType || 'unknown'}" (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    const errMsg =
      !res.ok && parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? ((parsed as { error: string }).error)
        : !res.ok
        ? `Request failed (HTTP ${res.status}).`
        : null;
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      error: errMsg,
    };
  } catch (err) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: err instanceof Error ? `Invalid JSON response: ${err.message}` : 'Invalid JSON response',
    };
  }
}

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeFetchResult<T>> {
  try {
    const res = await fetch(input, init);
    return await parseJsonResponseSafely<T>(res);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}
