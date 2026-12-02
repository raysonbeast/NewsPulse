/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { redactSensitiveTokens } from './envSecurity';

export interface ParsedGeminiError {
  code?: number;
  status?: string;
  rawMessage: string;
  friendlyMessage: string;
  isCreditDepleted: boolean;
  isQuotaOrRateLimited: boolean;
  isTransient: boolean;
  isFallbackEligible: boolean;
}

const DEFAULT_CREDIT_COOLDOWN_MS = 10 * 60 * 1000;
const DEFAULT_QUOTA_COOLDOWN_MS = 2 * 60 * 1000;
const DEFAULT_TRANSIENT_COOLDOWN_MS = 30 * 1000;

function extractRawString(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || err.name || 'Unknown error';
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err ?? 'Unknown error');
}

function tryParseJsonPayload(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  const jsonStart = trimmed.indexOf('{');
  const jsonEnd = trimmed.lastIndexOf('}');
  if (jsonStart > 0 && jsonEnd > jsonStart) {
    candidates.push(trimmed.slice(jsonStart, jsonEnd + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Classifies Gemini SDK / REST errors (including HTTP 402 prepayment credit exhaustion,
 * 429 RESOURCE_EXHAUSTED, and 503 UNAVAILABLE) before unwrapping nested JSON fields.
 */
export function parseGeminiError(err: unknown): ParsedGeminiError {
  const rawOriginal = redactSensitiveTokens(extractRawString(err));
  let code: number | undefined;
  let status: string | undefined;
  let message = rawOriginal;

  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.code === 'number') code = obj.code;
    if (typeof obj.status === 'number') code = obj.status;
    if (typeof obj.status === 'string') status = obj.status;
  }

  const parsedJson = tryParseJsonPayload(rawOriginal);
  const nestedError =
    parsedJson && parsedJson.error && typeof parsedJson.error === 'object'
      ? (parsedJson.error as Record<string, unknown>)
      : parsedJson;

  if (nestedError) {
    if (typeof nestedError.code === 'number') code = nestedError.code;
    if (typeof nestedError.status === 'string') status = nestedError.status;
    if (typeof nestedError.message === 'string' && nestedError.message.trim()) {
      message = redactSensitiveTokens(nestedError.message.trim());
    }
  }

  const combined = `${code ?? ''} ${status ?? ''} ${message} ${rawOriginal}`.toLowerCase();

  const isCreditDepleted =
    code === 402 ||
    /prepayment\s+credits?\s+(?:are\s+)?depleted|credits?\s+exhausted|billing#prepay|\b402\b/.test(
      combined
    );

  const isQuotaOrRateLimited =
    isCreditDepleted ||
    code === 429 ||
    status === 'RESOURCE_EXHAUSTED' ||
    /resource_exhausted|quota\s+exceeded|rate[- ]?limit|\b429\b/.test(combined);

  const isTransient =
    code === 503 ||
    code === 504 ||
    code === 429 ||
    status === 'UNAVAILABLE' ||
    /\b503\b|\b504\b|unavailable|overloaded|timed?\s*out|econnreset|etimedout/.test(combined);

  const isFallbackEligible = isCreditDepleted || isQuotaOrRateLimited || isTransient;

  let friendlyMessage: string;
  if (isCreditDepleted) {
    friendlyMessage =
      'Gemini API prepayment credits depleted — deterministic time-series quantitative analysis active.';
  } else if (isQuotaOrRateLimited) {
    friendlyMessage =
      'Gemini API quota/rate limit reached — deterministic time-series quantitative analysis active.';
  } else if (isTransient) {
    friendlyMessage =
      'Gemini API temporarily unavailable — deterministic time-series quantitative analysis active.';
  } else {
    const singleLine = message.replace(/\s+/g, ' ').trim();
    friendlyMessage =
      singleLine.length > 180 ? `${singleLine.slice(0, 177)}...` : singleLine || 'Gemini analysis unavailable.';
  }

  return {
    code,
    status,
    rawMessage: message,
    friendlyMessage,
    isCreditDepleted,
    isQuotaOrRateLimited,
    isTransient,
    isFallbackEligible,
  };
}

export interface GeminiCooldownState {
  shouldSkipGemini: (nowMs?: number) => {
    skip: boolean;
    notice: string | null;
    quotaExceeded: boolean;
    remainingMs: number;
  };
  recordGeminiFailure: (
    err: unknown,
    nowMs?: number
  ) => {
    parsed: ParsedGeminiError;
    enteredCooldown: boolean;
    shouldLogOnce: boolean;
  };
  recordGeminiSuccess: () => void;
  getNotice: (nowMs?: number) => string | null;
}

/**
 * Tracks a server-wide temporary cooldown whenever Gemini reports depleted prepayment credits
 * or quota exhaustion, preventing repeated failing API calls and error log spam across polls.
 */
export function createGeminiCooldownTracker(): GeminiCooldownState {
  let cooldownUntilMs = 0;
  let activeNotice: string | null = null;
  let activeQuotaFlag = false;
  let loggedActiveWindow = false;

  const isActive = (nowMs = Date.now()) => nowMs < cooldownUntilMs;

  return {
    shouldSkipGemini(nowMs = Date.now()) {
      if (isActive(nowMs)) {
        return {
          skip: true,
          notice: activeNotice,
          quotaExceeded: activeQuotaFlag,
          remainingMs: Math.max(0, cooldownUntilMs - nowMs),
        };
      }
      return {
        skip: false,
        notice: null,
        quotaExceeded: false,
        remainingMs: 0,
      };
    },

    recordGeminiFailure(err: unknown, nowMs = Date.now()) {
      const parsed = parseGeminiError(err);
      if (!parsed.isFallbackEligible) {
        return {
          parsed,
          enteredCooldown: false,
          shouldLogOnce: false,
        };
      }

      const wasActive = isActive(nowMs);
      const durationMs = parsed.isCreditDepleted
        ? DEFAULT_CREDIT_COOLDOWN_MS
        : parsed.isQuotaOrRateLimited
        ? DEFAULT_QUOTA_COOLDOWN_MS
        : DEFAULT_TRANSIENT_COOLDOWN_MS;

      cooldownUntilMs = Math.max(cooldownUntilMs, nowMs + durationMs);
      activeNotice = parsed.friendlyMessage;
      activeQuotaFlag = parsed.isQuotaOrRateLimited;

      const shouldLogOnce = !wasActive || !loggedActiveWindow;
      loggedActiveWindow = true;

      return {
        parsed,
        enteredCooldown: true,
        shouldLogOnce,
      };
    },

    recordGeminiSuccess() {
      cooldownUntilMs = 0;
      activeNotice = null;
      activeQuotaFlag = false;
      loggedActiveWindow = false;
    },

    getNotice(nowMs = Date.now()) {
      return isActive(nowMs) ? activeNotice : null;
    },
  };
}
