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
    if (action.includes('BUY')) return 'bg-[#00c805] text-black';
    if (action.includes('SHORT')) return 'bg-[#ff3b30] text-white';
    return 'bg-[#14181f] text-gray-200 border border-[#262c36]';
  };

  return (
    <section
      aria-label="Finnhub 30-second Live Quote and Gemini Analysis"
      className="bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2 text-xs flex flex-col gap-1.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#262c36] pb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1 rounded-[2px] bg-[#ff9900]/10 text-[#ff9900] border border-[#ff9900]/40 shrink-0">
            <Activity className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-[11px] font-bold text-[#ff9900] uppercase tracking-wider">
                FINNHUB 30s QUOTE &rarr; GEMINI
              </h3>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#ffb000] font-mono text-[10px] font-bold">
                {symbol}
              </span>
              <span
                data-testid="finnhub-status-badge"
                className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] font-bold border ${
                  quote
                    ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/50'
                    : finnhubConfigured === false
                    ? 'bg-[#facc15]/15 text-[#facc15] border-[#facc15]/50'
                    : 'bg-[#14181f] text-gray-400 border-[#262c36]'
                }`}
              >
                {quote ? 'LIVE' : finnhubConfigured === false ? 'UNCONFIGURED' : 'UNAVAILABLE'}
              </span>
              {finnhubSymbol !== symbol && (
                <span className="text-[10px] font-mono text-gray-500">({finnhubSymbol})</span>
              )}
            </div>
            <p className="text-[10px] font-mono text-gray-400 truncate tabular-nums">
              {lastFetchTime ? `Last Finnhub poll: ${lastFetchTime}` : '30s live fetch() -> /api/finnhub/quote -> Gemini prompt'}
            </p>
          </div>
        </div>

        {/* Poller Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 bg-[#14181f] border border-[#262c36] rounded-[2px] px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
            <Clock className="w-3 h-3 text-[#4ea8de]" />
            <span className={autoPollEnabled ? 'text-[#22c55e] font-bold' : 'text-[#facc15] font-bold'}>
              {autoPollEnabled ? `${secondsUntilNextFetch}s` : 'PAUSED'}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleAutoPoll}
            aria-label={autoPollEnabled ? 'Pause 30s Finnhub auto-fetch' : 'Resume 30s Finnhub auto-fetch'}
            className="p-1 rounded-[2px] bg-[#14181f] border border-[#262c36] text-gray-300 hover:text-[#ff9900] hover:border-[#ff9900] transition-colors cursor-pointer"
            title={autoPollEnabled ? 'Pause 30s auto-fetch' : 'Resume 30s auto-fetch'}
          >
            {autoPollEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onManualFetch}
            disabled={isFetching}
            className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#ff9900] text-black font-bold text-[10px] hover:bg-[#ffb000] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'FETCHING...' : 'FETCH QUOTE'}</span>
          </button>
        </div>
      </div>

      {/* Returned Finnhub Quote JSON Metrics */}
      {quote ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 text-[11px] tabular-nums">
          <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] px-2 py-1">
            <span className="text-[9px] text-gray-500 font-semibold block">CURRENT (c)</span>
            <span className="text-xs font-mono font-bold text-white">${quote.c.toFixed(2)}</span>
          </div>
          <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] px-2 py-1">
            <span className="text-[9px] text-gray-500 font-semibold block">CHANGE (d / dp)</span>
            <span className={`text-[11px] font-mono font-bold flex items-center gap-1 ${(quote.d ?? 0) >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
              {(quote.d ?? 0) >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {(quote.d ?? 0) >= 0 ? '+' : ''}{(quote.d ?? 0).toFixed(2)} ({(quote.dp ?? 0) >= 0 ? '+' : ''}{(quote.dp ?? 0).toFixed(2)}%)
            </span>
          </div>
          <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] px-2 py-1">
            <span className="text-[9px] text-gray-500 font-semibold block">RANGE (l - h)</span>
            <span className="text-[11px] font-mono font-semibold text-gray-200">
              ${quote.l.toFixed(2)}–${quote.h.toFixed(2)}
            </span>
          </div>
          <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] px-2 py-1">
            <span className="text-[9px] text-gray-500 font-semibold block">OPEN / PREV</span>
            <span className="text-[11px] font-mono font-semibold text-gray-200">
              ${quote.o.toFixed(2)} / ${quote.pc.toFixed(2)}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] p-2.5 flex items-start gap-2 text-[11px] text-gray-300">
          <AlertCircle className="w-4 h-4 text-[#ff9900] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-gray-100">
              {finnhubConfigured === false
                ? 'Finnhub Live Quote Feed Awaiting API Key'
                : 'Awaiting Live Finnhub Quote'}
            </div>
            <p className="text-[10px] text-gray-400 leading-relaxed">
              {statusMessage ||
                'Set FINNHUB_API_KEY in your server environment (.env) to stream live quotes every 30 seconds directly into Gemini 4 Hydrogen.'}
            </p>
          </div>
        </div>
      )}

      {/* Gemini 4 Hydrogen Analysis Output from Returned Finnhub JSON */}
      {analysis && (
        <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] p-2.5 space-y-2 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#ff9900]" />
              <span className="text-[10px] font-bold text-[#ff9900] uppercase tracking-wider">
                {analysisSource === 'TIME_SERIES_FALLBACK'
                  ? 'INTRADAY QUANT SIGNAL (FALLBACK)'
                  : 'GEMINI-4-HYDROGEN QUOTE SIGNAL'}
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#08090a] text-[#38bdf8] border border-[#262c36]">
                {analysis.intradayRegime}
              </span>
              {quotaExceeded && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#facc15]/15 text-[#facc15] border border-[#facc15]/40">
                  GEMINI QUOTA FALLBACK
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 font-mono">
              <span className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold ${actionColor(analysis.action)}`}>
                {analysis.action}
              </span>
              <span className="text-[10px] text-gray-300 font-bold">
                VOL {Math.round(analysis.volatilityScore)}%
              </span>
              <span className="text-[10px] text-[#22c55e] font-bold">
                {Math.round(analysis.confidence)}% CONF
              </span>
            </div>
          </div>

          <p className="text-[11px] text-gray-200 leading-relaxed">{analysis.thesis}</p>

          <div className="flex flex-wrap items-center gap-3 text-[10px] text-gray-400 pt-1.5 border-t border-[#262c36] font-mono">
            <span>
              Target Move:{' '}
              <strong className={analysis.targetPriceDeltaPct >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'}>
                {analysis.targetPriceDeltaPct >= 0 ? '+' : ''}
                {analysis.targetPriceDeltaPct.toFixed(2)}%
              </strong>
            </span>
            <span>
              Support: <strong className="text-gray-100">${analysis.supportLevel.toFixed(2)}</strong>
            </span>
            <span>
              Resistance: <strong className="text-gray-100">${analysis.resistanceLevel.toFixed(2)}</strong>
            </span>
          </div>

          {quotaExceeded && statusMessage && (
            <div
              data-testid="finnhub-quota-notice"
              title={statusMessage}
              className="text-[10px] font-mono text-[#facc15] bg-[#facc15]/10 border border-[#facc15]/30 rounded-[2px] px-2 py-1 truncate"
            >
              {statusMessage}
            </div>
          )}
        </div>
      )}

      {/* Honest status line if quote succeeded but Gemini failed/missing */}
      {quote && !analysis && statusMessage && (
        <div
          title={statusMessage}
          className="text-[10px] text-[#facc15] bg-[#facc15]/10 border border-[#facc15]/40 rounded-[2px] px-2.5 py-1.5 truncate"
        >
          {geminiConfigured === false
            ? 'GEMINI_API_KEY not configured in server environment (.env) — raw Finnhub quote updated without AI analysis.'
            : /quota|rate-limit|exceeded/i.test(statusMessage)
            ? 'Gemini API rate/quota limit reached — live Finnhub quote active; click FETCH QUOTE to retry.'
            : statusMessage}
        </div>
      )}

      {/* Inspect Exact Finnhub JSON & Gemini Prompt */}
      {(quote || promptPreview) && (
        <div>
          <button
            type="button"
            aria-expanded={showJsonInspector}
            onClick={() => setShowJsonInspector(v => !v)}
            className="flex items-center gap-1.5 text-[10px] font-semibold text-[#4ea8de] hover:text-[#ff9900] transition-colors cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            <span>{showJsonInspector ? 'HIDE' : 'INSPECT'} FINNHUB JSON &amp; GEMINI PROMPT PAYLOAD</span>
            {showJsonInspector ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {showJsonInspector && (
            <pre className="mt-1.5 p-2 rounded-[2px] bg-[#000000] border border-[#262c36] font-mono text-[10px] text-[#22c55e] overflow-x-auto max-h-44 leading-snug">
              {promptPreview || JSON.stringify(quote, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
};
