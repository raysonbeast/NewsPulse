/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { TrendingUp, TrendingDown, ChevronRight } from 'lucide-react';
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
    <div className="bg-[#000000] border-b border-[#262c36] py-1 px-2 overflow-x-auto flex items-center gap-1.5 select-none text-xs scrollbar-thin">
      <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#0f1216] rounded-[2px] border border-[#262c36] text-gray-300 shrink-0">
        <span className="w-1.5 h-1.5 rounded-[1px] bg-[#00c805]" />
        <span className="text-[10px] font-bold tracking-wider uppercase text-[#ff9900]">
          MARKET TAPE
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        {stocks.map((stock) => {
          const hasQuote = Boolean(stock.hasRealQuote && stock.price > 0);
          const isUp = stock.change >= 0;
          const flash = flashingSymbols[stock.symbol];
          const isSelected = selectedSymbol === stock.symbol;

          let flashClass = '';
          if (flash === 'up') flashClass = 'flash-up border-[#00c805]';
          else if (flash === 'down') flashClass = 'flash-down border-[#ff3b30]';

          return (
            <button
              key={stock.symbol}
              onClick={() => onSelectStock(stock.symbol)}
              className={`flex items-center gap-2 px-2 py-0.5 rounded-[2px] border transition-colors shrink-0 cursor-pointer tabular-nums ${
                isSelected
                  ? 'bg-[#14181f] border-[#ff9900] text-white'
                  : 'bg-[#0f1216] border-[#262c36] hover:border-[#4ea8de] text-gray-200'
              } ${flashClass}`}
            >
              <div className="flex items-center gap-1">
                <span className="font-bold text-white">{stock.symbol}</span>
                <span className="text-[10px] text-gray-500 hidden md:inline">{stock.exchange}</span>
              </div>

              <span className="font-mono font-bold text-gray-100 tabular-nums">
                {!hasQuote
                  ? 'N/A'
                  : stock.exchange === 'CRYPTO' || stock.price > 1000
                  ? stock.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                  : stock.price.toFixed(2)}
              </span>

              <div
                className={`flex items-center font-mono text-[11px] font-semibold tabular-nums ${
                  !hasQuote ? 'text-gray-500' : isUp ? 'text-[#22c55e]' : 'text-[#ef4444]'
                }`}
              >
                {hasQuote ? (
                  <>
                    {isUp ? (
                      <TrendingUp className="w-3 h-3 mr-0.5 inline" />
                    ) : (
                      <TrendingDown className="w-3 h-3 mr-0.5 inline" />
                    )}
                    <span>
                      {isUp ? '+' : ''}
                      {stock.changePct.toFixed(2)}%
                    </span>
                  </>
                ) : (
                  <span>N/A</span>
                )}
              </div>

              {stock.algoSignal && (
                <span
                  className={`text-[9px] px-1 py-0.2 rounded-[1px] font-bold tracking-tight ${
                    stock.algoSignal.includes('BUY')
                      ? 'bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/40'
                      : stock.algoSignal.includes('SHORT')
                      ? 'bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/40'
                      : 'bg-[#14181f] text-gray-300 border border-[#262c36]'
                  }`}
                >
                  {stock.algoSignal}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
