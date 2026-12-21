/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { StockTicker } from '../data/marketData';

interface TickerRibbonProps {
  stocks: StockTicker[];
  selectedSymbol: string;
  onSelectStock: (symbol: string) => void;
  flashingSymbols: Record<string, 'up' | 'down'>;
}

export const TickerRibbon: React.FC<TickerRibbonProps> = ({
  stocks,
  selectedSymbol,
  onSelectStock,
  flashingSymbols
}) => {
  return (
    <div className="bg-black/90 border-b border-white/[0.06] overflow-x-auto select-none">
      <div className="max-w-[1680px] mx-auto px-4 lg:px-6 h-10 flex items-center divide-x divide-white/[0.06]">
        <div className="flex items-center gap-2 pr-4 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
          <span className="text-[11px] font-medium text-zinc-400 tracking-wide">
            Markets
          </span>
        </div>

        <div className="flex items-center divide-x divide-white/[0.05]">
          {stocks.map((stock) => {
            const hasQuote = Boolean(stock.hasRealQuote && stock.price > 0);
            const isUp = stock.change >= 0;
            const flash = flashingSymbols[stock.symbol];
            const isSelected = selectedSymbol === stock.symbol;

            let flashClass = '';
            if (flash === 'up') flashClass = 'flash-up';
            else if (flash === 'down') flashClass = 'flash-down';

            return (
              <button
                key={stock.symbol}
                type="button"
                onClick={() => onSelectStock(stock.symbol)}
                className={`flex items-center gap-2.5 px-3.5 h-10 transition-colors shrink-0 cursor-pointer tabular-nums ${
                  isSelected
                    ? 'bg-white/[0.06] text-white'
                    : 'hover:bg-white/[0.03] text-zinc-300'
                } ${flashClass}`}
              >
                <span className="font-mono text-[11px] font-semibold text-white">
                  {stock.symbol}
                </span>

                <span className="font-mono text-[11px] text-zinc-400">
                  {!hasQuote
                    ? '—'
                    : stock.exchange === 'CRYPTO' || stock.price > 1000
                    ? stock.price.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })
                    : stock.price.toFixed(2)}
                </span>

                <span
                  className={`font-mono text-[11px] font-medium ${
                    !hasQuote
                      ? 'text-zinc-600'
                      : isUp
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {hasQuote
                    ? `${isUp ? '+' : ''}${stock.changePct.toFixed(2)}%`
                    : '—'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
