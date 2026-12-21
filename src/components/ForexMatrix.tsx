/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DollarSign, TrendingUp, TrendingDown } from 'lucide-react';
import { ForexPair } from '../data/marketData';

interface ForexMatrixProps {
  forexList: ForexPair[];
  onSelectPair?: (pair: string) => void;
}

export const ForexMatrix: React.FC<ForexMatrixProps> = ({ forexList }) => {
  const anyLive = forexList.some((f) => f.hasRealQuote && f.dataStatus === 'LIVE');
  const anyClose = forexList.some((f) => f.hasRealQuote);
  const latestTimestamp = forexList.find((f) => f.lastUpdatedAt)?.lastUpdatedAt;

  return (
    <div className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-6 flex flex-col h-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 mb-6 border-b border-white/[0.06] gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-indigo-300">
            <DollarSign className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white tracking-tight">
              Forex Matrix
            </h2>
            <p className="text-xs text-zinc-400">
              Spot FX rates, bid/ask spreads, and sovereign policy sensitivity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono bg-white/[0.03] border border-white/[0.08] px-3.5 py-1.5 rounded-full tabular-nums">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              anyLive ? 'bg-emerald-400' : anyClose ? 'bg-amber-400' : 'bg-rose-400'
            }`}
          />
          <span
            className={
              anyLive
                ? 'text-emerald-300 font-medium'
                : anyClose
                ? 'text-amber-300 font-medium'
                : 'text-rose-300 font-medium'
            }
          >
            {anyLive ? 'Live FX Feed' : anyClose ? 'Last Close FX' : 'Unavailable'}
          </span>
          {latestTimestamp && (
            <span className="text-zinc-500">
              · {new Date(latestTimestamp).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false })} ET
            </span>
          )}
        </div>
      </div>

      {/* Grid of Forex Pairs */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 flex-1 overflow-y-auto pr-1">
        {forexList.map((fx) => {
          const hasQuote = Boolean(fx.hasRealQuote && fx.rate > 0);
          const isUp = fx.change >= 0;
          const precision = fx.pair.includes('JPY') ? 2 : 4;

          return (
            <div
              key={fx.pair}
              className="bg-[#111111] border border-white/[0.08] hover:border-white/[0.16] rounded-2xl p-5 transition-colors flex flex-col justify-between tabular-nums"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold text-white tracking-tight">{fx.pair}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-400">
                      {fx.dataStatus || 'UNAVAILABLE'}
                    </span>
                  </div>

                  {hasQuote ? (
                    <div
                      className={`flex items-center gap-1 font-mono text-xs font-medium px-2 py-0.5 rounded-full ${
                        isUp
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-rose-500/10 text-rose-400'
                      }`}
                    >
                      {isUp ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      <span>
                        {isUp ? '+' : ''}
                        {fx.changePct.toFixed(2)}%
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-mono text-zinc-500">N/A</span>
                  )}
                </div>

                <div className="flex items-baseline justify-between mb-4">
                  <span className="text-3xl font-mono font-semibold text-white tracking-tight">
                    {hasQuote ? fx.rate.toFixed(precision) : 'N/A'}
                  </span>
                  <span className="text-xs font-mono text-zinc-500">
                    {hasQuote ? `${isUp ? '+' : ''}${fx.change.toFixed(precision)}` : '—'}
                  </span>
                </div>

                {/* Bid Ask Spread */}
                <div className="grid grid-cols-2 gap-3 bg-black/50 p-3 rounded-xl border border-white/[0.06] text-xs font-mono mb-4">
                  <div>
                    <span className="text-zinc-500 block text-[10px] uppercase tracking-wider mb-0.5">Bid</span>
                    <span className="font-medium text-emerald-400">
                      {hasQuote ? fx.bid.toFixed(precision) : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px] uppercase tracking-wider mb-0.5">Ask</span>
                    <span className="font-medium text-rose-400">
                      {hasQuote ? fx.ask.toFixed(precision) : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Day Range */}
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 mb-3">
                  <span>{hasQuote ? fx.low.toFixed(precision) : 'N/A'}</span>
                  <div className="flex-1 mx-3 bg-white/[0.08] h-1 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-400 h-full rounded-full transition-all"
                      style={{
                        width: hasQuote
                          ? `${Math.min(100, Math.max(0, ((fx.rate - fx.low) / (fx.high - fx.low || 1)) * 100))}%`
                          : '0%'
                      }}
                    />
                  </div>
                  <span>{hasQuote ? fx.high.toFixed(precision) : 'N/A'}</span>
                </div>
              </div>

              {/* Macro Impact Note */}
              <div className="mt-2 pt-3 border-t border-white/[0.06] text-xs text-zinc-400 leading-relaxed">
                {fx.impactNote}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
