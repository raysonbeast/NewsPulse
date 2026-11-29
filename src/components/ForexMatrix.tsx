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
    <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] p-3 flex flex-col h-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 mb-2.5 border-b border-[#262c36] gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-[2px] bg-[#00c805]/10 text-[#22c55e] border border-[#00c805]/40">
            <DollarSign className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#ff9900] uppercase tracking-wider">
              Global Foreign Exchange &amp; Cross-Currency Matrix
            </h2>
            <p className="text-[11px] text-gray-400">
              Real spot FX rates, bid/ask spreads &amp; sovereign policy sensitivity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-mono bg-[#14181f] border border-[#262c36] px-2 py-1 rounded-[2px] tabular-nums">
          <span
            className={`w-1.5 h-1.5 rounded-[1px] ${
              anyLive ? 'bg-[#00c805]' : anyClose ? 'bg-[#ffb000]' : 'bg-[#ff3b30]'
            }`}
          />
          <span className={anyLive ? 'text-[#22c55e] font-bold' : anyClose ? 'text-[#ffb000] font-bold' : 'text-[#ef4444] font-bold'}>
            {anyLive ? 'LIVE FX FEED' : anyClose ? 'LAST CLOSE FX' : 'UNAVAILABLE'}
          </span>
          {latestTimestamp && (
            <span className="text-gray-400">
              ({new Date(latestTimestamp).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false })} ET)
            </span>
          )}
        </div>
      </div>

      {/* Grid of Forex Pairs */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 flex-1 overflow-y-auto pr-1">
        {forexList.map((fx) => {
          const hasQuote = Boolean(fx.hasRealQuote && fx.rate > 0);
          const isUp = fx.change >= 0;
          const precision = fx.pair.includes('JPY') ? 2 : 4;

          return (
            <div
              key={fx.pair}
              className="bg-[#08090a] border border-[#262c36] hover:border-[#ff9900] rounded-[2px] p-3 transition-colors flex flex-col justify-between tabular-nums"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-bold text-white">{fx.pair}</span>
                    <span className="text-[10px] font-mono px-1 py-0.2 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#4ea8de]">
                      {fx.dataStatus || 'UNAVAILABLE'}
                    </span>
                  </div>

                  {hasQuote ? (
                    <div className={`flex items-center font-mono text-xs font-bold ${isUp ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                      {isUp ? <TrendingUp className="w-3.5 h-3.5 mr-0.5" /> : <TrendingDown className="w-3.5 h-3.5 mr-0.5" />}
                      <span>{isUp ? '+' : ''}{fx.changePct.toFixed(2)}%</span>
                    </div>
                  ) : (
                    <span className="text-xs font-mono text-gray-500 font-bold">N/A</span>
                  )}
                </div>

                <div className="flex items-baseline justify-between mb-2">
                  <span className="text-2xl font-mono font-bold text-white tracking-tight">
                    {hasQuote ? fx.rate.toFixed(precision) : 'N/A'}
                  </span>
                  <span className="text-xs font-mono text-gray-400">
                    Delta: {hasQuote ? `${isUp ? '+' : ''}${fx.change.toFixed(precision)}` : 'N/A'}
                  </span>
                </div>

                {/* Bid Ask Spread */}
                <div className="grid grid-cols-2 gap-2 bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] text-[11px] font-mono mb-2">
                  <div>
                    <span className="text-gray-500 block text-[10px]">BID</span>
                    <span className="font-bold text-[#22c55e]">
                      {hasQuote ? fx.bid.toFixed(precision) : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-[10px]">ASK</span>
                    <span className="font-bold text-[#ef4444]">
                      {hasQuote ? fx.ask.toFixed(precision) : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Day Range */}
                <div className="flex items-center justify-between text-[10px] font-mono text-gray-400 mb-2">
                  <span>Low: {hasQuote ? fx.low.toFixed(precision) : 'N/A'}</span>
                  <div className="flex-1 mx-2 bg-[#262c36] h-1 rounded-none overflow-hidden">
                    <div
                      className="bg-[#ff9900] h-full"
                      style={{
                        width: hasQuote
                          ? `${Math.min(100, Math.max(0, ((fx.rate - fx.low) / (fx.high - fx.low || 1)) * 100))}%`
                          : '0%',
                      }}
                    />
                  </div>
                  <span>High: {hasQuote ? fx.high.toFixed(precision) : 'N/A'}</span>
                </div>
              </div>

              {/* Macro Impact Note */}
              <div className="mt-2 pt-2 border-t border-[#262c36] text-[10px] text-gray-400 leading-snug">
                <span className="text-[#ff9900] font-bold">IMPACT: </span>
                {fx.impactNote}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
