/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Search,
  Layers,
  Crosshair,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertCircle,
  Star,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { StockTicker, Candle } from '../data/marketData';
import {
  CANONICAL_SECTORS,
  CanonicalSector,
  MARKET_UNIVERSE,
  MarketUniverseFilter,
  UniverseSymbolMeta,
} from '../data/marketUniverse';
import { updateCandlesWithTick } from '../utils/marketSyncEngine';
import {
  calculateVisibleWindow,
  computePanStepBars,
  computePriceBounds,
  clampChartZoom,
} from '../utils/chartViewport';
import { safeFetchJson } from '../utils/safeFetch';
import {
  computeTimeSeriesFeatures,
  MarketDataStatus,
  RealQuoteSnapshot,
  TimeSeriesFeatures,
} from '../utils/timeSeriesEngine';
import {
  computeUniverseCounts,
  computeUniverseSectorCounts,
  deriveAlgoSignalFromFeatures,
  filterSymbolUniverse,
  normalizeTickerInput,
  paginateSymbols,
  resolveStockTicker,
  VALID_UNIVERSE_FILTERS,
} from '../utils/symbolUniverse';
import { useAuth } from '../context/AuthContext';

interface StockChartStationProps {
  stocks: StockTicker[];
  selectedSymbol: string;
  onSelectStock: (symbol: string) => void;
  flashingSymbols: Record<string, 'up' | 'down'>;
  onRefreshAll?: () => void;
  isRefreshing?: boolean;
  refreshNonce?: number;
  compact?: boolean;
  quotesBySymbol?: Record<string, StockTicker>;
  universeSymbols?: UniverseSymbolMeta[];
  onVisibleSymbolsChange?: (symbols: string[]) => void;
}

type ChartType = 'candlestick' | 'line';
type Timeframe = '1D' | '5D' | '1M' | '6M' | '1Y' | '5Y';

interface CandlesApiResponse {
  ok: boolean;
  symbol: string;
  timeframe: Timeframe;
  dataStatus: MarketDataStatus;
  fetchedAt?: string;
  regularMarketTime?: string | null;
  quote?: RealQuoteSnapshot | null;
  candles: Candle[];
  timeSeriesFeatures?: TimeSeriesFeatures | null;
  error?: string | null;
}

function computeRsiSeries(candles: Candle[], period = 14): Array<number | null> {
  if (candles.length === 0) return [];
  const rsiValues: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) {
    // Fallback short-window momentum RSI when bars <= period
    for (let i = 1; i < candles.length; i++) {
      let gains = 0;
      let losses = 0;
      for (let j = 1; j <= i; j++) {
        const diff = candles[j].close - candles[j - 1].close;
        if (diff >= 0) gains += diff;
        else losses += Math.abs(diff);
      }
      const rs = losses === 0 ? (gains > 0 ? 100 : 1) : gains / losses;
      rsiValues[i] = losses === 0 && gains === 0 ? 50 : 100 - 100 / (1 + rs);
    }
    return rsiValues;
  }

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) avgGain += diff;
    else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  rsiValues[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsiValues[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return rsiValues;
}

export const StockChartStation: React.FC<StockChartStationProps> = ({
  stocks,
  selectedSymbol,
  onSelectStock,
  flashingSymbols,
  onRefreshAll,
  isRefreshing = false,
  refreshNonce = 0,
  compact = false,
  quotesBySymbol = {},
  universeSymbols = MARKET_UNIVERSE,
  onVisibleSymbolsChange,
}) => {
  const { user, watchlist, toggleWatchlistSymbol } = useAuth();
  const [chartType, setChartType] = useState<ChartType>('candlestick');
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [searchFilter, setSearchFilter] = useState('');
  const [activeExchange, setActiveExchange] = useState<MarketUniverseFilter>('ALL');
  const [activeSector, setActiveSector] = useState<'ALL' | CanonicalSector>('ALL');
  const [watchPage, setWatchPage] = useState<number>(1);
  const WATCH_PAGE_SIZE = 20;

  // Indicator toggles
  const [showSMA20, setShowSMA20] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [showRSI, setShowRSI] = useState(true);

  // Interactive Zoom & Pan state over candle window
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [panOffsetFromRight, setPanOffsetFromRight] = useState<number>(0);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const dragStartRef = useRef<{ x: number; startPan: number }>({ x: 0, startPan: 0 });
  const [resizeTick, setResizeTick] = useState<number>(0);

  // Real historical candles & status
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candleQuote, setCandleQuote] = useState<RealQuoteSnapshot | null>(null);
  const [candlesLoading, setCandlesLoading] = useState<boolean>(true);
  const [candlesError, setCandlesError] = useState<string | null>(null);
  const [candlesStatus, setCandlesStatus] = useState<MarketDataStatus>('UNAVAILABLE');
  const [candlesFetchedAt, setCandlesFetchedAt] = useState<string | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const resolvedBaseStock = useMemo(() => {
    return resolveStockTicker(selectedSymbol, stocks, quotesBySymbol);
  }, [selectedSymbol, stocks, quotesBySymbol]);

  const currentStock = useMemo<StockTicker>(() => {
    if (
      candleQuote &&
      candleQuote.symbol.toUpperCase() === resolvedBaseStock.symbol.toUpperCase() &&
      candleQuote.price > 0
    ) {
      return {
        ...resolvedBaseStock,
        price: resolvedBaseStock.hasRealQuote ? resolvedBaseStock.price : Number(candleQuote.price.toFixed(2)),
        change: resolvedBaseStock.hasRealQuote ? resolvedBaseStock.change : Number(candleQuote.change.toFixed(2)),
        changePct: resolvedBaseStock.hasRealQuote
          ? resolvedBaseStock.changePct
          : Number(candleQuote.changePct.toFixed(2)),
        open: resolvedBaseStock.hasRealQuote ? resolvedBaseStock.open : Number(candleQuote.open.toFixed(2)),
        high: resolvedBaseStock.hasRealQuote ? resolvedBaseStock.high : Number(candleQuote.high.toFixed(2)),
        low: resolvedBaseStock.hasRealQuote ? resolvedBaseStock.low : Number(candleQuote.low.toFixed(2)),
        volume:
          resolvedBaseStock.volume && resolvedBaseStock.volume !== 'N/A'
            ? resolvedBaseStock.volume
            : candleQuote.volume || 'N/A',
        week52High:
          resolvedBaseStock.week52High > 0
            ? resolvedBaseStock.week52High
            : candleQuote.week52High ?? 0,
        week52Low:
          resolvedBaseStock.week52Low > 0
            ? resolvedBaseStock.week52Low
            : candleQuote.week52Low ?? 0,
        hasRealQuote: true,
        dataStatus: resolvedBaseStock.hasRealQuote
          ? resolvedBaseStock.dataStatus
          : candleQuote.dataStatus,
      };
    }
    return resolvedBaseStock;
  }, [resolvedBaseStock, candleQuote]);

  // Fetch real historical OHLCV candles whenever symbol, timeframe, or refreshNonce changes
  useEffect(() => {
    let cancelled = false;

    const loadCandles = async () => {
      setCandlesLoading(true);
      setCandlesError(null);
      const res = await safeFetchJson<CandlesApiResponse>(
        `/api/market/candles?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${encodeURIComponent(
          timeframe
        )}`
      );

      if (cancelled) return;

      if (res.data?.quote) {
        setCandleQuote(res.data.quote);
      } else {
        setCandleQuote(null);
      }

      if (!res.ok || !res.data || !res.data.ok || !Array.isArray(res.data.candles) || res.data.candles.length === 0) {
        setCandles([]);
        setCandlesStatus(res.data?.dataStatus ?? 'UNAVAILABLE');
        setCandlesFetchedAt(res.data?.fetchedAt ?? new Date().toISOString());
        setCandlesError(res.data?.error || res.error || `Historical candles unavailable for ${selectedSymbol}.`);
        setCandlesLoading(false);
        return;
      }

      setCandles(res.data.candles);
      setCandlesStatus(res.data.dataStatus);
      setCandlesFetchedAt(res.data.fetchedAt ?? new Date().toISOString());
      setCandlesError(null);
      setCandlesLoading(false);
    };

    void loadCandles();
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, timeframe, refreshNonce]);

  // Reset zoom/pan when symbol or timeframe changes
  useEffect(() => {
    setZoomLevel(1.0);
    setPanOffsetFromRight(0);
    setHoveredCandle(null);
  }, [selectedSymbol, timeframe]);

  // Update final real candle bar only when a verified real quote price arrives
  useEffect(() => {
    if (!currentStock?.hasRealQuote || currentStock.price <= 0) return;
    setCandles((prev) => updateCandlesWithTick(prev, currentStock.price));
  }, [currentStock?.price, currentStock?.hasRealQuote]);

  // Observe container resize so canvas always matches exact box dimensions
  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setResizeTick((t) => t + 1);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const timeSeriesFeatures = useMemo(() => {
    return computeTimeSeriesFeatures(selectedSymbol, candles);
  }, [selectedSymbol, candles]);

  const universeCounts = useMemo(
    () => computeUniverseCounts(universeSymbols),
    [universeSymbols]
  );

  const universeSectorCounts = useMemo(
    () => computeUniverseSectorCounts(universeSymbols, activeExchange),
    [universeSymbols, activeExchange]
  );

  // Filtered & paginated symbol universe for Market Securities Watch
  const filteredUniverse = useMemo(() => {
    return filterSymbolUniverse(universeSymbols, {
      filter: activeExchange,
      sector: activeSector,
      query: searchFilter,
    });
  }, [universeSymbols, activeExchange, activeSector, searchFilter]);

  const paginatedUniverse = useMemo(() => {
    return paginateSymbols(filteredUniverse, watchPage, WATCH_PAGE_SIZE);
  }, [filteredUniverse, watchPage]);

  // Reset to page 1 when search query, exchange filter, or sector filter changes
  useEffect(() => {
    setWatchPage(1);
  }, [searchFilter, activeExchange, activeSector]);

  const getWatchSectorBadgeStyle = (sector: CanonicalSector): { short: string; className: string } => {
    switch (sector) {
      case 'Technology & Semiconductors':
        return { short: 'TECH / SEMI', className: 'text-[#38bdf8] border-[#38bdf8]/35 bg-[#38bdf8]/10' };
      case 'Energy & Commodities':
        return { short: 'ENERGY / CMDTY', className: 'text-[#f59e0b] border-[#f59e0b]/35 bg-[#f59e0b]/10' };
      case 'Automobiles & EVs':
        return { short: 'AUTOS / EV', className: 'text-[#a78bfa] border-[#a78bfa]/35 bg-[#a78bfa]/10' };
      case 'Financials & Banking':
        return { short: 'FINANCIALS', className: 'text-[#22c55e] border-[#22c55e]/35 bg-[#22c55e]/10' };
      case 'Industrials & Defense':
        return { short: 'INDUST / DEF', className: 'text-[#fb923c] border-[#fb923c]/35 bg-[#fb923c]/10' };
      case 'Consumer & Retail':
        return { short: 'CONSUMER', className: 'text-[#f472b6] border-[#f472b6]/35 bg-[#f472b6]/10' };
      case 'Healthcare':
        return { short: 'HEALTHCARE', className: 'text-[#34d399] border-[#34d399]/35 bg-[#34d399]/10' };
      case 'Global / Macro':
      default:
        return { short: 'GLOBAL / MACRO', className: 'text-[#ffb000] border-[#ffb000]/35 bg-[#ffb000]/10' };
    }
  };

  // Notify parent of visible page symbols so on-demand quote batches fetch only visible rows
  const visibleSymbolKey = useMemo(
    () => paginatedUniverse.items.map((item) => item.symbol).join(','),
    [paginatedUniverse.items]
  );

  useEffect(() => {
    if (compact || !onVisibleSymbolsChange) return;
    const syms = visibleSymbolKey ? visibleSymbolKey.split(',') : [];
    onVisibleSymbolsChange(syms);
  }, [compact, visibleSymbolKey, onVisibleSymbolsChange]);

  const derivedAdvice = useMemo(() => {
    const isCoreStock = stocks.some(
      (s) => s.symbol.toUpperCase() === currentStock.symbol.toUpperCase()
    );
    if (isCoreStock && !timeSeriesFeatures) {
      return {
        action: currentStock.algoSignal,
        confidence: currentStock.signalConfidence,
      };
    }
    return deriveAlgoSignalFromFeatures(
      timeSeriesFeatures,
      currentStock.algoSignal,
      currentStock.signalConfidence
    );
  }, [stocks, currentStock, timeSeriesFeatures]);

  // Compute visible zoomed/panned candle slice
  const viewport = useMemo(() => {
    return calculateVisibleWindow(candles.length, zoomLevel, panOffsetFromRight);
  }, [candles.length, zoomLevel, panOffsetFromRight]);

  const visibleCandles = useMemo(() => {
    return candles.slice(viewport.startIndex, viewport.endIndex);
  }, [candles, viewport.startIndex, viewport.endIndex]);

  const handleZoomIn = useCallback(() => {
    setZoomLevel((prev) => clampChartZoom(prev * 1.35));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomLevel((prev) => {
      const next = clampChartZoom(prev / 1.35);
      if (next <= 1.01) setPanOffsetFromRight(0);
      return next;
    });
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoomLevel(1.0);
    setPanOffsetFromRight(0);
  }, []);

  // Attach non-passive wheel zoom listener to canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.2 : 0.83;
      setZoomLevel((prev) => {
        const next = clampChartZoom(prev * factor);
        if (next <= 1.01) setPanOffsetFromRight(0);
        return next;
      });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || zoomLevel <= 1.01) return;
    setIsPanning(true);
    dragStartRef.current = { x: e.clientX, startPan: panOffsetFromRight };
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  // Precompute SMA20 and real 14-period RSI across full series
  const fullSma20 = useMemo(() => {
    return candles.map((_, i) => {
      if (i < 19) return null;
      let sum = 0;
      for (let j = 0; j < 20; j++) sum += candles[i - j].close;
      return sum / 20;
    });
  }, [candles]);

  const fullRsi14 = useMemo(() => computeRsiSeries(candles, 14), [candles]);

  const liveLinePrice = useMemo(() => {
    if (currentStock?.hasRealQuote && currentStock.price > 0) return currentStock.price;
    return candles.length > 0 ? candles[candles.length - 1].close : 0;
  }, [currentStock?.hasRealQuote, currentStock?.price, candles]);

  // Render chart on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || visibleCandles.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const width = rect.width;
    const height = rect.height;

    ctx.fillStyle = '#08090a';
    ctx.fillRect(0, 0, width, height);

    const padTop = 14;
    const rsiHeight = showRSI ? Math.max(38, Math.min(54, Math.round(height * 0.17))) : 0;
    const xAxisHeight = 18;
    const padBottom = xAxisHeight + (showRSI ? rsiHeight + 14 : 4);
    const padLeft = 8;
    const padRight = 64;
    const chartHeight = Math.max(80, height - padTop - padBottom);
    const chartWidth = Math.max(80, width - padLeft - padRight);

    const visibleSma = showSMA20
      ? fullSma20
          .slice(viewport.startIndex, viewport.endIndex)
          .filter((v): v is number => v !== null)
      : [];

    const includeLivePrice =
      viewport.endIndex === candles.length && liveLinePrice > 0 ? [liveLinePrice] : [];

    const { minPrice, maxPrice, priceRange } = computePriceBounds(
      visibleCandles,
      [...visibleSma, ...includeLivePrice]
    );

    const hasLiveBadge = viewport.endIndex === candles.length && liveLinePrice > 0;
    const liveBadgeY = hasLiveBadge
      ? padTop + chartHeight - ((liveLinePrice - minPrice) / priceRange) * chartHeight
      : null;

    const gridRows = 5;
    ctx.lineWidth = 1;
    for (let i = 0; i <= gridRows; i++) {
      const y = padTop + (chartHeight / gridRows) * i;
      ctx.strokeStyle = '#1b2029';
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();

      if (
        liveBadgeY !== null &&
        liveBadgeY >= padTop &&
        liveBadgeY <= padTop + chartHeight &&
        Math.abs(y - liveBadgeY) < 13
      ) {
        continue;
      }

      const priceVal = maxPrice - (priceRange / gridRows) * i;
      ctx.fillStyle = '#9ca3af';
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      const label = priceVal >= 1000 ? priceVal.toFixed(0) : priceVal.toFixed(2);
      ctx.fillText(label, width - padRight + 6, y + 3);
    }

    const spacing = chartWidth / visibleCandles.length;
    const candleWidth = Math.max(3, Math.min(18, spacing * 0.68));
    const timeTickStep = Math.max(1, Math.floor(visibleCandles.length / 5));

    ctx.font = '9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < visibleCandles.length; i += timeTickStep) {
      const x = padLeft + i * spacing + spacing / 2;
      ctx.strokeStyle = '#131720';
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + chartHeight);
      ctx.stroke();

      ctx.fillStyle = '#6b7280';
      ctx.fillText(visibleCandles[i].time, x, padTop + chartHeight + 13);
    }

    if (showVolume) {
      const maxVol = Math.max(1, ...visibleCandles.map((c) => c.volume));
      const volHeight = chartHeight * 0.22;
      visibleCandles.forEach((c, i) => {
        if (c.volume <= 0) return;
        const x = padLeft + i * spacing + spacing / 2;
        const vH = (c.volume / maxVol) * volHeight;
        const y = padTop + chartHeight - vH;
        ctx.fillStyle =
          c.close >= c.open ? 'rgba(0, 200, 5, 0.25)' : 'rgba(255, 59, 48, 0.25)';
        ctx.fillRect(x - candleWidth / 2, y, candleWidth, vH);
      });
    }

    if (chartType === 'candlestick') {
      visibleCandles.forEach((c, i) => {
        const x = padLeft + i * spacing + spacing / 2;
        const isUp = c.close >= c.open;
        const openY = padTop + chartHeight - ((c.open - minPrice) / priceRange) * chartHeight;
        const closeY = padTop + chartHeight - ((c.close - minPrice) / priceRange) * chartHeight;
        const highY = padTop + chartHeight - ((c.high - minPrice) / priceRange) * chartHeight;
        const lowY = padTop + chartHeight - ((c.low - minPrice) / priceRange) * chartHeight;

        ctx.strokeStyle = isUp ? '#22c55e' : '#ff3b30';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x, highY);
        ctx.lineTo(x, lowY);
        ctx.stroke();

        const topY = Math.min(openY, closeY);
        const bodyH = Math.max(2, Math.abs(closeY - openY));
        ctx.fillStyle = isUp ? '#00c805' : '#ff3b30';
        ctx.fillRect(x - candleWidth / 2, topY, candleWidth, bodyH);
      });
    } else {
      ctx.beginPath();
      visibleCandles.forEach((c, i) => {
        const x = padLeft + i * spacing + spacing / 2;
        const y = padTop + chartHeight - ((c.close - minPrice) / priceRange) * chartHeight;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#ff9900';
      ctx.lineWidth = 2;
      ctx.stroke();

      const lastX = padLeft + (visibleCandles.length - 1) * spacing + spacing / 2;
      ctx.lineTo(lastX, padTop + chartHeight);
      ctx.lineTo(padLeft + spacing / 2, padTop + chartHeight);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + chartHeight);
      grad.addColorStop(0, 'rgba(255, 153, 0, 0.24)');
      grad.addColorStop(1, 'rgba(255, 153, 0, 0.0)');
      ctx.fillStyle = grad;
      ctx.fill();
    }

    if (showSMA20) {
      ctx.beginPath();
      let started = false;
      visibleCandles.forEach((_, i) => {
        const sma = fullSma20[viewport.startIndex + i];
        if (sma === null || sma === undefined) return;
        const x = padLeft + i * spacing + spacing / 2;
        const y = padTop + chartHeight - ((sma - minPrice) / priceRange) * chartHeight;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      if (started) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    if (showRSI && rsiHeight > 0) {
      const rsiTop = padTop + chartHeight + xAxisHeight + 8;

      ctx.strokeStyle = '#222c3d';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, rsiTop - 4);
      ctx.lineTo(width - padRight, rsiTop - 4);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('RSI(14)', padLeft + 4, rsiTop + 7);

      const y70 = rsiTop + rsiHeight * 0.3;
      const y30 = rsiTop + rsiHeight * 0.7;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.moveTo(padLeft, y70);
      ctx.lineTo(width - padRight, y70);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath();
      ctx.moveTo(padLeft, y30);
      ctx.lineTo(width - padRight, y30);
      ctx.stroke();

      ctx.beginPath();
      let rsiStarted = false;
      visibleCandles.forEach((_, i) => {
        const rsiVal = fullRsi14[viewport.startIndex + i];
        if (rsiVal === null || rsiVal === undefined) return;
        const x = padLeft + i * spacing + spacing / 2;
        const clampedRsi = Math.max(0, Math.min(100, rsiVal));
        const y = rsiTop + rsiHeight - (clampedRsi / 100) * rsiHeight;
        if (!rsiStarted) {
          ctx.moveTo(x, y);
          rsiStarted = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      if (rsiStarted) {
        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    if (viewport.endIndex === candles.length && liveLinePrice > 0) {
      const currentPriceY =
        padTop + chartHeight - ((liveLinePrice - minPrice) / priceRange) * chartHeight;
      if (currentPriceY >= padTop && currentPriceY <= padTop + chartHeight) {
        const isUp = (currentStock?.change ?? 0) >= 0;
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isUp ? 'rgba(0, 200, 5, 0.8)' : 'rgba(255, 59, 48, 0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, currentPriceY);
        ctx.lineTo(width - padRight, currentPriceY);
        ctx.stroke();
        ctx.restore();

        const badgeWidth = 58;
        const badgeHeight = 16;
        ctx.fillStyle = isUp ? '#00c805' : '#ff3b30';
        ctx.fillRect(
          width - padRight + 2,
          currentPriceY - badgeHeight / 2,
          badgeWidth,
          badgeHeight
        );
        ctx.fillStyle = isUp ? '#000000' : '#ffffff';
        ctx.font = 'bold 9px "IBM Plex Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(liveLinePrice.toFixed(2), width - padRight + 5, currentPriceY + 3.5);
      }
    }
  }, [
    visibleCandles,
    candles.length,
    fullSma20,
    fullRsi14,
    viewport.startIndex,
    viewport.endIndex,
    chartType,
    timeframe,
    showSMA20,
    showVolume,
    showRSI,
    liveLinePrice,
    currentStock?.change,
    resizeTick,
  ]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || visibleCandles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const padLeft = 8;
    const padRight = 64;
    const chartWidth = Math.max(80, rect.width - padLeft - padRight);

    if (isPanning && zoomLevel > 1.01) {
      const deltaX = e.clientX - dragStartRef.current.x;
      const barShift = computePanStepBars(deltaX, chartWidth, visibleCandles.length);
      const maxPan = Math.max(0, candles.length - visibleCandles.length);
      setPanOffsetFromRight(
        Math.max(0, Math.min(maxPan, dragStartRef.current.startPan + barShift))
      );
      return;
    }

    const x = e.clientX - rect.left;
    const spacing = chartWidth / visibleCandles.length;
    const index = Math.floor((x - padLeft) / spacing);
    if (index >= 0 && index < visibleCandles.length) {
      setHoveredCandle(visibleCandles[index]);
    } else {
      setHoveredCandle(null);
    }
  };

  const handleCanvasMouseLeave = () => {
    setIsPanning(false);
    setHoveredCandle(null);
  };

  const activeCandle =
    hoveredCandle || (visibleCandles.length > 0 ? visibleCandles[visibleCandles.length - 1] : null);

  const hasHeaderQuote = Boolean(currentStock?.hasRealQuote && currentStock.price > 0);
  const displayPrice = hasHeaderQuote
    ? currentStock.price
    : candles.length > 0
    ? candles[candles.length - 1].close
    : null;

  const isWatchlisted = watchlist.includes(currentStock.symbol);
  const effectiveStatus: MarketDataStatus = candlesLoading
    ? 'LIVE'
    : candles.length > 0
    ? candlesStatus
    : currentStock.dataStatus || 'UNAVAILABLE';

  const statusBadgeStyle =
    candlesLoading
      ? 'text-[#ffb000] bg-[#ff9900]/10 border-[#ff9900]/40'
      : effectiveStatus === 'LIVE'
      ? 'text-[#22c55e] bg-[#00c805]/10 border-[#00c805]/40'
      : effectiveStatus === 'LAST_CLOSE'
      ? 'text-[#38bdf8] bg-[#38bdf8]/10 border-[#38bdf8]/40'
      : 'text-[#ef4444] bg-[#ff3b30]/10 border-[#ff3b30]/40';

  const formattedFetchTime = candlesFetchedAt
    ? new Date(candlesFetchedAt).toLocaleTimeString('en-US', {
        timeZone: 'America/New_York',
        hour12: false,
      }) + ' ET'
    : null;

  return (
    <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-4'} gap-2.5 h-full`}>
      {/* Left Column: Comprehensive Global Equities Selector (shown in full Chart Station tab) */}
      {!compact && (
        <div
          data-testid="market-securities-watch"
          className="lg:col-span-1 bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2.5 flex flex-col lg:max-h-[700px] overflow-hidden"
        >
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-[#262c36]">
            <h3 className="text-xs font-bold text-[#ff9900] uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#ff9900]" />
              Market Securities Watch
            </h3>
            <span
              data-testid="watch-symbol-count"
              className="text-[10px] font-mono text-gray-300 bg-[#14181f] border border-[#262c36] px-1.5 py-0.5 rounded-[2px] shrink-0 tabular-nums"
            >
              {filteredUniverse.length} / {universeSymbols.length} SYMBOLS
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (filteredUniverse.length > 0) {
                onSelectStock(filteredUniverse[0].symbol);
              } else {
                const direct = normalizeTickerInput(searchFilter);
                if (direct) onSelectStock(direct);
              }
            }}
            className="relative mb-2"
          >
            <Search className="w-3 h-3 text-gray-500 absolute left-2.5 top-2" />
            <input
              type="text"
              aria-label="Search market securities"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search ticker, company, or sector..."
              className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] pl-7 pr-7 py-1 text-xs text-gray-100 placeholder:text-gray-500 outline-none focus:border-[#ff9900]"
            />
            {searchFilter && (
              <button
                type="button"
                aria-label="Clear market search"
                onClick={() => setSearchFilter('')}
                className="absolute right-2 top-1.5 text-gray-500 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-1 pb-1 mb-1.5 text-[10px]">
            {VALID_UNIVERSE_FILTERS.map((ex) => (
              <button
                key={ex}
                type="button"
                data-testid={`universe-filter-${ex.replace(/[^A-Z0-9]/gi, '_')}`}
                onClick={() => setActiveExchange(ex)}
                className={`px-2 py-0.5 rounded-[2px] shrink-0 transition-colors cursor-pointer flex items-center gap-1 tabular-nums ${
                  activeExchange === ex
                    ? 'bg-[#ff9900] text-black font-bold border border-[#ff9900]'
                    : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
                }`}
              >
                <span>{ex}</span>
                <span className={activeExchange === ex ? 'text-black/75 font-mono text-[9px]' : 'text-gray-500 font-mono text-[9px]'}>
                  {universeCounts[ex]}
                </span>
              </button>
            ))}
          </div>

          <div className="mb-2 flex items-center gap-1.5">
            <select
              aria-label="Filter market securities by sector"
              data-testid="watch-sector-filter"
              value={activeSector}
              onChange={(e) => setActiveSector(e.target.value as 'ALL' | CanonicalSector)}
              className="w-full bg-[#000000] border border-[#262c36] focus:border-[#ff9900] rounded-[2px] px-2 py-1 text-[10px] font-mono text-gray-200 outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#0f1216] text-gray-200">
                ALL SECTORS ({universeCounts[activeExchange]})
              </option>
              {CANONICAL_SECTORS.map((sec) => (
                <option key={sec} value={sec} className="bg-[#0f1216] text-gray-200">
                  {sec} ({universeSectorCounts[sec] ?? 0})
                </option>
              ))}
            </select>
            {activeSector !== 'ALL' && (
              <button
                type="button"
                aria-label="Reset sector filter"
                onClick={() => setActiveSector('ALL')}
                className="px-1.5 py-1 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[10px] font-mono text-gray-400 hover:text-white hover:border-[#ff9900] cursor-pointer shrink-0"
              >
                CLR
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1 pr-1">
            {paginatedUniverse.items.length === 0 ? (
              <div className="p-4 text-center text-xs text-gray-400 bg-[#08090a] border border-[#262c36] rounded-[2px] space-y-2">
                <p>No universe matches for "{searchFilter}".</p>
                {normalizeTickerInput(searchFilter) && (
                  <button
                    type="button"
                    onClick={() => onSelectStock(normalizeTickerInput(searchFilter))}
                    className="px-2.5 py-1 rounded-[2px] bg-[#ff9900] text-black font-mono font-bold text-[11px] hover:bg-[#ffb000] cursor-pointer"
                  >
                    LOAD {normalizeTickerInput(searchFilter)} CHART &lt;GO&gt;
                  </button>
                )}
              </div>
            ) : (
              paginatedUniverse.items.map((item) => {
                const quoteEntry =
                  quotesBySymbol[item.symbol.toUpperCase()] ??
                  stocks.find((s) => s.symbol.toUpperCase() === item.symbol.toUpperCase());
                const isSelected = item.symbol.toUpperCase() === selectedSymbol.toUpperCase();
                const hasReal = Boolean(quoteEntry?.hasRealQuote && quoteEntry.price > 0);
                const price = quoteEntry?.price ?? 0;
                const change = quoteEntry?.change ?? 0;
                const changePct = quoteEntry?.changePct ?? 0;
                const isUp = change >= 0;
                const flash = flashingSymbols[item.symbol];
                const signalLabel = quoteEntry?.algoSignal ?? 'HOLD';

                return (
                  <button
                    key={item.symbol}
                    type="button"
                    data-testid={`watch-row-${item.symbol}`}
                    onClick={() => onSelectStock(item.symbol)}
                    className={`w-full text-left p-2 rounded-[2px] border transition-colors flex items-center justify-between gap-2 cursor-pointer tabular-nums ${
                      isSelected
                        ? 'bg-[#14181f] border-[#ff9900] text-white'
                        : 'bg-[#08090a] border-[#262c36] hover:border-[#4ea8de] text-gray-300'
                    } ${flash === 'up' ? 'flash-up' : flash === 'down' ? 'flash-down' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="font-bold text-xs text-white font-mono">{item.symbol}</span>
                        <span className="text-[9px] px-1 py-0.2 rounded-[2px] bg-[#14181f] text-[#38bdf8] border border-[#262c36] font-mono">
                          {item.exchange}
                        </span>
                        {item.isSp500 && (
                          <span className="text-[8px] px-1 rounded-[2px] bg-[#ff9900]/10 text-[#ffb000] border border-[#ff9900]/30 font-mono font-bold">
                            S&amp;P
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-400 truncate">{item.name}</div>
                      {(() => {
                        const secStyle = getWatchSectorBadgeStyle(item.sector);
                        return (
                          <div className="mt-0.5 flex items-center gap-1">
                            <span
                              title={item.subSector ? `${item.sector} (${item.subSector})` : item.sector}
                              className={`text-[8px] font-mono font-semibold px-1 py-0.2 rounded-[2px] border leading-tight tracking-wide ${secStyle.className}`}
                            >
                              {secStyle.short}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="text-right shrink-0 font-mono">
                      <div className="text-xs font-bold text-gray-100">
                        {!hasReal
                          ? 'N/A'
                          : price > 1000
                          ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                          : price.toFixed(2)}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          !hasReal ? 'text-gray-500' : isUp ? 'text-[#22c55e]' : 'text-[#ef4444]'
                        }`}
                      >
                        {hasReal ? `${isUp ? '+' : ''}${changePct.toFixed(2)}%` : 'N/A'}
                      </div>
                      {hasReal && (
                        <span
                          className={`text-[8px] font-bold px-1 rounded-[1px] ${
                            signalLabel.includes('BUY')
                              ? 'bg-[#00c805]/15 text-[#22c55e]'
                              : signalLabel.includes('SHORT')
                              ? 'bg-[#ff3b30]/15 text-[#ef4444]'
                              : 'bg-[#14181f] text-gray-300'
                          }`}
                        >
                          {signalLabel}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Pagination Footer */}
          <div
            data-testid="watch-pagination"
            className="mt-2 pt-1.5 border-t border-[#262c36] flex items-center justify-between text-[10px] font-mono text-gray-400 tabular-nums"
          >
            <button
              type="button"
              onClick={() => setWatchPage((p) => Math.max(1, p - 1))}
              disabled={paginatedUniverse.page <= 1}
              aria-label="Previous market page"
              className="flex items-center gap-0.5 px-2 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-gray-200 hover:border-[#ff9900] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3 h-3" />
              <span>PREV</span>
            </button>

            <span className="text-gray-300">
              PAGE <strong className="text-[#ffb000]">{paginatedUniverse.page}</strong>/{paginatedUniverse.totalPages}
            </span>

            <button
              type="button"
              onClick={() => setWatchPage((p) => Math.min(paginatedUniverse.totalPages, p + 1))}
              disabled={paginatedUniverse.page >= paginatedUniverse.totalPages}
              aria-label="Next market page"
              className="flex items-center gap-0.5 px-2 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-gray-200 hover:border-[#ff9900] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>NEXT</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main & Right Columns: Interactive Chart & Valuation Scorecard */}
      <div
        className={`${
          compact ? 'col-span-1' : 'lg:col-span-3'
        } flex flex-col gap-2 h-full min-w-0`}
      >
        {/* Top Chart Header & Controls */}
        <div
          className={`bg-[#0f1216] border border-[#262c36] rounded-[2px] ${
            compact ? 'p-2 gap-1.5' : 'p-2.5 gap-2'
          } flex flex-col xl:flex-row xl:items-center justify-between`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-[#ff9900] tracking-tight">
                  {currentStock.symbol} &lt;EQUITY&gt;
                </h2>
                <span className="text-xs px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-gray-200">
                  {currentStock.name}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#4ea8de]">
                  {currentStock.exchange}
                </span>
                {user && (
                  <button
                    type="button"
                    onClick={() => void toggleWatchlistSymbol(currentStock.symbol)}
                    aria-label={
                      isWatchlisted ? `Remove ${currentStock.symbol} from watchlist` : `Save ${currentStock.symbol} to watchlist`
                    }
                    className={`p-1 rounded-[2px] border cursor-pointer transition-colors ${
                      isWatchlisted
                        ? 'bg-[#ff9900]/20 border-[#ff9900] text-[#ffb000]'
                        : 'bg-[#14181f] border-[#262c36] text-gray-400 hover:text-[#ffb000]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-[#ffb000]' : ''}`} />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs font-mono tabular-nums">
                <span className="text-xl font-bold text-white whitespace-nowrap">
                  {displayPrice !== null ? `$${displayPrice.toFixed(2)}` : 'N/A'}
                </span>
                {hasHeaderQuote ? (
                  <span
                    className={`font-bold flex items-center whitespace-nowrap ${
                      currentStock.change >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'
                    }`}
                  >
                    {currentStock.change >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5 mr-1 shrink-0" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5 mr-1 shrink-0" />
                    )}
                    {currentStock.change >= 0 ? '+' : ''}
                    {currentStock.change.toFixed(2)} ({currentStock.changePct >= 0 ? '+' : ''}
                    {currentStock.changePct.toFixed(2)}%)
                  </span>
                ) : (
                  <span className="text-gray-500 font-bold">DELTA: N/A</span>
                )}
                <span className="text-gray-400 whitespace-nowrap">
                  Vol: {hasHeaderQuote ? currentStock.volume : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Timeframe, Chart Mode, Indicators, and Interactive Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-[#08090a] p-0.5 rounded-[2px] border border-[#262c36] text-[11px] font-mono tabular-nums">
              {(['1D', '5D', '1M', '6M', '1Y', '5Y'] as Timeframe[]).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                    timeframe === tf
                      ? 'bg-[#ff9900] text-black font-bold'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <div className="flex items-center bg-[#08090a] p-0.5 rounded-[2px] border border-[#262c36] text-[11px] font-mono">
              <button
                onClick={() => setChartType('candlestick')}
                className={`px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                  chartType === 'candlestick'
                    ? 'bg-[#ff9900]/20 text-[#ffb000] border border-[#ff9900]/60 font-bold'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                CANDLES
              </button>
              <button
                onClick={() => setChartType('line')}
                className={`px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                  chartType === 'line'
                    ? 'bg-[#ff9900]/20 text-[#ffb000] border border-[#ff9900]/60 font-bold'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                LINE
              </button>
            </div>

            <div className="flex items-center gap-1.5 bg-[#08090a] px-2 py-1 rounded-[2px] border border-[#262c36] text-[11px] font-mono text-gray-300">
              <span className="text-gray-500">IND:</span>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSMA20}
                  onChange={(e) => setShowSMA20(e.target.checked)}
                  className="accent-[#38bdf8]"
                />
                <span className="text-[#38bdf8]">SMA20</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showVolume}
                  onChange={(e) => setShowVolume(e.target.checked)}
                  className="accent-[#22c55e]"
                />
                <span className="text-[#22c55e]">VOL</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRSI}
                  onChange={(e) => setShowRSI(e.target.checked)}
                  className="accent-[#a855f7]"
                />
                <span className="text-[#a855f7]">RSI</span>
              </label>
            </div>

            <div className="flex items-center bg-[#08090a] p-0.5 rounded-[2px] border border-[#262c36] text-[10px] font-mono tabular-nums">
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Chart zoom in"
                title="Zoom In (+)"
                className="px-1.5 py-0.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] cursor-pointer flex items-center"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Chart zoom out"
                title="Zoom Out (-)"
                className="px-1.5 py-0.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] cursor-pointer flex items-center"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                aria-label="Chart reset zoom"
                title="Reset Chart Zoom (1:1)"
                className="px-1.5 py-0.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] cursor-pointer flex items-center gap-0.5 font-bold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>1:1</span>
              </button>
              <span
                data-testid="chart-zoom-level"
                className="px-1.5 text-[#ffb000] font-bold border-l border-[#262c36]"
              >
                {zoomLevel.toFixed(1)}x
              </span>
            </div>

            {onRefreshAll && (
              <button
                type="button"
                onClick={onRefreshAll}
                disabled={isRefreshing}
                className="flex items-center gap-1.5 bg-[#14181f] hover:bg-[#1c232d] text-gray-200 hover:text-[#ffb000] border border-[#262c36] hover:border-[#ff9900] px-2.5 py-1 rounded-[2px] text-[11px] font-bold transition-colors cursor-pointer"
                title="Refresh stock quote and historical candles"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#ff9900]' : ''}`} />
                <span>REFRESH</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Canvas Chart Area with OHLC Crosshair Bar & Time Series Context */}
        <div
          className={`bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2 flex flex-col ${
            compact ? 'h-[325px] min-h-[300px]' : 'flex-1 h-[470px] min-h-[430px]'
          } relative`}
        >
          {/* Live OHLCV Crosshair Inspector Bar */}
          <div className="flex flex-wrap items-center justify-between pb-1.5 mb-1.5 border-b border-[#262c36] text-xs font-mono text-gray-400 tabular-nums gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-gray-500 flex items-center gap-1">
                <Crosshair className="w-3.5 h-3.5 text-[#ff9900]" />
                BAR: <strong className="text-gray-100">{activeCandle?.time || 'N/A'}</strong>
              </span>
              <span>
                O: <strong className="text-gray-100">{activeCandle ? `$${activeCandle.open.toFixed(2)}` : 'N/A'}</strong>
              </span>
              <span>
                H: <strong className="text-[#22c55e]">{activeCandle ? `$${activeCandle.high.toFixed(2)}` : 'N/A'}</strong>
              </span>
              <span>
                L: <strong className="text-[#ef4444]">{activeCandle ? `$${activeCandle.low.toFixed(2)}` : 'N/A'}</strong>
              </span>
              <span>
                C: <strong className="text-gray-100">{activeCandle ? `$${activeCandle.close.toFixed(2)}` : 'N/A'}</strong>
              </span>
              <span>
                VOL: <strong className="text-gray-300">{activeCandle ? activeCandle.volume.toLocaleString() : 'N/A'}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              {zoomLevel > 1.01 && (
                <span className="text-[10px] text-[#ffb000] bg-[#ff9900]/10 border border-[#ff9900]/40 px-1.5 py-0.5 rounded-[2px]">
                  DRAG TO PAN ({visibleCandles.length}/{candles.length} BARS)
                </span>
              )}
              <span
                data-testid="chart-data-status"
                className={`flex items-center gap-1 text-[10px] font-bold border px-1.5 py-0.5 rounded-[2px] ${statusBadgeStyle}`}
              >
                <span className="w-1.5 h-1.5 rounded-[1px] bg-current" />
                <span>
                  {candlesLoading
                    ? 'LOADING'
                    : effectiveStatus === 'LAST_CLOSE'
                    ? 'LAST CLOSE'
                    : effectiveStatus}
                </span>
                {formattedFetchTime && !candlesLoading && (
                  <span className="text-gray-300 font-normal ml-0.5">({formattedFetchTime})</span>
                )}
              </span>
            </div>
          </div>

          {/* Computed Time Series Trend Context Strip */}
          {timeSeriesFeatures && (
            <div
              data-testid="chart-timeseries-context"
              className="flex flex-wrap items-center gap-2 pb-1.5 mb-1.5 border-b border-[#1c212b] text-[10px] font-mono tabular-nums"
            >
              <span
                className={`px-1.5 py-0.5 rounded-[2px] font-bold border ${
                  timeSeriesFeatures.maDirection === 'UPTREND'
                    ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/40'
                    : timeSeriesFeatures.maDirection === 'DOWNTREND'
                    ? 'bg-[#ff3b30]/15 text-[#ef4444] border-[#ff3b30]/40'
                    : 'bg-[#14181f] text-gray-300 border-[#262c36]'
                }`}
              >
                MA: {timeSeriesFeatures.maDirection}
              </span>
              <span className="text-gray-400">
                RET:{' '}
                <strong
                  className={
                    timeSeriesFeatures.recentReturnPct >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'
                  }
                >
                  {timeSeriesFeatures.recentReturnPct >= 0 ? '+' : ''}
                  {timeSeriesFeatures.recentReturnPct.toFixed(2)}%
                </strong>
              </span>
              <span className="text-gray-400">
                SMA20Δ:{' '}
                <strong
                  className={
                    timeSeriesFeatures.priceVsSma20Pct >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'
                  }
                >
                  {timeSeriesFeatures.priceVsSma20Pct >= 0 ? '+' : ''}
                  {timeSeriesFeatures.priceVsSma20Pct.toFixed(2)}%
                </strong>
              </span>
              <span className="text-gray-400">
                RVOL:{' '}
                <strong className="text-[#ffb000]">
                  {timeSeriesFeatures.realizedVolatilityPct.toFixed(2)}% ({timeSeriesFeatures.volatilityRegime})
                </strong>
              </span>
              <span className="text-gray-400">
                RNG POS: <strong className="text-[#38bdf8]">{timeSeriesFeatures.rangePositionPct.toFixed(0)}%</strong>
              </span>
            </div>
          )}

          {/* Canvas or Honest Loading/Unavailable State */}
          <div ref={canvasWrapperRef} className="flex-1 w-full relative min-h-[210px]">
            {candlesLoading && candles.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center bg-[#08090a] text-xs font-mono text-[#ffb000]">
                Fetching real {timeframe} OHLCV candles for {selectedSymbol}...
              </div>
            ) : candlesError && candles.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#08090a] text-xs font-mono text-gray-300 p-4 text-center gap-2">
                <AlertCircle className="w-5 h-5 text-[#ff3b30]" />
                <span className="font-bold text-[#ff3b30]">HISTORICAL SERIES UNAVAILABLE</span>
                <span className="text-[11px] text-gray-400 max-w-md">{candlesError}</span>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                data-testid="stock-chart-canvas"
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onMouseMove={handleCanvasMouseMove}
                onMouseLeave={handleCanvasMouseLeave}
                className={`absolute inset-0 w-full h-full block ${
                  zoomLevel > 1.01
                    ? isPanning
                      ? 'cursor-grabbing'
                      : 'cursor-grab'
                    : 'cursor-crosshair'
                }`}
              />
            )}
          </div>
        </div>

        {/* Bottom Metrics: Valuation Grid + Algorithmic Signal Card */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <div className="md:col-span-3 bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36]">
              <span className="text-[10px] text-gray-500 font-semibold block">MARKET CAPITALIZATION</span>
              <span className="font-mono font-bold text-gray-100 text-sm mt-0.5 block">
                {currentStock.marketCap || 'N/A'}
              </span>
            </div>
            <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36]">
              <span className="text-[10px] text-gray-500 font-semibold block">P/E RATIO (TTM)</span>
              <span className="font-mono font-bold text-gray-100 text-sm mt-0.5 block">
                {currentStock.peRatio > 0 ? currentStock.peRatio.toFixed(1) : 'N/A'}
              </span>
            </div>
            <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36]">
              <span className="text-[10px] text-gray-500 font-semibold block">BETA (5Y MONTHLY)</span>
              <span className="font-mono font-bold text-gray-100 text-sm mt-0.5 block">
                {currentStock.beta > 0 ? currentStock.beta.toFixed(2) : 'N/A'}
              </span>
            </div>
            <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36]">
              <span className="text-[10px] text-gray-500 font-semibold block">52-WEEK HIGH / LOW</span>
              <span className="font-mono font-bold text-gray-100 text-sm mt-0.5 block">
                {currentStock.week52High > 0 && currentStock.week52Low > 0
                  ? `$${currentStock.week52High.toFixed(2)} / $${currentStock.week52Low.toFixed(2)}`
                  : timeSeriesFeatures
                  ? `$${timeSeriesFeatures.periodHigh.toFixed(2)} / $${timeSeriesFeatures.periodLow.toFixed(2)}`
                  : 'N/A'}
              </span>
            </div>
          </div>

          <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2.5 flex flex-col justify-between tabular-nums">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  ALGO TRADING ADVICE
                </span>
                <span className="text-[9px] font-mono px-1 rounded-[2px] bg-[#ff9900]/15 text-[#ffb000] font-bold">
                  {derivedAdvice.confidence}% CONF
                </span>
              </div>

              <div className="flex items-center gap-2 my-1">
                <span
                  className={`px-2 py-0.5 rounded-[2px] font-mono text-xs font-bold ${
                    derivedAdvice.action.includes('BUY')
                      ? 'bg-[#00c805] text-black'
                      : derivedAdvice.action.includes('SHORT')
                      ? 'bg-[#ff3b30] text-white'
                      : 'bg-[#14181f] text-gray-200 border border-[#262c36]'
                  }`}
                >
                  {derivedAdvice.action}
                </span>
                {timeSeriesFeatures && (
                  <span className="text-xs font-mono text-gray-200 font-bold">
                    {timeSeriesFeatures.maDirection}
                  </span>
                )}
              </div>
            </div>

            <p className="text-[10px] text-gray-400 mt-1.5">
              {timeSeriesFeatures
                ? `${timeSeriesFeatures.symbol} realized vol ${timeSeriesFeatures.realizedVolatilityPct.toFixed(
                    1
                  )}% (${timeSeriesFeatures.volatilityRegime}), ${
                    timeSeriesFeatures.priceVsSma20Pct >= 0 ? '+' : ''
                  }${timeSeriesFeatures.priceVsSma20Pct.toFixed(2)}% vs SMA20.`
                : 'Signal derived from real historical trend alignment and news catalyst scoring.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
