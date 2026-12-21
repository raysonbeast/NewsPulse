/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Activity,
  RefreshCw,
  Pause,
  Play,
  Sparkles,
  Code2,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Clock
} from 'lucide-react';
import { FinnhubQuote, GeminiFinnhubAnalysis } from '../utils/finnhubQuote';

interface FinnhubQuotePanelProps {
  symbol: string;
  finnhubSymbol: string;
  quote: FinnhubQuote | null;
  analysis: GeminiFinnhubAnalysis | null;
  promptPreview: string | null;
  isFetching: boolean;
  autoPollEnabled: boolean;
  onToggleAutoPoll: () => void;
  secondsUntilNextFetch: number;
  lastFetchTime: string | null;
  statusMessage: string | null;
  finnhubConfigured: boolean | null;
  geminiConfigured: boolean | null;
  analysisSource?: 'GEMINI' | 'TIME_SERIES_FALLBACK' | null;
  quotaExceeded?: boolean;
  onManualFetch: () => void;
}

export const FinnhubQuotePanel: React.FC<FinnhubQuotePanelProps> = ({
  symbol,
  finnhubSymbol,
  quote,
  analysis,
  promptPreview,
  isFetching,
  autoPollEnabled,
  onToggleAutoPoll,
  secondsUntilNextFetch,
  lastFetchTime,
  statusMessage,
  finnhubConfigured,
  geminiConfigured,
  analysisSource = null,
  quotaExceeded = false,
  onManualFetch,
}) => {
  const [showJsonInspector, setShowJsonInspector] = useState(false);

  const actionColor = (action: string) => {
    if (action.includes('BUY')) {
      return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25';
    }
    if (action.includes('SHORT')) {
      return 'bg-rose-500/15 text-rose-300 border border-rose-500/25';
    }
    return 'bg-white/[0.05] text-zinc-300 border border-white/[0.1]';
  };

  return (
    <section
      aria-label="Finnhub 30-second Live Quote and Gemini Analysis"
      className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-5 text-xs flex flex-col gap-4"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/[0.06] pb-3.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-xl bg-white/[0.04] text-indigo-300 border border-white/[0.08] flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-sm font-semibold text-white tracking-tight truncate">
                Live Quote
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-white font-mono text-[10px] font-medium">
                {symbol}
              </span>
              <span
                data-testid="finnhub-status-badge"
                className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-medium border ${
                  quote
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                    : finnhubConfigured === false
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                    : 'bg-white/[0.04] text-zinc-400 border-white/[0.08]'
                }`}
              >
                {quote ? 'LIVE' : finnhubConfigured === false ? 'UNCONFIGURED' : 'UNAVAILABLE'}
              </span>
              {finnhubSymbol !== symbol && (
                <span className="text-[10px] font-mono text-zinc-500">({finnhubSymbol})</span>
              )}
            </div>
            <p className="text-[11px] font-mono text-zinc-500 truncate tabular-nums mt-0.5">
              {lastFetchTime ? `Last poll: ${lastFetchTime}` : '30s live Finnhub poll'}
            </p>
          </div>
        </div>

        {/* Poller Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.08] rounded-full px-2.5 py-1 text-[11px] font-mono tabular-nums">
            <Clock className="w-3 h-3 text-zinc-400" />
            <span className={autoPollEnabled ? 'text-zinc-200' : 'text-amber-300'}>
              {autoPollEnabled ? `${secondsUntilNextFetch}s` : 'Paused'}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleAutoPoll}
            aria-label={autoPollEnabled ? 'Pause 30s Finnhub auto-fetch' : 'Resume 30s Finnhub auto-fetch'}
            className="w-7 h-7 rounded-full flex items-center justify-center bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:text-white hover:border-white/20 transition-colors cursor-pointer"
            title={autoPollEnabled ? 'Pause 30s auto-fetch' : 'Resume 30s auto-fetch'}
          >
            {autoPollEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onManualFetch}
            disabled={isFetching}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-black font-medium text-xs hover:bg-zinc-200 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Fetching...' : 'Fetch Quote'}</span>
          </button>
        </div>
      </div>

      {/* Returned Finnhub Quote Metrics */}
      {quote ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-4 py-3">
            <span className="text-[11px] text-zinc-500 block mb-1">Current</span>
            <span className="text-base font-mono font-semibold text-white">${quote.c.toFixed(2)}</span>
          </div>
          <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-4 py-3">
            <span className="text-[11px] text-zinc-500 block mb-1">Change</span>
            <span
              className={`text-sm font-mono font-semibold flex items-center gap-1 ${
                (quote.d ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {(quote.d ?? 0) >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {(quote.d ?? 0) >= 0 ? '+' : ''}
              {(quote.d ?? 0).toFixed(2)} ({(quote.dp ?? 0) >= 0 ? '+' : ''}
              {(quote.dp ?? 0).toFixed(2)}%)
            </span>
          </div>
          <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-4 py-3">
            <span className="text-[11px] text-zinc-500 block mb-1">Day Range</span>
            <span className="text-sm font-mono font-medium text-zinc-200">
              ${quote.l.toFixed(2)} – ${quote.h.toFixed(2)}
            </span>
          </div>
          <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-4 py-3">
            <span className="text-[11px] text-zinc-500 block mb-1">Open / Prev Close</span>
            <span className="text-sm font-mono font-medium text-zinc-200">
              ${quote.o.toFixed(2)} / ${quote.pc.toFixed(2)}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-zinc-300">
          <AlertCircle className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <div className="min-w-0">
            <span className="font-medium text-zinc-200 mr-1.5">
              {finnhubConfigured === false
                ? 'FINNHUB_API_KEY not set'
                : 'Awaiting live quote'}
            </span>
            <span className="text-[11px] text-zinc-500">
              {statusMessage || 'Add FINNHUB_API_KEY in server .env to stream 30s live quotes.'}
            </span>
          </div>
        </div>
      )}

      {/* Analysis Output */}
      {analysis && (
        <div className="bg-[#111111] border border-white/[0.08] rounded-xl p-4 space-y-3 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-xs font-medium text-white">
                {analysisSource === 'TIME_SERIES_FALLBACK'
                  ? 'Intraday Quant Signal'
                  : 'Quote Signal Synthesis'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.04] text-zinc-400 border border-white/[0.08]">
                {analysis.intradayRegime}
              </span>
              {quotaExceeded && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  Fallback
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 font-mono">
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${actionColor(analysis.action)}`}>
                {analysis.action}
              </span>
              <span className="text-[11px] text-zinc-400">
                Vol {Math.round(analysis.volatilityScore)}%
              </span>
              <span className="text-[11px] text-emerald-400">
                {Math.round(analysis.confidence)}% conf
              </span>
            </div>
          </div>

          <p className="text-xs text-zinc-300 leading-relaxed">{analysis.thesis}</p>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500 pt-3 border-t border-white/[0.06] font-mono">
            <span>
              Target{' '}
              <strong className={analysis.targetPriceDeltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {analysis.targetPriceDeltaPct >= 0 ? '+' : ''}
                {analysis.targetPriceDeltaPct.toFixed(2)}%
              </strong>
            </span>
            <span>
              Support <strong className="text-zinc-200">${analysis.supportLevel.toFixed(2)}</strong>
            </span>
            <span>
              Resistance <strong className="text-zinc-200">${analysis.resistanceLevel.toFixed(2)}</strong>
            </span>
          </div>

          {quotaExceeded && statusMessage && (
            <div
              data-testid="finnhub-quota-notice"
              title={statusMessage}
              className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 truncate"
            >
              {statusMessage}
            </div>
          )}
        </div>
      )}

      {quote && !analysis && statusMessage && (
        <div
          title={statusMessage}
          className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-2.5 truncate"
        >
          {geminiConfigured === false
            ? 'GEMINI_API_KEY not configured — displaying live quote without synthesis.'
            : /quota|rate-limit|exceeded/i.test(statusMessage)
            ? 'AI quota limit reached — live quote remains active; retry anytime.'
            : statusMessage}
        </div>
      )}

      {/* Inspect Exact Finnhub JSON & Prompt */}
      {(quote || promptPreview) && (
        <div>
          <button
            type="button"
            aria-expanded={showJsonInspector}
            onClick={() => setShowJsonInspector((v) => !v)}
            className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showJsonInspector ? 'Hide' : 'Inspect'} raw payload</span>
            {showJsonInspector ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showJsonInspector && (
            <pre className="mt-2 p-3 rounded-xl bg-black border border-white/[0.08] font-mono text-[11px] text-zinc-300 overflow-x-auto max-h-48 leading-relaxed">
              {promptPreview || JSON.stringify(quote, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
};
