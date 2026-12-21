/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry, GeoJsonProperties } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import {
  Globe2,
  AlertTriangle,
  Filter,
  Activity,
  Flame,
  Radio,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Move,
  Navigation,
  Anchor,
  Building2,
  Layers,
  Zap,
} from 'lucide-react';
import { GeopoliticalCountry, GEOPOLITICAL_MAP_DATA } from '../data/marketData';
import { TradeAction } from '../utils/volatilityEngine';
import {
  GLOBAL_FINANCIAL_HUBS,
  FinancialHub,
  HUB_SOVEREIGN_FALLBACK,
  ISO_NUMERIC_TO_SOVEREIGN_ID,
  SECONDARY_COUNTRY_LABELS,
  shouldShowHubLabel,
  shouldShowSecondaryCountryLabels,
} from '../utils/worldMapGeo';

interface WorldGeopoliticalMapProps {
  onSelectCountryForNewsFilter: (countryCode: string) => void;
  onSelectStock: (symbol: string) => void;
}

interface StrategicChokepoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  risk: 'CRITICAL' | 'ELEVATED';
  detail: string;
}

type MapLayerFilter = 'all' | 'sovereigns' | 'hubs' | 'chokepoints';

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 520;
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 5.0;

const STRATEGIC_CHOKEPOINTS: StrategicChokepoint[] = [
  {
    id: 'cp-taiwan',
    name: 'Taiwan Strait',
    lat: 24.2,
    lon: 119.8,
    risk: 'CRITICAL',
    detail: 'Primary 2nm/3nm wafer fab export corridor; 92% of global advanced AI hardware transit.',
  },
  {
    id: 'cp-hormuz',
    name: 'Strait of Hormuz',
    lat: 26.5,
    lon: 56.2,
    risk: 'CRITICAL',
    detail: '21 million barrels/day crude petroleum flow; 20% of global oil consumption gateway.',
  },
  {
    id: 'cp-redsea',
    name: 'Bab-el-Mandeb / Red Sea',
    lat: 12.6,
    lon: 43.3,
    risk: 'CRITICAL',
    detail: 'Crucial Suez link; maritime disruptions escalate global freight spot container rates.',
  },
  {
    id: 'cp-malacca',
    name: 'Malacca Strait',
    lat: 2.5,
    lon: 101.5,
    risk: 'ELEVATED',
    detail: 'Primary maritime energy and trade artery connecting Indian Ocean to East Asian hubs.',
  },
  {
    id: 'cp-suez',
    name: 'Suez Canal',
    lat: 30.6,
    lon: 32.3,
    risk: 'ELEVATED',
    detail: 'Mediterranean-Red Sea passage accounting for 12% of total global cargo tonnage.',
  },
  {
    id: 'cp-panama',
    name: 'Panama Canal',
    lat: 9.1,
    lon: -79.7,
    risk: 'ELEVATED',
    detail: 'Atlantic-Pacific transit bottleneck impacted by freshwater draft depth restrictions.',
  },
];

interface CountryProperties {
  name?: string;
}

export const WorldGeopoliticalMap: React.FC<WorldGeopoliticalMapProps> = ({
  onSelectCountryForNewsFilter,
  onSelectStock,
}) => {
  const [selectedEntity, setSelectedEntity] = useState<
    { kind: 'country'; id: string } | { kind: 'hub'; id: string }
  >({ kind: 'country', id: 'taiwan' });

  const [viewMode, setViewMode] = useState<'svg-map' | 'risk-matrix'>('svg-map');
  const [layerFilter, setLayerFilter] = useState<MapLayerFilter>('all');
  const [simulatedShock, setSimulatedShock] = useState<string | null>(null);

  // Zoom and Pan state in SVG pixel coordinates around center (MAP_WIDTH/2, MAP_HEIGHT/2)
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; startX: number; startY: number }>({
    clientX: 0,
    clientY: 0,
    startX: 0,
    startY: 0,
  });

  // Hover states
  const [hoveredCountry, setHoveredCountry] = useState<GeopoliticalCountry | null>(null);
  const [hoveredHub, setHoveredHub] = useState<FinancialHub | null>(null);
  const [hoveredChokepoint, setHoveredChokepoint] = useState<StrategicChokepoint | null>(null);
  const [hoveredAtlasName, setHoveredAtlasName] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);

  // Build Natural Earth projection and TopoJSON geometries once
  const {
    projection,
    countriesFeatures,
    countryBordersPath,
    spherePath,
    graticulePath,
    pathGenerator,
  } = useMemo(() => {
    const topology = worldAtlas as unknown as Topology<{
      countries: GeometryCollection<CountryProperties>;
      land: GeometryCollection<GeoJsonProperties>;
    }>;

    const countriesGeo = feature(
      topology,
      topology.objects.countries
    ) as FeatureCollection<Geometry, CountryProperties>;

    const bordersGeo = mesh(
      topology,
      topology.objects.countries,
      (a, b) => a !== b
    );

    const proj = geoNaturalEarth1().fitExtent(
      [
        [14, 14],
        [MAP_WIDTH - 14, MAP_HEIGHT - 14],
      ],
      { type: 'Sphere' }
    );

    const pathGen = geoPath(proj);
    const graticule = geoGraticule10();

    return {
      projection: proj,
      countriesFeatures: countriesGeo.features,
      countryBordersPath: pathGen(bordersGeo) ?? '',
      spherePath: pathGen({ type: 'Sphere' }) ?? '',
      graticulePath: pathGen(graticule) ?? '',
      pathGenerator: pathGen,
    };
  }, []);

  // Project lat/lon into [x, y] in 1000x520 SVG space
  const projectLonLat = useCallback(
    (lon: number, lat: number): [number, number] | null => {
      const coords = projection([lon, lat]);
      if (!coords || Number.isNaN(coords[0]) || Number.isNaN(coords[1])) return null;
      return [coords[0], coords[1]];
    },
    [projection]
  );

  // Clamp pan offset based on current zoom level so map never drifts off-screen
  const clampPan = useCallback((x: number, y: number, zoom: number) => {
    if (zoom <= 1.01) return { x: 0, y: 0 };
    const maxX = ((zoom - 1) * MAP_WIDTH) / (2 * zoom) + 80;
    const maxY = ((zoom - 1) * MAP_HEIGHT) / (2 * zoom) + 60;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }, []);

  // Center the SVG map smoothly on any geographic lon/lat at target zoom
  const centerOnLonLat = useCallback(
    (lon: number, lat: number, targetZoom: number) => {
      const pt = projectLonLat(lon, lat);
      const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(targetZoom.toFixed(2))));
      setZoomLevel(clampedZoom);
      if (!pt || clampedZoom <= 1.01) {
        setPanOffset({ x: 0, y: 0 });
        return;
      }
      const nextPan = {
        x: MAP_WIDTH / 2 - pt[0],
        y: MAP_HEIGHT / 2 - pt[1],
      };
      setPanOffset(clampPan(nextPan.x, nextPan.y, clampedZoom));
    },
    [clampPan, projectLonLat]
  );

  // Attach non-passive wheel listener to containerRef so wheel zoom prevents page scroll cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el || viewMode !== 'svg-map') return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 0.85;
      setZoomLevel((prev) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev * factor).toFixed(2))));
        setPanOffset((currPan) => clampPan(currPan.x, currPan.y, next));
        return next;
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampPan, viewMode]);

  // Quick region zoom presets
  const handleRegionFocus = (
    region: 'global' | 'asia' | 'middle_east' | 'europe' | 'north_america' | 'latam'
  ) => {
    switch (region) {
      case 'global':
        setZoomLevel(1.0);
        setPanOffset({ x: 0, y: 0 });
        break;
      case 'asia':
        centerOnLonLat(116, 26, 2.35);
        break;
      case 'middle_east':
        centerOnLonLat(46, 27, 2.55);
        break;
      case 'europe':
        centerOnLonLat(11, 50, 2.75);
        break;
      case 'north_america':
        centerOnLonLat(-95, 39, 2.2);
        break;
      case 'latam':
        centerOnLonLat(-60, -16, 2.25);
        break;
    }
  };

  const focusOnCountry = (country: GeopoliticalCountry, shouldZoom = true) => {
    setSelectedEntity({ kind: 'country', id: country.id });
    if (shouldZoom) {
      centerOnLonLat(country.lon, country.lat, Math.max(zoomLevel, 2.25));
    }
  };

  const focusOnHub = (hub: FinancialHub) => {
    setSelectedEntity({ kind: 'hub', id: hub.id });
    centerOnLonLat(hub.lon, hub.lat, Math.max(zoomLevel, 2.65));
  };

  // Drag-to-pan handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: panOffset.x,
      startY: panOffset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    const dxSvg = ((e.clientX - dragStartRef.current.clientX) * scaleX) / zoomLevel;
    const dySvg = ((e.clientY - dragStartRef.current.clientY) * scaleY) / zoomLevel;
    setPanOffset(
      clampPan(dragStartRef.current.startX + dxSvg, dragStartRef.current.startY + dySvg, zoomLevel)
    );
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const selectedCountry = useMemo(() => {
    if (selectedEntity.kind === 'country') {
      return GEOPOLITICAL_MAP_DATA.find((c) => c.id === selectedEntity.id) || GEOPOLITICAL_MAP_DATA[0];
    }
    const hub = GLOBAL_FINANCIAL_HUBS.find((h) => h.id === selectedEntity.id);
    if (hub) {
      const direct = GEOPOLITICAL_MAP_DATA.find((c) => c.code === hub.countryCode);
      if (direct) return direct;
      const fallbackId = HUB_SOVEREIGN_FALLBACK[hub.countryCode];
      const fallback = fallbackId
        ? GEOPOLITICAL_MAP_DATA.find((c) => c.id === fallbackId)
        : undefined;
      if (fallback) return fallback;
    }
    return GEOPOLITICAL_MAP_DATA[0];
  }, [selectedEntity]);

  const selectedHub = useMemo(() => {
    if (selectedEntity.kind !== 'hub') return null;
    return GLOBAL_FINANCIAL_HUBS.find((h) => h.id === selectedEntity.id) || null;
  }, [selectedEntity]);

  const handleSimulateShock = (label: string) => {
    setSimulatedShock(
      `Regional market shock simulated for ${label}: Volatility Index surged to 96%. Short signals reinforced.`
    );
    setTimeout(() => {
      setSimulatedShock(null);
    }, 6000);
  };

  const getRiskBadge = (level: GeopoliticalCountry['riskLevel']) => {
    switch (level) {
      case 'CRITICAL':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono tabular-nums bg-rose-500/10 text-rose-300 border border-rose-500/25 flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            Critical
          </span>
        );
      case 'ELEVATED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono tabular-nums bg-amber-500/10 text-amber-300 border border-amber-500/25 flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Elevated
          </span>
        );
      case 'GUARDED':
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono tabular-nums bg-indigo-500/10 text-indigo-300 border border-indigo-400/25 whitespace-nowrap">
            Guarded
          </span>
        );
    }
  };

  const getActionBadge = (action: TradeAction) => {
    if (action.includes('STRONG BUY')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          STRONG BUY
        </span>
      );
    }
    if (action.includes('BUY')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          BUY
        </span>
      );
    }
    if (action.includes('STRONG SHORT')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30">
          STRONG SHORT
        </span>
      );
    }
    if (action.includes('SHORT')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono bg-rose-500/10 text-rose-400 border border-rose-500/20">
          SHORT
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono bg-white/[0.04] text-zinc-400 border border-white/[0.08]">
        HOLD
      </span>
    );
  };

  const showSovereigns = layerFilter === 'all' || layerFilter === 'sovereigns';
  const showHubs = layerFilter === 'all' || layerFilter === 'hubs';
  const showChokepoints = layerFilter === 'all' || layerFilter === 'chokepoints';

  // Inverse scale for crisp markers as user zooms in
  const markerScale = 1 / Math.pow(zoomLevel, 0.72);
  const showSecondaryLabels = shouldShowSecondaryCountryLabels(zoomLevel);

  // SVG viewport transform centered at (MAP_WIDTH/2, MAP_HEIGHT/2)
  const svgTransform = `translate(${MAP_WIDTH / 2}, ${MAP_HEIGHT / 2}) scale(${zoomLevel}) translate(${
    -MAP_WIDTH / 2 + panOffset.x
  }, ${-MAP_HEIGHT / 2 + panOffset.y})`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      {/* Left/Center 8 cols: Real Cartography World Map & Global Financial Hubs */}
      <div className="lg:col-span-8 bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-5 flex flex-col min-h-[580px] overflow-hidden">
        {/* Map Header */}
        <div className="flex flex-wrap items-center justify-between pb-4 mb-3 border-b border-white/[0.06] gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] text-indigo-300 border border-white/[0.08] flex items-center justify-center shrink-0">
              <Globe2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white tracking-tight">
                  Global Geopolitical Map
                </h2>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-400/20 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                  <Radio className="w-3 h-3" /> Natural Earth
                </span>
              </div>
              <p className="text-xs text-zinc-500 truncate mt-0.5">
                10 global financial centers, sovereign risk nodes, and maritime chokepoints
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {viewMode === 'svg-map' && (
              <div className="flex flex-wrap items-center bg-black p-1 rounded-full border border-white/[0.08] text-[11px] max-w-full">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'sovereigns', label: 'Sovereigns' },
                    { id: 'hubs', label: 'Hubs' },
                    { id: 'chokepoints', label: 'Chokepoints' },
                  ] as const
                ).map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    data-testid={`map-layer-${layer.id}`}
                    onClick={() => setLayerFilter(layer.id)}
                    className={`px-2.5 py-1 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                      layerFilter === layer.id
                        ? 'bg-white/[0.14] text-white font-medium'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center bg-black p-1 rounded-full border border-white/[0.08] text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('svg-map')}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  viewMode === 'svg-map'
                    ? 'bg-white text-black font-medium'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode('risk-matrix')}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  viewMode === 'risk-matrix'
                    ? 'bg-white text-black font-medium'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Matrix
              </button>
            </div>
          </div>
        </div>

        {/* Region Quick Focus Bar */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-3 mb-3 text-[11px] text-zinc-400 border-b border-white/[0.06]">
          <div className="flex items-center gap-1.5 shrink-0">
            <Navigation className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-zinc-500 mr-1">Focus</span>
            <button
              type="button"
              onClick={() => handleRegionFocus('global')}
              className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                zoomLevel === 1.0
                  ? 'bg-white text-black font-medium border-white'
                  : 'bg-white/[0.03] border-white/[0.08] hover:text-white'
              }`}
            >
              Global
            </button>
            {(
              [
                { id: 'asia', label: 'East Asia' },
                { id: 'middle_east', label: 'Middle East' },
                { id: 'europe', label: 'Europe' },
                { id: 'north_america', label: 'North America' },
                { id: 'latam', label: 'LATAM' },
              ] as const
            ).map((reg) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => handleRegionFocus(reg.id)}
                className="px-2.5 py-1 rounded-full border bg-white/[0.03] border-white/[0.08] hover:text-white hover:border-white/[0.16] transition-colors cursor-pointer"
              >
                {reg.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px]">
            <span className="text-zinc-500">
              Zoom <strong className="text-white" data-testid="map-zoom-readout">{zoomLevel.toFixed(1)}x</strong>
            </span>
          </div>
        </div>

        {/* Shock simulation alert banner if active */}
        {simulatedShock && (
          <div className="mb-3 p-3 bg-rose-500/10 border border-rose-500/25 rounded-xl text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{simulatedShock}</span>
          </div>
        )}

        {/* Interactive Cartographic SVG World Map */}
        {viewMode === 'svg-map' ? (
          <div className="flex-1 flex flex-col min-h-[420px] border border-white/[0.08] rounded-xl bg-[#050507] overflow-hidden">
            <div
              ref={containerRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className={`relative flex-1 w-full min-h-[380px] overflow-hidden select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {/* Zoom Controls HUD in Top Right */}
              <div className="absolute top-3 right-3 z-30 flex flex-col items-center bg-[#0a0a0a]/90 backdrop-blur-md border border-white/[0.1] rounded-xl p-1 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel((prev) => {
                      const next = Math.min(MAX_ZOOM, Number((prev + 0.4).toFixed(2)));
                      setPanOffset((curr) => clampPan(curr.x, curr.y, next));
                      return next;
                    });
                  }}
                  aria-label="Zoom in map"
                  className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
                  title="Zoom In (+)"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel((prev) => {
                      const next = Math.max(MIN_ZOOM, Number((prev - 0.4).toFixed(2)));
                      setPanOffset((curr) => clampPan(curr.x, curr.y, next));
                      return next;
                    });
                  }}
                  aria-label="Zoom out map"
                  className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
                  title="Zoom Out (-)"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel(1.0);
                    setPanOffset({ x: 0, y: 0 });
                  }}
                  aria-label="Reset map zoom"
                  className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
                  title="Reset 1:1"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <div className="h-px w-full bg-white/[0.08] my-0.5" />
                <span className="text-[10px] font-medium font-mono tabular-nums text-zinc-300 px-1 py-0.5">
                  {zoomLevel.toFixed(1)}x
                </span>
              </div>

              {/* Hover Telemetry Card */}
              {(hoveredCountry || hoveredHub || hoveredChokepoint || hoveredAtlasName) && (
                <div className="absolute top-3 left-3 bg-[#0a0a0a]/95 backdrop-blur-md border border-white/[0.12] p-3 rounded-xl text-xs z-30 pointer-events-none max-w-[270px] shadow-2xl">
                  {hoveredHub ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-semibold text-white flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                          {hoveredHub.city} ({hoveredHub.code})
                        </span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-mono">
                          Hub
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400">
                        {hoveredHub.exchange} · {hoveredHub.benchmark}
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2">{hoveredHub.sessionNote}</p>
                    </>
                  ) : hoveredChokepoint ? (
                    <>
                      <div className="flex items-center gap-1.5 mb-1 text-indigo-300 font-semibold">
                        <Anchor className="w-3.5 h-3.5" />
                        <span>{hoveredChokepoint.name}</span>
                      </div>
                      <p className="text-[11px] text-zinc-400">{hoveredChokepoint.detail}</p>
                    </>
                  ) : hoveredCountry ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-semibold text-white">{hoveredCountry.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-300 border border-rose-500/25 font-mono tabular-nums">
                          Risk {hoveredCountry.riskScore}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2">{hoveredCountry.headline}</p>
                      <div className="mt-2 pt-1.5 border-t border-white/[0.08] flex items-center justify-between text-[10px]">
                        <span className="text-zinc-500">
                          Target <strong className="text-white font-mono">{hoveredCountry.primaryActionTarget}</strong>
                        </span>
                        <span className="text-emerald-400 font-mono">{hoveredCountry.advisedAction}</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs font-medium text-zinc-200">
                      {hoveredAtlasName}
                    </div>
                  )}
                </div>
              )}

              {/* Natural Earth Real Vector SVG */}
              <svg
                data-testid="world-cartography-svg"
                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                className="w-full h-full block"
                preserveAspectRatio="xMidYMid meet"
              >
                <defs>
                  <radialGradient id="globe-ocean" cx="50%" cy="48%" r="65%">
                    <stop offset="0%" stopColor="#0f1117" />
                    <stop offset="100%" stopColor="#050507" />
                  </radialGradient>
                </defs>

                <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#040406" />

                <g transform={svgTransform}>
                  <path
                    d={spherePath}
                    fill="url(#globe-ocean)"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth={1 / zoomLevel}
                  />

                  <path
                    d={graticulePath}
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={0.5 / zoomLevel}
                    strokeDasharray="2,3"
                  />

                  <g data-testid="world-countries-layer">
                    {countriesFeatures.map((feat, idx) => {
                      const d = pathGenerator(feat);
                      if (!d) return null;
                      const isoId = feat.id != null ? String(feat.id).padStart(3, '0') : '';
                      const sovereignId = ISO_NUMERIC_TO_SOVEREIGN_ID[isoId];
                      const sovereign = sovereignId
                        ? GEOPOLITICAL_MAP_DATA.find((c) => c.id === sovereignId)
                        : undefined;
                      const isSelectedSovereign =
                        sovereign &&
                        selectedEntity.kind === 'country' &&
                        selectedEntity.id === sovereign.id;

                      let fillColor = '#161822';
                      if (sovereign) {
                        if (isSelectedSovereign) {
                          fillColor = '#2e2f4a';
                        } else if (sovereign.riskLevel === 'CRITICAL') {
                          fillColor = '#2a1a20';
                        } else if (sovereign.riskLevel === 'ELEVATED') {
                          fillColor = '#272219';
                        } else {
                          fillColor = '#1c2333';
                        }
                      }

                      const countryName = feat.properties?.name || 'Territory';

                      return (
                        <path
                          key={`${isoId || 'geo'}-${idx}`}
                          d={d}
                          fill={fillColor}
                          stroke={isSelectedSovereign ? '#818cf8' : 'none'}
                          strokeWidth={isSelectedSovereign ? 1.2 / zoomLevel : 0}
                          className={sovereign ? 'cursor-pointer transition-colors hover:brightness-125' : 'hover:fill-[#1f2230]'}
                          onMouseEnter={() => {
                            if (sovereign) {
                              setHoveredCountry(sovereign);
                              setHoveredAtlasName(null);
                            } else {
                              setHoveredCountry(null);
                              setHoveredAtlasName(countryName);
                            }
                          }}
                          onMouseLeave={() => {
                            setHoveredCountry(null);
                            setHoveredAtlasName(null);
                          }}
                          onClick={(e) => {
                            if (sovereign) {
                              e.stopPropagation();
                              focusOnCountry(sovereign, false);
                            }
                          }}
                        />
                      );
                    })}
                  </g>

                  <path
                    d={countryBordersPath}
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth={0.6 / Math.sqrt(zoomLevel)}
                    pointerEvents="none"
                  />

                  {/* Progressive Secondary Country Labels (revealed when zoomed in >= 1.65x) */}
                  {showSecondaryLabels && (
                    <g data-testid="secondary-country-labels" pointerEvents="none">
                      {SECONDARY_COUNTRY_LABELS.map((sec) => {
                        const pt = projectLonLat(sec.lon, sec.lat);
                        if (!pt) return null;
                        return (
                          <g
                            key={sec.isoNumericId}
                            transform={`translate(${pt[0]}, ${pt[1]}) scale(${markerScale})`}
                          >
                            <text
                              textAnchor="middle"
                              dy="3"
                              fill="#64748b"
                              fontSize="8.5"
                              fontFamily="IBM Plex Mono, monospace"
                              fontWeight="600"
                              letterSpacing="0.8"
                            >
                              {sec.name.toUpperCase()}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* Maritime Chokepoint Markers */}
                  {showChokepoints &&
                    STRATEGIC_CHOKEPOINTS.map((cp) => {
                      const pt = projectLonLat(cp.lon, cp.lat);
                      if (!pt) return null;
                      return (
                        <g
                          key={cp.id}
                          transform={`translate(${pt[0]}, ${pt[1]}) scale(${markerScale})`}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredChokepoint(cp)}
                          onMouseLeave={() => setHoveredChokepoint(null)}
                        >
                          <circle
                            r="6"
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth="1.1"
                            strokeDasharray="2,2"
                          />
                          <circle r="2.8" fill="#08090a" stroke="#38bdf8" strokeWidth="1.2" />
                          {zoomLevel >= 1.75 && (
                            <text
                              x="8"
                              y="3"
                              fill="#38bdf8"
                              fontSize="8"
                              fontFamily="IBM Plex Mono, monospace"
                              fontWeight="600"
                            >
                              {cp.name.toUpperCase()}
                            </text>
                          )}
                        </g>
                      );
                    })}

                  {/* Sovereign Risk Nodes */}
                  {showSovereigns &&
                    GEOPOLITICAL_MAP_DATA.map((country) => {
                      const pt = projectLonLat(country.lon, country.lat);
                      if (!pt) return null;
                      const isSelected =
                        selectedEntity.kind === 'country' && selectedEntity.id === country.id;
                      const isHovered = hoveredCountry?.id === country.id;
                      const strokeColor =
                        country.riskLevel === 'CRITICAL'
                          ? '#f87171'
                          : country.riskLevel === 'ELEVATED'
                          ? '#fbbf24'
                          : '#818cf8';

                      return (
                        <g
                          key={country.id}
                          data-testid={`sovereign-node-${country.code}`}
                          transform={`translate(${pt[0]}, ${pt[1]}) scale(${markerScale})`}
                          className="cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            focusOnCountry(country, true);
                          }}
                          onMouseEnter={() => setHoveredCountry(country)}
                          onMouseLeave={() => setHoveredCountry(null)}
                        >
                          <circle r={isSelected ? 10 : 8} fill={strokeColor} fillOpacity="0.16" />
                          <circle
                            r={isSelected ? 5 : 4}
                            fill={strokeColor}
                            stroke={isSelected ? '#ffffff' : '#050507'}
                            strokeWidth="1.4"
                          />
                          {/* Label badge: offset upward-right; cleanly readable */}
                          {(zoomLevel >= 1.15 || isSelected || isHovered || country.riskLevel === 'CRITICAL') && (
                            <g transform="translate(7, -6)">
                              <rect
                                x="0"
                                y="-7"
                                width={country.code.length * 6.5 + 24}
                                height="13"
                                rx="3"
                                fill={isSelected ? '#16161e' : '#0a0a0d'}
                                stroke={isSelected ? '#818cf8' : 'rgba(255,255,255,0.14)'}
                                strokeWidth="0.9"
                              />
                              <text
                                x="3.5"
                                y="2.5"
                                fill={isSelected ? '#ffffff' : '#e4e4e7'}
                                fontSize="8.5"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="600"
                              >
                                {country.code}
                              </text>
                              <text
                                x={country.code.length * 6.5 + 6}
                                y="2.5"
                                fill={strokeColor}
                                fontSize="8"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="600"
                              >
                                {country.riskScore}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                  {/* 10 Global Financial Hubs (Diamond Markers + Progressive Zoom Labels) */}
                  {showHubs &&
                    GLOBAL_FINANCIAL_HUBS.map((hub) => {
                      const pt = projectLonLat(hub.lon, hub.lat);
                      if (!pt) return null;
                      const isSelected =
                        selectedEntity.kind === 'hub' && selectedEntity.id === hub.id;
                      const isHovered = hoveredHub?.id === hub.id;
                      const showLabel = shouldShowHubLabel(hub, zoomLevel, isSelected || isHovered);
                      const labelText = zoomLevel >= 2.0 ? `${hub.code} · ${hub.city}` : hub.code;
                      const labelWidth = labelText.length * 5.6 + 10;

                      return (
                        <g
                          key={hub.id}
                          data-testid={`hub-marker-${hub.code}`}
                          transform={`translate(${pt[0]}, ${pt[1]}) scale(${markerScale})`}
                          className="cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            focusOnHub(hub);
                          }}
                          onMouseEnter={() => setHoveredHub(hub)}
                          onMouseLeave={() => setHoveredHub(null)}
                        >
                          {/* Diamond node */}
                          <polygon
                            points="0,-5.5 5.5,0 0,5.5 -5.5,0"
                            fill={isSelected ? '#818cf8' : '#34d399'}
                            stroke={isSelected ? '#ffffff' : '#050507'}
                            strokeWidth="1.2"
                          />
                          {showLabel && (
                            <g transform={`translate(${hub.labelOffset.dx}, ${hub.labelOffset.dy})`}>
                              <rect
                                x="0"
                                y="-6"
                                width={labelWidth}
                                height="12"
                                rx="3"
                                fill={isSelected ? '#16161e' : '#0a0a0d'}
                                stroke={isSelected ? '#818cf8' : 'rgba(52,211,153,0.45)'}
                                strokeOpacity={isSelected ? 1 : 0.75}
                                strokeWidth="0.9"
                              />
                              <text
                                x="4.5"
                                y="2.5"
                                fill={isSelected ? '#c7d2fe' : '#a7f3d0'}
                                fontSize="8"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="600"
                              >
                                {labelText}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                </g>
              </svg>
            </div>

            {/* Legend Footer */}
            <div className="bg-black/70 border-t border-white/[0.06] px-4 py-2.5 text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-zinc-500 flex items-center gap-1.5">
                  <Move className="w-3 h-3 text-indigo-400" /> Scroll to zoom · Drag to pan
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <span>Critical (&ge;85)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Elevated (65–84)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rotate-45 bg-emerald-400 inline-block" />
                  <span>Financial Hub</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full border border-indigo-400 bg-black" />
                  <span>Chokepoint</span>
                </span>
              </div>
              <span className="font-mono text-[10px] text-zinc-500">
                {zoomLevel >= 1.65 ? 'Detailed labels' : 'Zoom for labels'}
              </span>
            </div>
          </div>
        ) : (
          /* Risk Matrix View */
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
            {GEOPOLITICAL_MAP_DATA.map((country) => (
              <div
                key={country.id}
                onClick={() => focusOnCountry(country, true)}
                className={`p-4 rounded-xl cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                  selectedEntity.kind === 'country' && country.id === selectedEntity.id
                    ? 'bg-white/[0.06] border border-white/[0.16]'
                    : 'hover:bg-white/[0.03]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{country.name}</span>
                    <span className="text-xs font-mono text-zinc-500">{country.code}</span>
                    {getRiskBadge(country.riskLevel)}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-1">{country.headline}</p>
                </div>

                <div className="text-right shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectStock(country.primaryActionTarget);
                    }}
                    title={`Open ${country.primaryActionTarget} chart`}
                    className="text-xs text-zinc-400 hover:text-white px-2.5 py-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    Target{' '}
                    <span className="text-white font-mono underline decoration-white/30 underline-offset-2">
                      {country.primaryActionTarget}
                    </span>
                  </button>
                  <div className="mt-1.5">{getActionBadge(country.advisedAction)}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bottom Quick Selectors */}
        <div className="mt-4 pt-4 border-t border-white/[0.06] space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500 text-[11px] shrink-0 mr-1">Hubs</span>
            {GLOBAL_FINANCIAL_HUBS.map((hub) => {
              const isSel = selectedEntity.kind === 'hub' && selectedEntity.id === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => focusOnHub(hub)}
                  className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer font-mono text-[11px] ${
                    isSel
                      ? 'bg-white text-black font-medium border-white'
                      : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
                  }`}
                >
                  {hub.city} ({hub.code})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500 text-[11px] shrink-0 mr-1">Sovereigns</span>
            {GEOPOLITICAL_MAP_DATA.map((c) => {
              const isSel = selectedEntity.kind === 'country' && selectedEntity.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => focusOnCountry(c, true)}
                  className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer text-[11px] ${
                    isSel
                      ? 'bg-white text-black font-medium border-white'
                      : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right 4 cols: Intelligence Dossier */}
      <div className="lg:col-span-4 bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-5 flex flex-col h-full overflow-hidden">
        {selectedHub ? (
          <>
            <div className="border-b border-white/[0.06] pb-4 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" /> Financial Hub
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  {selectedHub.tier} liquidity
                </span>
              </div>

              <h3 className="text-lg font-semibold text-white tracking-tight flex items-center gap-2">
                <span>{selectedHub.city}</span>
                <span className="text-xs font-mono text-zinc-500">{selectedHub.code}</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                {selectedHub.sessionNote}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
              <div className="bg-[#111111] p-4 rounded-xl border border-white/[0.08] grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-zinc-500 block text-[10px]">Primary Exchange</span>
                  <span className="font-semibold font-mono text-white">{selectedHub.exchange}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">Benchmark</span>
                  <span className="font-semibold font-mono text-indigo-300">{selectedHub.benchmark}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">Country</span>
                  <span className="font-semibold font-mono text-zinc-200">{selectedHub.countryCode}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">Coordinates</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {selectedHub.lat.toFixed(2)}, {selectedHub.lon.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08]">
                <div className="text-[11px] font-medium text-zinc-400 mb-2.5">
                  Exposure Tickers
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedHub.keyTickers.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onSelectStock(sym)}
                      className="px-3 py-1 rounded-full bg-white/[0.05] text-white font-medium font-mono border border-white/[0.08] hover:border-white/25 transition-colors text-xs cursor-pointer"
                    >
                      {sym} →
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Macro Context ({selectedCountry.code})
                  </span>
                  {getRiskBadge(selectedCountry.riskLevel)}
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">{selectedCountry.usMarketImpact}</p>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.06] mt-4 space-y-2">
              <button
                type="button"
                onClick={() => onSelectCountryForNewsFilter(selectedHub.city)}
                className="w-full py-2.5 px-4 rounded-full bg-white hover:bg-zinc-200 text-black font-medium text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filter news to {selectedHub.city}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectStock(selectedHub.primaryTicker)}
                className="w-full py-2 px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.08] text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-indigo-400" />
                <span>Open {selectedHub.primaryTicker} chart</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="border-b border-white/[0.06] pb-4 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-zinc-400">
                  Sovereign Risk Dossier
                </span>
                {getRiskBadge(selectedCountry.riskLevel)}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-white tracking-tight flex items-center gap-2">
                    <span>{selectedCountry.name}</span>
                    <span className="text-xs font-mono text-zinc-500">{selectedCountry.code}</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {selectedCountry.headline}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-3xl font-semibold font-mono tabular-nums text-white block tracking-tight">
                    {selectedCountry.riskScore}
                  </span>
                  <span className="text-[10px] text-zinc-500">Risk score</span>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
              <div className="bg-[#111111] p-4 rounded-xl border border-white/[0.08] grid grid-cols-2 gap-3">
                <div>
                  <span className="text-zinc-500 block text-[10px]">10Y Yield</span>
                  <span className="font-semibold font-mono tabular-nums text-white">
                    {selectedCountry.tenYearYield}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">Benchmark</span>
                  <span className="font-semibold text-zinc-200">{selectedCountry.benchmarkIndex}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">24H Delta</span>
                  <span
                    className={`font-semibold font-mono tabular-nums ${
                      selectedCountry.benchmarkChange.startsWith('+')
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {selectedCountry.benchmarkChange}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px]">Currency</span>
                  <span className="font-semibold font-mono text-zinc-200">{selectedCountry.currency}</span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-medium mb-2 flex items-center gap-1.5 text-zinc-300">
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  Active Flashpoints
                </h4>
                <div className="space-y-2">
                  {selectedCountry.activeEvents.map((event, idx) => (
                    <div
                      key={idx}
                      className="bg-[#111111] p-3 rounded-xl border border-white/[0.06] text-zinc-300 text-xs leading-relaxed flex items-start gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0 mt-1.5" />
                      <span>{event}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08]">
                <h4 className="text-xs font-medium text-indigo-300 mb-1.5 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  U.S. Market Impact
                </h4>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {selectedCountry.usMarketImpact}
                </p>
              </div>

              <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-zinc-300">
                    Algo Advice
                  </span>
                  {getActionBadge(selectedCountry.advisedAction)}
                </div>

                <div className="text-xs text-zinc-400 mb-3">
                  Focus: <strong className="text-white font-mono">{selectedCountry.primaryActionTarget}</strong>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedCountry.keyTickers.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onSelectStock(sym)}
                      className="px-2.5 py-1 rounded-full bg-white/[0.05] text-white font-medium font-mono border border-white/[0.08] hover:border-white/25 transition-colors text-xs cursor-pointer"
                    >
                      {sym} →
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.06] mt-4 space-y-2">
              <button
                type="button"
                onClick={() => onSelectCountryForNewsFilter(selectedCountry.code)}
                className="w-full py-2.5 px-4 rounded-full bg-white hover:bg-zinc-200 text-black font-medium text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filter news to {selectedCountry.code}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSimulateShock(selectedCountry.name)}
                className="w-full py-2 px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.08] text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-rose-400" />
                <span>Simulate shock</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
