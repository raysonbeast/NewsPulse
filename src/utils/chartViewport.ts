/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Candle } from '../data/marketData';

export interface ChartViewportWindow {
  startIndex: number;
  endIndex: number;
  visibleCount: number;
  zoomLevel: number;
}

export const MIN_CHART_ZOOM = 1.0;
export const MAX_CHART_ZOOM = 6.0;
export const MIN_VISIBLE_BARS = 10;

export function clampChartZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_CHART_ZOOM;
  return Number(Math.min(MAX_CHART_ZOOM, Math.max(MIN_CHART_ZOOM, zoom)).toFixed(2));
}

export function calculateVisibleWindow(
  totalCount: number,
  zoomLevel: number,
  panOffsetFromRight: number
): ChartViewportWindow {
  if (totalCount <= 0) {
    return { startIndex: 0, endIndex: 0, visibleCount: 0, zoomLevel: 1 };
  }

  const clampedZoom = clampChartZoom(zoomLevel);
  const minBars = Math.min(totalCount, MIN_VISIBLE_BARS);
  const visibleCount =
    clampedZoom <= 1.01
      ? totalCount
      : Math.max(minBars, Math.min(totalCount, Math.round(totalCount / clampedZoom)));

  const maxPan = Math.max(0, totalCount - visibleCount);
  const clampedPanFromRight = Math.max(0, Math.min(maxPan, Math.round(panOffsetFromRight)));

  const endIndex = totalCount - clampedPanFromRight;
  const startIndex = Math.max(0, endIndex - visibleCount);

  return {
    startIndex,
    endIndex,
    visibleCount: endIndex - startIndex,
    zoomLevel: clampedZoom,
  };
}

export function computePanStepBars(
  deltaX: number,
  chartWidth: number,
  visibleCount: number
): number {
  if (chartWidth <= 0 || visibleCount <= 0) return 0;
  const pixelsPerBar = chartWidth / visibleCount;
  return Math.round(deltaX / Math.max(4, pixelsPerBar));
}

export function computePriceBounds(
  visibleCandles: Candle[],
  extraValues: number[] = []
): { minPrice: number; maxPrice: number; priceRange: number } {
  if (visibleCandles.length === 0) {
    return { minPrice: 0, maxPrice: 100, priceRange: 100 };
  }

  let minPrice = Infinity;
  let maxPrice = -Infinity;

  for (const c of visibleCandles) {
    if (c.low < minPrice) minPrice = c.low;
    if (c.high > maxPrice) maxPrice = c.high;
  }

  for (const v of extraValues) {
    if (Number.isFinite(v)) {
      if (v < minPrice) minPrice = v;
      if (v > maxPrice) maxPrice = v;
    }
  }

  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) {
    return { minPrice: 0, maxPrice: 100, priceRange: 100 };
  }

  const rawSpan = maxPrice - minPrice;
  const pad = rawSpan > 0 ? rawSpan * 0.08 : Math.max(1, maxPrice * 0.02);
  const paddedMin = Math.max(0, minPrice - pad);
  const paddedMax = maxPrice + pad;

  return {
    minPrice: paddedMin,
    maxPrice: paddedMax,
    priceRange: Math.max(0.01, paddedMax - paddedMin),
  };
}
