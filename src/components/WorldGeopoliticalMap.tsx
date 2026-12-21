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
          <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono tabular-nums bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/50 flex items-center gap-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff3b30]" />
            CRITICAL RISK
          </span>
        );
      case 'ELEVATED':
        return (
          <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono tabular-nums bg-[#ff9900]/15 text-[#ffb000] border border-[#ff9900]/50 flex items-center gap-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff9900]" />
            ELEVATED RISK
          </span>
        );
      case 'GUARDED':
      default:
        return (
          <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono tabular-nums bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/50 whitespace-nowrap">
            GUARDED RISK
          </span>
        );
    }
  };

  const getActionBadge = (action: TradeAction) => {
    if (action.includes('STRONG BUY')) {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#00c805] text-black">
          STRONG BUY
        </span>
      );
    }
    if (action.includes('BUY')) {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/50">
          BUY
        </span>
      );
    }
    if (action.includes('STRONG SHORT')) {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#ff3b30] text-white">
          STRONG SHORT
        </span>
      );
    }
    if (action.includes('SHORT')) {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#ff3b30]/15 text-[#ef4444] border border-[#ff3b30]/50">
          SHORT
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#14181f] text-gray-300 border border-[#262c36]">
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 h-full">
      {/* Left/Center 8 cols: Real Cartography World Map & Global Financial Hubs */}
      <div className="lg:col-span-8 bg-[#0f1216] border border-[#262c36] rounded-[2px] p-3 flex flex-col min-h-[540px] overflow-hidden">
        {/* Map Header */}
        <div className="flex flex-wrap items-center justify-between pb-2 mb-2 border-b border-[#262c36] gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-[2px] bg-[#38bdf8]/10 text-[#38bdf8] border border-[#38bdf8]/40 shrink-0">
              <Globe2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs font-bold text-[#ffb000] uppercase tracking-wider">
                  Global Geopolitical &amp; Financial Hubs Map
                </h2>
                <span className="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/40 font-bold flex items-center gap-1 whitespace-nowrap">
                  <Radio className="w-3 h-3" /> NATURAL EARTH VECTOR
                </span>
              </div>
              <p className="text-[11px] text-gray-400 truncate">
                Real world borders, 10 global financial centers, sovereign risk nodes &amp; maritime chokepoints
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {/* Layer Toggles */}
            {viewMode === 'svg-map' && (
              <div className="flex flex-wrap items-center bg-[#08090a] p-0.5 rounded-[2px] border border-[#262c36] text-[10px] max-w-full">
                <span className="px-1.5 text-gray-500 font-bold hidden sm:inline-flex items-center gap-1">
                  <Layers className="w-3 h-3 text-[#38bdf8]" />
                </span>
                {(
                  [
                    { id: 'all', label: 'ALL' },
                    { id: 'sovereigns', label: 'SOVEREIGNS' },
                    { id: 'hubs', label: 'FIN HUBS' },
                    { id: 'chokepoints', label: 'CHOKEPOINTS' },
                  ] as const
                ).map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    data-testid={`map-layer-${layer.id}`}
                    onClick={() => setLayerFilter(layer.id)}
                    className={`px-2 py-1 rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                      layerFilter === layer.id
                        ? 'bg-[#38bdf8] text-black font-bold'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
            )}

            {/* View Mode Toggle */}
            <div className="flex items-center bg-[#08090a] p-0.5 rounded-[2px] border border-[#262c36] text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('svg-map')}
                className={`px-2.5 py-1 rounded-[2px] transition-colors cursor-pointer ${
                  viewMode === 'svg-map'
                    ? 'bg-[#ff9900] text-black font-bold'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                WORLD MAP
              </button>
              <button
                type="button"
                onClick={() => setViewMode('risk-matrix')}
                className={`px-2.5 py-1 rounded-[2px] transition-colors cursor-pointer ${
                  viewMode === 'risk-matrix'
                    ? 'bg-[#ff9900] text-black font-bold'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                RISK MATRIX
              </button>
            </div>
          </div>
        </div>

        {/* Region Quick Focus Bar */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1.5 mb-2 text-[10px] text-gray-400 border-b border-[#262c36]">
          <div className="flex items-center gap-1.5 shrink-0">
            <Navigation className="w-3 h-3 text-[#ff9900]" />
            <span className="text-gray-500 font-bold">FOCUS:</span>
            <button
              type="button"
              onClick={() => handleRegionFocus('global')}
              className={`px-1.5 py-0.5 rounded-[2px] border transition-colors cursor-pointer ${
                zoomLevel === 1.0
                  ? 'bg-[#ff9900] text-black font-bold border-[#ff9900]'
                  : 'bg-[#14181f] border-[#262c36] hover:text-white'
              }`}
            >
              GLOBAL
            </button>
            <button
              type="button"
              onClick={() => handleRegionFocus('asia')}
              className="px-1.5 py-0.5 rounded-[2px] border bg-[#14181f] border-[#262c36] hover:text-white hover:border-[#ff9900] transition-colors cursor-pointer"
            >
              EAST ASIA
            </button>
            <button
              type="button"
              onClick={() => handleRegionFocus('middle_east')}
              className="px-1.5 py-0.5 rounded-[2px] border bg-[#14181f] border-[#262c36] hover:text-white hover:border-[#ff9900] transition-colors cursor-pointer"
            >
              MIDDLE EAST
            </button>
            <button
              type="button"
              onClick={() => handleRegionFocus('europe')}
              className="px-1.5 py-0.5 rounded-[2px] border bg-[#14181f] border-[#262c36] hover:text-white hover:border-[#ff9900] transition-colors cursor-pointer"
            >
              EUROPE
            </button>
            <button
              type="button"
              onClick={() => handleRegionFocus('north_america')}
              className="px-1.5 py-0.5 rounded-[2px] border bg-[#14181f] border-[#262c36] hover:text-white hover:border-[#ff9900] transition-colors cursor-pointer"
            >
              NORTH AMERICA
            </button>
            <button
              type="button"
              onClick={() => handleRegionFocus('latam')}
              className="px-1.5 py-0.5 rounded-[2px] border bg-[#14181f] border-[#262c36] hover:text-white hover:border-[#ff9900] transition-colors cursor-pointer"
            >
              LATAM
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
            <span className="text-gray-400">
              ZOOM: <strong className="text-[#ffb000]" data-testid="map-zoom-readout">{zoomLevel.toFixed(1)}x</strong>
            </span>
          </div>
        </div>

        {/* Shock simulation alert banner if active */}
        {simulatedShock && (
          <div className="mb-2 p-2 bg-[#ff3b30]/15 border border-[#ff3b30]/60 rounded-[2px] text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#ff3b30] shrink-0" />
            <span>{simulatedShock}</span>
          </div>
        )}

        {/* Interactive Cartographic SVG World Map */}
        {viewMode === 'svg-map' ? (
          <div className="flex-1 flex flex-col min-h-[400px] border border-[#262c36] rounded-[2px] bg-[#05070a] overflow-hidden">
            <div
              ref={containerRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className={`relative flex-1 w-full min-h-[360px] overflow-hidden select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {/* Zoom Controls HUD in Top Right */}
              <div className="absolute top-3 right-3 z-30 flex flex-col items-center bg-[#0f1216]/95 border border-[#262c36] rounded-[2px] p-1 space-y-1">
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
                  className="p-1.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] transition-colors cursor-pointer"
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
                  className="p-1.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] transition-colors cursor-pointer"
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
                  className="p-1.5 text-gray-300 hover:text-[#ffb000] hover:bg-[#14181f] rounded-[2px] transition-colors cursor-pointer"
                  title="Reset 1:1"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <div className="h-px w-full bg-[#262c36] my-0.5" />
                <span className="text-[9px] font-bold font-mono tabular-nums text-[#ffb000] px-1 py-0.5">
                  {zoomLevel.toFixed(1)}x
                </span>
              </div>

              {/* Hover Telemetry Card (Top-Left, constrained width so it never collides with top-right zoom HUD) */}
              {(hoveredCountry || hoveredHub || hoveredChokepoint || hoveredAtlasName) && (
                <div className="absolute top-3 left-3 bg-[#0f1216]/95 border border-[#262c36] p-2.5 rounded-[2px] text-xs z-30 pointer-events-none max-w-[270px]">
                  {hoveredHub ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-[#ffb000] flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" />
                          {hoveredHub.city} ({hoveredHub.code})
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-[2px] bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/40 font-mono font-bold">
                          FIN HUB
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-gray-300">
                        {hoveredHub.exchange} • {hoveredHub.benchmark}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-1 line-clamp-2">{hoveredHub.sessionNote}</p>
                    </>
                  ) : hoveredChokepoint ? (
                    <>
                      <div className="flex items-center gap-1.5 mb-1 text-[#38bdf8] font-bold">
                        <Anchor className="w-3.5 h-3.5" />
                        <span>CHOKEPOINT: {hoveredChokepoint.name}</span>
                      </div>
                      <p className="text-[10px] text-gray-300">{hoveredChokepoint.detail}</p>
                    </>
                  ) : hoveredCountry ? (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-gray-100">{hoveredCountry.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/50 font-bold font-mono tabular-nums">
                          RISK: {hoveredCountry.riskScore}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-300 line-clamp-2">{hoveredCountry.headline}</p>
                      <div className="mt-1.5 pt-1 border-t border-[#262c36] flex items-center justify-between text-[10px]">
                        <span className="text-gray-400">
                          Target: <strong className="text-[#ffb000] font-mono">{hoveredCountry.primaryActionTarget}</strong>
                        </span>
                        <span className="text-[#22c55e] font-bold font-mono">{hoveredCountry.advisedAction}</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] font-semibold text-gray-200">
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
                    <stop offset="0%" stopColor="#0d131d" />
                    <stop offset="100%" stopColor="#05070a" />
                  </radialGradient>
                </defs>

                {/* Deep space backdrop */}
                <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#040608" />

                <g transform={svgTransform}>
                  {/* Ocean sphere */}
                  <path
                    d={spherePath}
                    fill="url(#globe-ocean)"
                    stroke="#243042"
                    strokeWidth={1.1 / zoomLevel}
                  />

                  {/* Geographic graticule grid */}
                  <path
                    d={graticulePath}
                    fill="none"
                    stroke="#182230"
                    strokeWidth={0.55 / zoomLevel}
                    strokeDasharray="2,3"
                  />

                  {/* Real Country Polygons */}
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

                      let fillColor = '#182230';
                      if (sovereign) {
                        if (isSelectedSovereign) {
                          fillColor = '#3a2d15';
                        } else if (sovereign.riskLevel === 'CRITICAL') {
                          fillColor = '#2a1920';
                        } else if (sovereign.riskLevel === 'ELEVATED') {
                          fillColor = '#292218';
                        } else {
                          fillColor = '#1b2c3d';
                        }
                      }

                      const countryName = feat.properties?.name || 'Territory';

                      return (
                        <path
                          key={`${isoId || 'geo'}-${idx}`}
                          d={d}
                          fill={fillColor}
                          stroke={isSelectedSovereign ? '#ff9900' : 'none'}
                          strokeWidth={isSelectedSovereign ? 1.2 / zoomLevel : 0}
                          className={sovereign ? 'cursor-pointer transition-colors hover:brightness-125' : 'hover:fill-[#1f2c3d]'}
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

                  {/* Crisp country borders mesh */}
                  <path
                    d={countryBordersPath}
                    fill="none"
                    stroke="#2d3f57"
                    strokeWidth={0.65 / Math.sqrt(zoomLevel)}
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
                          ? '#ff3b30'
                          : country.riskLevel === 'ELEVATED'
                          ? '#ff9900'
                          : '#38bdf8';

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
                            stroke={isSelected ? '#ffffff' : '#08090a'}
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
                                rx="1.5"
                                fill={isSelected ? '#14181f' : '#0b0e13'}
                                stroke={isSelected ? '#ff9900' : '#262c36'}
                                strokeWidth="0.9"
                              />
                              <text
                                x="3.5"
                                y="2.5"
                                fill={isSelected ? '#ffffff' : '#e5e7eb'}
                                fontSize="8.5"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="700"
                              >
                                {country.code}
                              </text>
                              <text
                                x={country.code.length * 6.5 + 6}
                                y="2.5"
                                fill="#ffb000"
                                fontSize="8"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="700"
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
                            fill={isSelected ? '#ffb000' : '#22c55e'}
                            stroke={isSelected ? '#ffffff' : '#05070a'}
                            strokeWidth="1.2"
                          />
                          {showLabel && (
                            <g transform={`translate(${hub.labelOffset.dx}, ${hub.labelOffset.dy})`}>
                              <rect
                                x="0"
                                y="-6"
                                width={labelWidth}
                                height="12"
                                rx="1.5"
                                fill={isSelected ? '#1a2029' : '#0a0e13'}
                                stroke={isSelected ? '#ffb000' : '#22c55e'}
                                strokeOpacity={isSelected ? 1 : 0.65}
                                strokeWidth="0.9"
                              />
                              <text
                                x="4.5"
                                y="2.5"
                                fill={isSelected ? '#ffb000' : '#dcfce7'}
                                fontSize="8"
                                fontFamily="IBM Plex Mono, monospace"
                                fontWeight="700"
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

            {/* Clean Non-Overlapping Legend Footer (outside SVG canvas so it never obscures map pins) */}
            <div className="bg-[#08090a] border-t border-[#262c36] px-3 py-1.5 text-[10px] text-gray-400 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-gray-400 font-bold flex items-center gap-1">
                  <Move className="w-3 h-3 text-[#ff9900]" /> SCROLL TO ZOOM / DRAG TO PAN
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ff3b30]" />
                  <span className="text-[#ff3b30] font-semibold">Critical (&ge;85)</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ff9900]" />
                  <span className="text-[#ffb000] font-semibold">Elevated (65-84)</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rotate-45 bg-[#22c55e] inline-block" />
                  <span className="text-[#22c55e] font-semibold">Financial Hub (10)</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full border border-[#38bdf8] bg-[#08090a]" />
                  <span className="text-[#38bdf8] font-semibold">Maritime Chokepoint</span>
                </span>
              </div>
              <span className="font-mono text-[10px] text-gray-500">
                {zoomLevel >= 1.65 ? 'DETAILED LABELS ACTIVE' : 'ZOOM IN FOR SECONDARY LABELS'}
              </span>
            </div>
          </div>
        ) : (
          /* Risk Matrix View */
          <div className="flex-1 overflow-y-auto divide-y divide-[#262c36] p-1">
            {GEOPOLITICAL_MAP_DATA.map((country) => (
              <div
                key={country.id}
                onClick={() => focusOnCountry(country, true)}
                className={`p-2.5 rounded-[2px] cursor-pointer transition-colors flex items-center justify-between ${
                  selectedEntity.kind === 'country' && country.id === selectedEntity.id
                    ? 'bg-[#14181f] border border-[#ff9900]'
                    : 'hover:bg-[#14181f]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-100">{country.name}</span>
                    <span className="text-xs font-mono text-gray-500">({country.code})</span>
                    {getRiskBadge(country.riskLevel)}
                  </div>
                  <p className="text-xs text-gray-400 mt-1 line-clamp-1">{country.headline}</p>
                </div>

                <div className="text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectStock(country.primaryActionTarget);
                    }}
                    title={`Open ${country.primaryActionTarget} in STK CHARTS <GO>`}
                    className="text-xs font-bold text-gray-300 hover:text-[#ffb000] px-1.5 py-0.5 rounded-[2px] border border-transparent hover:border-[#ff9900]/60 hover:bg-[#ff9900]/10 transition-colors cursor-pointer"
                  >
                    Target:{' '}
                    <span className="text-[#ffb000] font-mono underline decoration-[#ffb000]/40 underline-offset-2">
                      {country.primaryActionTarget}
                    </span>
                  </button>
                  <div className="mt-1">{getActionBadge(country.advisedAction)}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bottom Quick Selectors: Financial Hubs + Sovereigns */}
        <div className="mt-2 pt-2 border-t border-[#262c36] space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[#22c55e] text-[10px] font-bold shrink-0 mr-1">FIN HUBS:</span>
            {GLOBAL_FINANCIAL_HUBS.map((hub) => {
              const isSel = selectedEntity.kind === 'hub' && selectedEntity.id === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => focusOnHub(hub)}
                  className={`px-1.5 py-0.5 rounded-[2px] border transition-colors cursor-pointer font-mono text-[10px] ${
                    isSel
                      ? 'bg-[#22c55e] text-black font-bold border-[#22c55e]'
                      : 'bg-[#14181f] text-gray-300 border-[#262c36] hover:text-white hover:border-[#22c55e]'
                  }`}
                >
                  {hub.city} ({hub.code})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[#ffb000] text-[10px] font-bold shrink-0 mr-1">SOVEREIGNS:</span>
            {GEOPOLITICAL_MAP_DATA.map((c) => {
              const isSel = selectedEntity.kind === 'country' && selectedEntity.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => focusOnCountry(c, true)}
                  className={`px-1.5 py-0.5 rounded-[2px] border transition-colors cursor-pointer text-[10px] ${
                    isSel
                      ? 'bg-[#ff9900] text-black font-bold border-[#ff9900]'
                      : 'bg-[#14181f] text-gray-400 border-[#262c36] hover:text-gray-200'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right 4 cols: Intelligence Dossier (Financial Hub OR Sovereign Risk Country) */}
      <div className="lg:col-span-4 bg-[#0f1216] border border-[#262c36] rounded-[2px] p-3 flex flex-col h-full overflow-hidden">
        {selectedHub ? (
          <>
            {/* Financial Hub Dossier Header */}
            <div className="border-b border-[#262c36] pb-3 mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold text-[#22c55e] uppercase tracking-wider flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" /> GLOBAL FINANCIAL HUB
                </span>
                <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-bold font-mono bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/40">
                  {selectedHub.tier} LIQUIDITY
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-gray-100 flex items-center gap-1.5">
                    <span>{selectedHub.city}</span>
                    <span className="text-xs font-mono text-[#ffb000]">[{selectedHub.code}]</span>
                  </h3>
                  <p className="text-xs text-gray-300 mt-0.5 font-medium leading-snug">
                    {selectedHub.sessionNote}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
              <div className="bg-[#08090a] p-2.5 rounded-[2px] border border-[#262c36] grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-gray-500 block text-[10px]">PRIMARY EXCHANGE</span>
                  <span className="font-bold font-mono text-gray-200">{selectedHub.exchange}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">BENCHMARK INDEX</span>
                  <span className="font-bold font-mono text-[#ffb000]">{selectedHub.benchmark}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">COUNTRY CODE</span>
                  <span className="font-bold font-mono text-gray-200">{selectedHub.countryCode}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">COORDINATES</span>
                  <span className="font-bold font-mono tabular-nums text-gray-300">
                    {selectedHub.lat.toFixed(2)}, {selectedHub.lon.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 bg-[#08090a] rounded-[2px] border border-[#262c36]">
                <div className="text-[11px] font-bold text-[#38bdf8] uppercase mb-2">
                  HUB BENCHMARK &amp; EXPOSURE TICKERS
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedHub.keyTickers.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onSelectStock(sym)}
                      className="px-2 py-0.5 rounded-[2px] bg-[#14181f] text-gray-200 font-bold font-mono border border-[#262c36] hover:border-[#ff9900] hover:text-[#ffb000] transition-colors text-xs cursor-pointer"
                    >
                      {sym} &lt;GO&gt;
                    </button>
                  ))}
                </div>
              </div>

              {/* Linked Regional Sovereign Overview */}
              <div className="p-2.5 bg-[#14181f] rounded-[2px] border border-[#262c36]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-[#ffb000] uppercase">
                    REGIONAL MACRO CONTEXT ({selectedCountry.code})
                  </span>
                  {getRiskBadge(selectedCountry.riskLevel)}
                </div>
                <p className="text-[11px] text-gray-300 leading-relaxed">{selectedCountry.usMarketImpact}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#262c36] mt-2 space-y-1.5">
              <button
                type="button"
                onClick={() => onSelectCountryForNewsFilter(selectedHub.city)}
                className="w-full py-1.5 px-3 rounded-[2px] bg-[#ff9900] hover:bg-[#ffb000] text-black font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>FILTER YAHOO NEWS TO {selectedHub.city.toUpperCase()}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectStock(selectedHub.primaryTicker)}
                className="w-full py-1 px-3 rounded-[2px] bg-[#14181f] hover:bg-[#1a2029] text-gray-200 border border-[#262c36] hover:border-[#38bdf8] text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3 h-3 text-[#38bdf8]" />
                <span>LOAD PRIMARY TICKER {selectedHub.primaryTicker} &lt;GO&gt;</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Sovereign Risk Dossier Header */}
            <div className="border-b border-[#262c36] pb-3 mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold text-[#ffb000] uppercase tracking-wider">
                  SOVEREIGN RISK DOSSIER
                </span>
                {getRiskBadge(selectedCountry.riskLevel)}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-gray-100 flex items-center gap-1.5">
                    <span>{selectedCountry.name}</span>
                    <span className="text-xs font-mono text-gray-500">[{selectedCountry.code}]</span>
                  </h3>
                  <p className="text-xs text-gray-300 mt-0.5 font-medium leading-snug">
                    {selectedCountry.headline}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-2xl font-bold font-mono tabular-nums text-[#ffb000] block">
                    {selectedCountry.riskScore}
                  </span>
                  <span className="text-[9px] text-gray-500">COMPOSITE RISK</span>
                </div>
              </div>
            </div>

            {/* Country Dossier Scrollable Body */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
              <div className="bg-[#08090a] p-2.5 rounded-[2px] border border-[#262c36] grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-gray-500 block text-[10px]">SOVEREIGN 10Y YIELD</span>
                  <span className="font-bold font-mono tabular-nums text-gray-200">
                    {selectedCountry.tenYearYield}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">BENCHMARK INDEX</span>
                  <span className="font-bold text-gray-200">{selectedCountry.benchmarkIndex}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">INDEX 24H DELTA</span>
                  <span
                    className={`font-bold font-mono tabular-nums ${
                      selectedCountry.benchmarkChange.startsWith('+')
                        ? 'text-[#22c55e]'
                        : 'text-[#ef4444]'
                    }`}
                  >
                    {selectedCountry.benchmarkChange}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px]">NATIONAL CURRENCY</span>
                  <span className="font-bold font-mono text-gray-200">{selectedCountry.currency}</span>
                </div>
              </div>

              {/* Active Geopolitical Events */}
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider mb-1.5 flex items-center gap-1 text-[#ffb000]">
                  <Flame className="w-3.5 h-3.5" />
                  Active Real-Time Flashpoints
                </h4>
                <div className="space-y-1.5">
                  {selectedCountry.activeEvents.map((event, idx) => (
                    <div
                      key={idx}
                      className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] text-gray-300 text-[11px] leading-relaxed flex items-start gap-1.5"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#ff9900] shrink-0 mt-1.5" />
                      <span>{event}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Potential Impact on U.S. Stock Market */}
              <div className="p-2.5 bg-[#14181f] rounded-[2px] border border-[#262c36]">
                <h4 className="text-[11px] font-bold text-[#38bdf8] uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" />
                  Potential Impact on U.S. Stock Market
                </h4>
                <p className="text-xs text-gray-200 leading-relaxed font-medium">
                  {selectedCountry.usMarketImpact}
                </p>
              </div>

              {/* Actionable Trade Advice & Contagion Equities */}
              <div className="p-2.5 bg-[#08090a] rounded-[2px] border border-[#262c36]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-gray-300 uppercase">
                    ALGORITHMIC MARKET ADVICE
                  </span>
                  {getActionBadge(selectedCountry.advisedAction)}
                </div>

                <div className="text-[11px] text-gray-400 mb-2">
                  Recommended Focus:{' '}
                  <strong className="text-white font-mono">{selectedCountry.primaryActionTarget}</strong> in
                  response to {selectedCountry.name} developments.
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[10px] text-gray-500">EXPOSURE TICKERS:</span>
                  {selectedCountry.keyTickers.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onSelectStock(sym)}
                      className="px-2 py-0.5 rounded-[2px] bg-[#14181f] text-gray-200 font-bold font-mono border border-[#262c36] hover:border-[#ff9900] hover:text-[#ffb000] transition-colors text-xs cursor-pointer"
                    >
                      {sym} &lt;GO&gt;
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 border-t border-[#262c36] mt-2 space-y-1.5">
              <button
                type="button"
                onClick={() => onSelectCountryForNewsFilter(selectedCountry.code)}
                className="w-full py-1.5 px-3 rounded-[2px] bg-[#ff9900] hover:bg-[#ffb000] text-black font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>FILTER TERMINAL NEWS TO {selectedCountry.code}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSimulateShock(selectedCountry.name)}
                className="w-full py-1 px-3 rounded-[2px] bg-[#14181f] hover:bg-[#1a2029] text-gray-300 border border-[#262c36] hover:border-[#ff9900] text-[11px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3 h-3 text-[#ff9900]" />
                <span>SIMULATE GEOPOLITICAL SHOCK</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
