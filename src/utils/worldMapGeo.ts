/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface FinancialHub {
  id: string;
  code: string;
  city: string;
  countryCode: string;
  exchange: string;
  benchmark: string;
  primaryTicker: string;
  keyTickers: string[];
  lat: number;
  lon: number;
  tier: 'PRIMARY' | 'SECONDARY';
  labelOffset: { dx: number; dy: number };
  sessionNote: string;
}

export const GLOBAL_FINANCIAL_HUBS: FinancialHub[] = [
  {
    id: 'hub-nyc',
    code: 'NYC',
    city: 'New York',
    countryCode: 'USA',
    exchange: 'NYSE / NASDAQ',
    benchmark: 'S&P 500 / NDX',
    primaryTicker: 'NVDA',
    keyTickers: ['NVDA', 'AAPL', 'MSFT', 'JPM', 'TSLA'],
    lat: 40.7128,
    lon: -74.006,
    tier: 'PRIMARY',
    labelOffset: { dx: 8, dy: -6 },
    sessionNote: 'Primary US cash equity & Treasury liquidity center (09:30–16:00 ET).',
  },
  {
    id: 'hub-lon',
    code: 'LON',
    city: 'London',
    countryCode: 'GBR',
    exchange: 'LSE / FX Spot',
    benchmark: 'FTSE 100',
    primaryTicker: 'JPM',
    keyTickers: ['JPM', 'XOM', 'ASML'],
    lat: 51.5074,
    lon: -0.1278,
    tier: 'PRIMARY',
    labelOffset: { dx: -56, dy: 14 },
    sessionNote: 'Largest global FX spot clearing hub & European sovereign bond center.',
  },
  {
    id: 'hub-fra',
    code: 'FRA',
    city: 'Frankfurt',
    countryCode: 'DEU',
    exchange: 'XETRA / ECB',
    benchmark: 'DAX 40',
    primaryTicker: 'ASML',
    keyTickers: ['ASML', 'JPM', 'TSLA'],
    lat: 50.1109,
    lon: 8.6821,
    tier: 'SECONDARY',
    labelOffset: { dx: -54, dy: -12 },
    sessionNote: 'Eurozone monetary policy seat (ECB) & EU Bund derivatives hub.',
  },
  {
    id: 'hub-zrh',
    code: 'ZRH',
    city: 'Zurich',
    countryCode: 'CHE',
    exchange: 'SIX / SNB',
    benchmark: 'SMI',
    primaryTicker: 'GC.1',
    keyTickers: ['GC.1', 'JPM'],
    lat: 47.3769,
    lon: 8.5417,
    tier: 'SECONDARY',
    labelOffset: { dx: 10, dy: 11 },
    sessionNote: 'Swiss franc safe-haven liquidity, bullion clearing & wealth allocation.',
  },
  {
    id: 'hub-bom',
    code: 'BOM',
    city: 'Mumbai',
    countryCode: 'IND',
    exchange: 'NSE / BSE',
    benchmark: 'NIFTY 50',
    primaryTicker: 'MSFT',
    keyTickers: ['MSFT', 'AAPL', 'NVDA'],
    lat: 19.076,
    lon: 72.8777,
    tier: 'PRIMARY',
    labelOffset: { dx: 8, dy: 4 },
    sessionNote: 'South Asian capital market gateway, IT services & domestic credit hub.',
  },
  {
    id: 'hub-sin',
    code: 'SIN',
    city: 'Singapore',
    countryCode: 'SGP',
    exchange: 'SGX / MAS',
    benchmark: 'STI',
    primaryTicker: 'CL.1',
    keyTickers: ['CL.1', 'TSM', 'NVDA'],
    lat: 1.3521,
    lon: 103.8198,
    tier: 'PRIMARY',
    labelOffset: { dx: 8, dy: 5 },
    sessionNote: 'ASEAN maritime pricing, LNG/bunker benchmarks & Asian FX execution.',
  },
  {
    id: 'hub-hkg',
    code: 'HKG',
    city: 'Hong Kong',
    countryCode: 'HKG',
    exchange: 'HKEX',
    benchmark: 'Hang Seng',
    primaryTicker: '9988',
    keyTickers: ['9988', 'TSM'],
    lat: 22.3193,
    lon: 114.1694,
    tier: 'PRIMARY',
    labelOffset: { dx: -68, dy: 10 },
    sessionNote: 'Offshore RMB liquidity & Greater China institutional equity corridor.',
  },
  {
    id: 'hub-sha',
    code: 'SHA',
    city: 'Shanghai',
    countryCode: 'CHN',
    exchange: 'SSE',
    benchmark: 'CSI 300',
    primaryTicker: '9988',
    keyTickers: ['9988', 'TSLA', 'CL.1'],
    lat: 31.2304,
    lon: 121.4737,
    tier: 'SECONDARY',
    labelOffset: { dx: 9, dy: -8 },
    sessionNote: 'Mainland A-share equity clearing & industrial commodity futures.',
  },
  {
    id: 'hub-tyo',
    code: 'TYO',
    city: 'Tokyo',
    countryCode: 'JPN',
    exchange: 'TSE / BOJ',
    benchmark: 'Nikkei 225',
    primaryTicker: '6758',
    keyTickers: ['6758', '7203'],
    lat: 35.6762,
    lon: 139.6503,
    tier: 'PRIMARY',
    labelOffset: { dx: 8, dy: -4 },
    sessionNote: 'Yen carry-trade epicenter, JGB yield curve & Asian equity open.',
  },
  {
    id: 'hub-syd',
    code: 'SYD',
    city: 'Sydney',
    countryCode: 'AUS',
    exchange: 'ASX / RBA',
    benchmark: 'ASX 200',
    primaryTicker: 'CL.1',
    keyTickers: ['CL.1', 'GC.1', 'XOM'],
    lat: -33.8688,
    lon: 151.2093,
    tier: 'PRIMARY',
    labelOffset: { dx: 8, dy: 4 },
    sessionNote: 'First major institutional market open daily; iron ore & LNG exports.',
  },
];

// Maps ISO-3166 numeric IDs from world-atlas/countries-110m.json to Sovereign Geopolitical Country IDs
export const ISO_NUMERIC_TO_SOVEREIGN_ID: Record<string, string> = {
  '840': 'usa',
  '158': 'taiwan',
  '156': 'china',
  '682': 'middle_east',
  '643': 'russia_ukraine',
  '392': 'japan',
  '276': 'germany',
  '376': 'israel',
  '410': 'south_korea',
  '076': 'brazil',
};

export interface SecondaryCountryLabel {
  isoNumericId: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export const HUB_SOVEREIGN_FALLBACK: Record<string, string> = {
  USA: 'usa',
  GBR: 'germany',
  DEU: 'germany',
  CHE: 'germany',
  IND: 'china',
  SGP: 'taiwan',
  HKG: 'china',
  CHN: 'china',
  JPN: 'japan',
  AUS: 'japan',
};

// Secondary strategic economies revealed as user zooms into the map
export const SECONDARY_COUNTRY_LABELS: SecondaryCountryLabel[] = [
  { isoNumericId: '124', code: 'CAN', name: 'Canada', lat: 56.13, lon: -106.34 },
  { isoNumericId: '484', code: 'MEX', name: 'Mexico', lat: 23.63, lon: -102.55 },
  { isoNumericId: '826', code: 'GBR', name: 'UK', lat: 55.2, lon: -3.2 },
  { isoNumericId: '250', code: 'FRA', name: 'France', lat: 46.2, lon: 1.8 },
  { isoNumericId: '380', code: 'ITA', name: 'Italy', lat: 42.4, lon: 12.8 },
  { isoNumericId: '724', code: 'ESP', name: 'Spain', lat: 40.2, lon: -3.7 },
  { isoNumericId: '528', code: 'NLD', name: 'Netherlands', lat: 52.6, lon: 5.4 },
  { isoNumericId: '756', code: 'CHE', name: 'Swiss', lat: 46.7, lon: 6.8 },
  { isoNumericId: '804', code: 'UKR', name: 'Ukraine', lat: 48.6, lon: 31.2 },
  { isoNumericId: '792', code: 'TUR', name: 'Turkey', lat: 39.0, lon: 35.2 },
  { isoNumericId: '784', code: 'ARE', name: 'UAE', lat: 24.3, lon: 54.4 },
  { isoNumericId: '356', code: 'IND', name: 'India', lat: 22.8, lon: 79.5 },
  { isoNumericId: '360', code: 'IDN', name: 'Indonesia', lat: -2.5, lon: 118.0 },
  { isoNumericId: '036', code: 'AUS', name: 'Australia', lat: -25.2, lon: 133.8 },
  { isoNumericId: '710', code: 'ZAF', name: 'South Africa', lat: -29.0, lon: 24.5 },
];

export function shouldShowHubLabel(hub: FinancialHub, zoomLevel: number, isSelectedOrHovered: boolean): boolean {
  if (isSelectedOrHovered) return true;
  if (hub.tier === 'PRIMARY') return zoomLevel >= 1.2;
  return zoomLevel >= 1.75;
}

export function shouldShowSecondaryCountryLabels(zoomLevel: number): boolean {
  return zoomLevel >= 1.65;
}
