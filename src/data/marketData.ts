/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NewsItem, TradeAction, MarketImpact } from '../utils/volatilityEngine';
import { MarketDataStatus } from '../utils/timeSeriesEngine';

export interface StockTicker {
  symbol: string;
  name: string;
  exchange: 'NYSE' | 'NASDAQ' | 'S&P 500' | 'TYO' | 'HKEX' | 'EURONEXT' | 'COMMODITY' | 'CRYPTO';
  sector: string;
  price: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  volume: string;
  marketCap: string;
  peRatio: number;
  beta: number;
  week52High: number;
  week52Low: number;
  algoSignal: TradeAction;
  signalConfidence: number;
  country: string;
  hasRealQuote?: boolean;
  dataStatus?: MarketDataStatus;
  lastUpdatedAt?: string | null;
}

export interface ForexPair {
  pair: string;
  base: string;
  quote: string;
  rate: number;
  change: number;
  changePct: number;
  bid: number;
  ask: number;
  high: number;
  low: number;
  impactNote: string;
  hasRealQuote?: boolean;
  dataStatus?: MarketDataStatus;
  lastUpdatedAt?: string | null;
}

export interface GeopoliticalCountry {
  id: string;
  name: string;
  code: string;
  riskLevel: 'CRITICAL' | 'ELEVATED' | 'GUARDED' | 'STABLE';
  riskScore: number; // 0-100
  headline: string;
  activeEvents: string[];
  usMarketImpact: string;
  affectedSectors: string[];
  keyTickers: string[];
  advisedAction: TradeAction;
  primaryActionTarget: string;
  tenYearYield: string;
  benchmarkIndex: string;
  benchmarkChange: string;
  currency: string;
  lat: number;
  lon: number;
}

export interface Candle {
  time: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// Global stocks dataset across NYSE, NASDAQ, S&P 500, Asian & European markets
export const INITIAL_STOCKS: StockTicker[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    sector: 'Technology - AI & Semiconductors',
    price: 138.25,
    change: 3.45,
    changePct: 2.56,
    open: 135.10,
    high: 139.40,
    low: 134.80,
    volume: '58.4M',
    marketCap: '$3.39T',
    peRatio: 52.4,
    beta: 1.68,
    week52High: 144.42,
    week52Low: 45.11,
    algoSignal: 'STRONG BUY',
    signalConfidence: 94,
    country: 'United States'
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    exchange: 'NASDAQ',
    sector: 'Consumer Electronics & Software',
    price: 232.40,
    change: -1.20,
    changePct: -0.51,
    open: 234.00,
    high: 235.10,
    low: 231.80,
    volume: '44.1M',
    marketCap: '$3.52T',
    peRatio: 34.8,
    beta: 1.08,
    week52High: 237.23,
    week52Low: 164.08,
    algoSignal: 'HOLD',
    signalConfidence: 72,
    country: 'United States'
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    exchange: 'NASDAQ',
    sector: 'Cloud & Enterprise Software',
    price: 428.90,
    change: 4.80,
    changePct: 1.13,
    open: 425.20,
    high: 430.50,
    low: 424.10,
    volume: '22.3M',
    marketCap: '$3.18T',
    peRatio: 36.2,
    beta: 1.15,
    week52High: 468.35,
    week52Low: 366.50,
    algoSignal: 'BUY',
    signalConfidence: 86,
    country: 'United States'
  },
  {
    symbol: 'TSM',
    name: 'Taiwan Semiconductor Mfg.',
    exchange: 'NYSE',
    sector: 'Semiconductor Foundry',
    price: 198.50,
    change: -4.30,
    changePct: -2.12,
    open: 203.20,
    high: 203.80,
    low: 197.60,
    volume: '16.8M',
    marketCap: '$1.03T',
    peRatio: 31.6,
    beta: 1.25,
    week52High: 212.60,
    week52Low: 89.20,
    algoSignal: 'SHORT',
    signalConfidence: 89,
    country: 'Taiwan'
  },
  {
    symbol: 'TSLA',
    name: 'Tesla Inc.',
    exchange: 'NASDAQ',
    sector: 'Automotive & Robotics',
    price: 268.80,
    change: 14.60,
    changePct: 5.74,
    open: 256.00,
    high: 271.90,
    low: 255.40,
    volume: '95.2M',
    marketCap: '$856B',
    peRatio: 78.4,
    beta: 2.32,
    week52High: 273.54,
    week52Low: 138.80,
    algoSignal: 'BUY',
    signalConfidence: 82,
    country: 'United States'
  },
  {
    symbol: 'XOM',
    name: 'Exxon Mobil Corp.',
    exchange: 'NYSE',
    sector: 'Energy - Integrated Oil & Gas',
    price: 119.60,
    change: 2.90,
    changePct: 2.48,
    open: 117.20,
    high: 120.40,
    low: 116.80,
    volume: '18.1M',
    marketCap: '$476B',
    peRatio: 14.2,
    beta: 0.88,
    week52High: 126.34,
    week52Low: 95.77,
    algoSignal: 'STRONG BUY',
    signalConfidence: 91,
    country: 'United States'
  },
  {
    symbol: 'JPM',
    name: 'JPMorgan Chase & Co.',
    exchange: 'NYSE',
    sector: 'Financials - Mega Bank',
    price: 224.50,
    change: 1.80,
    changePct: 0.81,
    open: 223.10,
    high: 225.80,
    low: 222.40,
    volume: '9.4M',
    marketCap: '$638B',
    peRatio: 12.8,
    beta: 1.12,
    week52High: 229.00,
    week52Low: 143.50,
    algoSignal: 'BUY',
    signalConfidence: 79,
    country: 'United States'
  },
  {
    symbol: 'LMT',
    name: 'Lockheed Martin Corp.',
    exchange: 'NYSE',
    sector: 'Aerospace & Defense',
    price: 568.20,
    change: 12.40,
    changePct: 2.23,
    open: 557.00,
    high: 571.50,
    low: 556.00,
    volume: '3.1M',
    marketCap: '$136B',
    peRatio: 20.4,
    beta: 0.58,
    week52High: 614.49,
    week52Low: 412.00,
    algoSignal: 'STRONG BUY',
    signalConfidence: 95,
    country: 'United States'
  },
  {
    symbol: '6758',
    name: 'Sony Group Corp.',
    exchange: 'TYO',
    sector: 'Asian Equities - Consumer Tech & Gaming',
    price: 2845.00,
    change: 35.00,
    changePct: 1.25,
    open: 2820.00,
    high: 2860.00,
    low: 2810.00,
    volume: '5.2M',
    marketCap: '¥17.4T',
    peRatio: 17.1,
    beta: 0.95,
    week52High: 3120.00,
    week52Low: 2340.00,
    algoSignal: 'BUY',
    signalConfidence: 74,
    country: 'Japan'
  },
  {
    symbol: '7203',
    name: 'Toyota Motor Corp.',
    exchange: 'TYO',
    sector: 'Asian Equities - Automotive',
    price: 2680.00,
    change: -28.00,
    changePct: -1.03,
    open: 2715.00,
    high: 2720.00,
    low: 2670.00,
    volume: '12.4M',
    marketCap: '¥36.2T',
    peRatio: 8.9,
    beta: 0.76,
    week52High: 3870.00,
    week52Low: 2540.00,
    algoSignal: 'HOLD',
    signalConfidence: 68,
    country: 'Japan'
  },
  {
    symbol: '9988',
    name: 'Alibaba Group',
    exchange: 'HKEX',
    sector: 'Asian Markets - E-Commerce & Cloud',
    price: 94.80,
    change: -3.40,
    changePct: -3.46,
    open: 98.20,
    high: 98.50,
    low: 94.10,
    volume: '42.9M',
    marketCap: 'HK$1.81T',
    peRatio: 13.5,
    beta: 1.48,
    week52High: 117.40,
    week52Low: 68.00,
    algoSignal: 'SHORT',
    signalConfidence: 87,
    country: 'China'
  },
  {
    symbol: 'ASML',
    name: 'ASML Holding N.V.',
    exchange: 'EURONEXT',
    sector: 'Lithography Equipment',
    price: 764.30,
    change: -18.70,
    changePct: -2.39,
    open: 785.00,
    high: 786.40,
    low: 761.00,
    volume: '2.1M',
    marketCap: '€302B',
    peRatio: 39.8,
    beta: 1.34,
    week52High: 1021.00,
    week52Low: 642.00,
    algoSignal: 'SHORT',
    signalConfidence: 85,
    country: 'Netherlands'
  },
  {
    symbol: 'BTC/USD',
    name: 'Bitcoin Spot',
    exchange: 'CRYPTO',
    sector: 'Digital Assets & Macro Liquidity',
    price: 74620.00,
    change: 2840.00,
    changePct: 3.96,
    open: 71780.00,
    high: 75150.00,
    low: 71500.00,
    volume: '$38.2B',
    marketCap: '$1.47T',
    peRatio: 0,
    beta: 2.85,
    week52High: 76200.00,
    week52Low: 34800.00,
    algoSignal: 'STRONG BUY',
    signalConfidence: 92,
    country: 'Global'
  },
  {
    symbol: 'CL.1',
    name: 'WTI Crude Oil Continuous',
    exchange: 'COMMODITY',
    sector: 'Energy Commodities',
    price: 71.85,
    change: 2.15,
    changePct: 3.08,
    open: 69.80,
    high: 72.40,
    low: 69.50,
    volume: '342K',
    marketCap: 'N/A',
    peRatio: 0,
    beta: 1.15,
    week52High: 87.67,
    week52Low: 65.27,
    algoSignal: 'STRONG BUY',
    signalConfidence: 93,
    country: 'Global'
  },
  {
    symbol: 'GC.1',
    name: 'Gold Futures Spot',
    exchange: 'COMMODITY',
    sector: 'Precious Metals & Safe Haven',
    price: 2748.60,
    change: 18.40,
    changePct: 0.67,
    open: 2731.00,
    high: 2755.20,
    low: 2728.50,
    volume: '189K',
    marketCap: 'N/A',
    peRatio: 0,
    beta: 0.12,
    week52High: 2790.10,
    week52Low: 1984.00,
    algoSignal: 'BUY',
    signalConfidence: 88,
    country: 'Global'
  }
];

// Currency exchange rates (populated from real fetched FX feed; unavailable until loaded)
export const INITIAL_FOREX: ForexPair[] = [
  { pair: 'EUR/USD', base: 'EUR', quote: 'USD', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'ECB policy path vs US Treasury yield differential.' },
  { pair: 'USD/JPY', base: 'USD', quote: 'JPY', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'BOJ policy normalization and US-Japan rate spread sensitivity.' },
  { pair: 'GBP/USD', base: 'GBP', quote: 'USD', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'BoE inflation trajectory and UK fiscal outlook.' },
  { pair: 'USD/CNY', base: 'USD', quote: 'CNY', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'PBOC daily fixing and cross-Pacific trade tariff exposure.' },
  { pair: 'AUD/USD', base: 'AUD', quote: 'USD', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'Industrial metals demand and RBA rate path.' },
  { pair: 'USD/CHF', base: 'USD', quote: 'CHF', rate: 0, change: 0, changePct: 0, bid: 0, ask: 0, high: 0, low: 0, hasRealQuote: false, dataStatus: 'UNAVAILABLE', impactNote: 'Swiss franc safe-haven liquidity flows.' }
];

// Rich Geopolitical Intelligence Country Database
export const GEOPOLITICAL_MAP_DATA: GeopoliticalCountry[] = [
  {
    id: 'usa',
    name: 'United States',
    code: 'USA',
    riskLevel: 'ELEVATED',
    riskScore: 78,
    headline: 'Federal Reserve Policy Path & Trade Tariff Overhauls',
    activeEvents: [
      'FOMC signals terminal policy rate recalibration amidst resilient labor data.',
      'Congressional committee drafts expanded outbound semiconductor investment controls.',
      'Treasury refunding announcement prompts yield curve steepening in 10Y benchmarks.'
    ],
    usMarketImpact: 'Direct macro catalyst: Yield shifts drive rotations from high-beta software into dividend value & mega-cap defense.',
    affectedSectors: ['Technology - Cloud & AI', 'Financials - Mega Banks', 'Fixed Income'],
    keyTickers: ['NVDA', 'SPY', 'QQQ', 'JPM', 'TLT'],
    advisedAction: 'BUY',
    primaryActionTarget: 'NVDA',
    tenYearYield: '4.38%',
    benchmarkIndex: 'S&P 500: 5,882.40',
    benchmarkChange: '+0.48%',
    currency: 'USD ($)',
    lat: 39.5,
    lon: -98.5
  },
  {
    id: 'taiwan',
    name: 'Taiwan (ROC)',
    code: 'TWN',
    riskLevel: 'CRITICAL',
    riskScore: 92,
    headline: 'Strait Naval Drills & Advanced 2nm Foundry Security Protocols',
    activeEvents: [
      'PLA Eastern Theater conducts synchronized amphibious readiness drills in Formosa Strait.',
      'Taiwan Executive Yuan tightens IP controls on GAAFET 2nm wafer fabrication patents.',
      'Global tech supply chains accelerate US-based Arizona foundry equipment install timelines.'
    ],
    usMarketImpact: 'Critical supply vulnerability: Disruptions in Hsinchu/Tainan fabs jeopardize 92% of global sub-5nm AI processors, directly impacting NVDA, AMD, and AAPL.',
    affectedSectors: ['Semiconductors', 'Consumer Hardware', 'Defense Technology'],
    keyTickers: ['TSM', 'NVDA', 'AMD', 'AAPL', 'LMT'],
    advisedAction: 'STRONG SHORT',
    primaryActionTarget: 'TSM',
    tenYearYield: '1.58%',
    benchmarkIndex: 'TAIEX: 23,124.60',
    benchmarkChange: '-1.42%',
    currency: 'TWD (NT$)',
    lat: 23.69,
    lon: 120.96
  },
  {
    id: 'china',
    name: 'China',
    code: 'CHN',
    riskLevel: 'CRITICAL',
    riskScore: 88,
    headline: 'Fiscal Stimulus Execution & Critical Mineral Export Restrictions',
    activeEvents: [
      'Ministry of Commerce imposes dual-use export permits on gallium, germanium, and antimony.',
      'State Council announces 10T RMB local debt swap package to stabilize municipal balance sheets.',
      'Central Bank cuts reserve requirement ratio (RRR) by 50 basis points to support liquidity.'
    ],
    usMarketImpact: 'Commodity inflation pressure on defense supply chains; mixed relief for US multinational revenues in consumer goods and enterprise cloud.',
    affectedSectors: ['Aerospace & Defense', 'Semiconductor Materials', 'E-Commerce'],
    keyTickers: ['BABA', 'FXI', 'LMT', 'ASML', 'TSLA'],
    advisedAction: 'SHORT',
    primaryActionTarget: 'BABA',
    tenYearYield: '2.12%',
    benchmarkIndex: 'CSI 300: 3,924.80',
    benchmarkChange: '-2.15%',
    currency: 'CNY (¥)',
    lat: 35.86,
    lon: 104.19
  },
  {
    id: 'middle_east',
    name: 'Saudi Arabia & Gulf',
    code: 'SAU',
    riskLevel: 'CRITICAL',
    riskScore: 89,
    headline: 'OPEC+ Output Extension & Hormuz Shipping Corridor Security',
    activeEvents: [
      'OPEC+ ministerial committee formalizes voluntary 2.2M bpd crude reduction rollover.',
      'Maritime drone harassment reports near Bab-el-Mandeb surge insurance premiums by 380%.',
      'Saudi Aramco increases official selling price (OSP) for Arab Light crude to Asian refiners.'
    ],
    usMarketImpact: 'Spike in WTI/Brent crude triggers energy sector earnings expansion and introduces headline CPI upside risk for Federal Reserve rate trajectories.',
    affectedSectors: ['Energy - Upstream E&P', 'Aviation & Logistics', 'Maritime Freight'],
    keyTickers: ['XOM', 'CVX', 'OXY', 'DAL', 'CL.1'],
    advisedAction: 'STRONG BUY',
    primaryActionTarget: 'XOM',
    tenYearYield: '4.85%',
    benchmarkIndex: 'TASI: 12,045.20',
    benchmarkChange: '+1.64%',
    currency: 'SAR (SR)',
    lat: 23.88,
    lon: 45.07
  },
  {
    id: 'russia_ukraine',
    name: 'Russia / Eastern Europe',
    code: 'RUS',
    riskLevel: 'CRITICAL',
    riskScore: 94,
    headline: 'Black Sea Infrastructure Strikes & European Energy Sanctions Tightening',
    activeEvents: [
      'Drone strikes target critical fuel depots and refinery distillation towers in western Russia.',
      'EU 15th sanction package enforces secondary sanctions on maritime shadow fleet oil tankers.',
      'NATO defense procurement consortium allocates $45B multi-year artillery and drone replenishment.'
    ],
    usMarketImpact: 'Structural tailwinds for US liquefied natural gas (LNG) exporters and primary US defense contractors; fertilizer and wheat futures spike.',
    affectedSectors: ['Aerospace & Defense', 'Liquefied Natural Gas (LNG)', 'Agricultural Chemicals'],
    keyTickers: ['LMT', 'RTX', 'NOC', 'LNG', 'CF'],
    advisedAction: 'STRONG BUY',
    primaryActionTarget: 'LMT',
    tenYearYield: '14.80%',
    benchmarkIndex: 'MOEX: 2,740.10',
    benchmarkChange: '-0.88%',
    currency: 'RUB (₽)',
    lat: 55.75,
    lon: 37.61
  },
  {
    id: 'japan',
    name: 'Japan',
    code: 'JPN',
    riskLevel: 'GUARDED',
    riskScore: 62,
    headline: 'Bank of Japan Rate Normalization & Yen Carry Trade Unwind',
    activeEvents: [
      'BOJ Governor Ueda signals openness to additional 25bps hike if wage transmission holds.',
      'Ministry of Finance monitors rapid USD/JPY swings past 154 for potential verbal intervention.',
      'Tokyo stock exchange corporate governance reforms drive record corporate share buybacks.'
    ],
    usMarketImpact: 'Yen appreciation prompts global hedge fund carry-trade liquidations; US tech mega-caps experience transient volatility liquidity downdrafts.',
    affectedSectors: ['Financials', 'Automotive Exporters', 'Global Tech Carry'],
    keyTickers: ['7203', '6758', 'EWJ', 'USD/JPY'],
    advisedAction: 'BUY',
    primaryActionTarget: '6758',
    tenYearYield: '0.94%',
    benchmarkIndex: 'Nikkei 225: 39,480.20',
    benchmarkChange: '+0.78%',
    currency: 'JPY (¥)',
    lat: 36.20,
    lon: 138.25
  },
  {
    id: 'germany',
    name: 'Germany & EU Hub',
    code: 'DEU',
    riskLevel: 'ELEVATED',
    riskScore: 71,
    headline: 'Industrial Manufacturing Contraction & Automotive Tariff Shock',
    activeEvents: [
      'German industrial production shrinks 2.5% MoM led by automotive and chemical slowdown.',
      'Volkswagen and BMW announce factory restructuring and capital expenditure cutbacks.',
      'European Central Bank delivers 25bps deposit facility rate cut to counter recession risks.'
    ],
    usMarketImpact: 'Euro depreciation lifts US export competitiveness; European capital flows pivot into dollar-denominated US equities and Treasuries.',
    affectedSectors: ['Automotive', 'Industrial Machinery', 'European Banks'],
    keyTickers: ['ASML', 'SAP', 'VGK', 'EUR/USD'],
    advisedAction: 'SHORT',
    primaryActionTarget: 'ASML',
    tenYearYield: '2.34%',
    benchmarkIndex: 'DAX 40: 19,410.60',
    benchmarkChange: '-0.65%',
    currency: 'EUR (€)',
    lat: 52.52,
    lon: 13.40
  },
  {
    id: 'israel',
    name: 'Israel & Levant',
    code: 'ISR',
    riskLevel: 'CRITICAL',
    riskScore: 91,
    headline: 'Regional Air Defense Deployments & Strategic Energy Facilities',
    activeEvents: [
      'Iron Dome and Arrow-3 ballistic defense systems maintain maximum alert status.',
      'Offshore Leviathan and Tamar natural gas platform security cordons tightened.',
      'Military reserve mobilizations sustain defense procurement contracts with US defense primes.'
    ],
    usMarketImpact: 'Persistent safe-haven bid for Gold and US Treasuries; boosts US aerospace & defense stocks (LMT, RTX, GD).',
    affectedSectors: ['Aerospace & Defense', 'Cybersecurity', 'Energy Commodities'],
    keyTickers: ['LMT', 'RTX', 'CRWD', 'GC.1'],
    advisedAction: 'STRONG BUY',
    primaryActionTarget: 'LMT',
    tenYearYield: '4.92%',
    benchmarkIndex: 'TA-125: 2,110.40',
    benchmarkChange: '-0.32%',
    currency: 'ILS (₪)',
    lat: 31.04,
    lon: 34.85
  },
  {
    id: 'south_korea',
    name: 'South Korea',
    code: 'KOR',
    riskLevel: 'ELEVATED',
    riskScore: 73,
    headline: 'HBM Memory Supercycle & Peninsula Security Posture',
    activeEvents: [
      'SK Hynix and Samsung ramp high-bandwidth memory (HBM3e) yields for next-gen AI clusters.',
      'Pyongyang conducts solid-fuel intercontinental ballistic missile test into East Sea.',
      'Government expands semiconductor cluster tax credits to $470B through 2047.'
    ],
    usMarketImpact: 'AI hardware supply chain validation; positive read-through for NVDA and data center capital expenditure budgets.',
    affectedSectors: ['Memory Semiconductors', 'Display Tech', 'Defense Hardware'],
    keyTickers: ['NVDA', 'MU', 'EWY'],
    advisedAction: 'BUY',
    primaryActionTarget: 'NVDA',
    tenYearYield: '3.08%',
    benchmarkIndex: 'KOSPI: 2,580.40',
    benchmarkChange: '+0.54%',
    currency: 'KRW (₩)',
    lat: 35.90,
    lon: 127.76
  },
  {
    id: 'brazil',
    name: 'Brazil & LatAm',
    code: 'BRA',
    riskLevel: 'GUARDED',
    riskScore: 58,
    headline: 'Agricultural Harvest Record & Petrobras Deepwater Capex',
    activeEvents: [
      'National agricultural agency projects record 322M ton grain harvest for export.',
      'Petrobras unveils $102B 5-year pre-salt exploration and carbon reduction investment plan.',
      'Central Bank Selic rate hike trajectory responds to domestic fiscal deficit concerns.'
    ],
    usMarketImpact: 'Agricultural commodity disinflation; competitive pressure on US soy and corn agribusiness (ADM, BG).',
    affectedSectors: ['Agribusiness', 'Offshore Energy', 'Materials & Mining'],
    keyTickers: ['VALE', 'PBR', 'EWZ'],
    advisedAction: 'BUY',
    primaryActionTarget: 'XOM',
    tenYearYield: '12.45%',
    benchmarkIndex: 'Ibovespa: 130,520.00',
    benchmarkChange: '+0.38%',
    currency: 'BRL (R$)',
    lat: -14.23,
    lon: -51.92
  }
];

// Seed Real-Time News Feeds
export const SEED_NEWS: NewsItem[] = [
  {
    id: 'news-1',
    headline: 'Taiwan Strait Navigational Exclusion Zone Declared Amid Live-Fire Exercises',
    summary: 'Maritime safety administration issues sudden 72-hour exclusion zone encompassing key commercial shipping corridors west of Kaohsiung. Taiwanese defense ministry confirms tracking 48 military aircraft and 9 naval vessels.',
    source: 'Bloomberg Terminal Wire',
    timestamp: '00:04:12 EST',
    minutesAgo: 3,
    urgency: 'BREAKING',
    impact: 'CRITICAL',
    impactScore: 96,
    volatilityScore: 95,
    primarySector: 'Technology - Semiconductors',
    affectedTickers: [
      {
        symbol: 'TSM',
        name: 'Taiwan Semiconductor Mfg.',
        sector: 'Semiconductors',
        exchange: 'NYSE',
        action: 'STRONG SHORT',
        confidence: 96,
        targetPriceDelta: -11.4,
        currentPrice: 198.50,
        rationale: 'Physical transit disruptions threaten just-in-time wafer packaging deliveries to global assembly hubs.'
      },
      {
        symbol: 'NVDA',
        name: 'NVIDIA Corporation',
        sector: 'Technology - AI',
        exchange: 'NASDAQ',
        action: 'SHORT',
        confidence: 88,
        targetPriceDelta: -5.8,
        currentPrice: 138.25,
        rationale: 'Heavy single-source fab dependency on TSMC 4N packaging creates acute short-term supply vulnerability.'
      },
      {
        symbol: 'LMT',
        name: 'Lockheed Martin',
        sector: 'Aerospace & Defense',
        exchange: 'NYSE',
        action: 'STRONG BUY',
        confidence: 94,
        targetPriceDelta: +8.2,
        currentPrice: 568.20,
        rationale: 'Immediate surge in Indo-Pacific foreign military sales (FMS) allocations for Harpoon and Patriot missile systems.'
      }
    ],
    primaryAction: 'STRONG SHORT',
    targetSymbol: 'TSM',
    region: 'ASIA',
    countryCode: 'TWN',
    sentimentScore: -0.85,
    vixCorrelation: 0.82,
    liquidityImpact: 'VERY_HIGH',
    recommendedHorizon: 'Intraday (0-4h)',
    stopLossPct: 3.4
  },
  {
    id: 'news-2',
    headline: 'OPEC+ Surprise 1.5M BPD Production Cut Ratified for Q1 Delivery Deficit',
    summary: 'Energy ministers conclude emergency virtual session voting unanimously to restrict output by additional 1.5 million barrels daily. WTI crude immediately spikes above $72 with algorithmic momentum buying triggered across NYMEX.',
    source: 'Dow Jones Energy Feed',
    timestamp: '00:01:45 EST',
    minutesAgo: 6,
    urgency: 'URGENT',
    impact: 'HIGH',
    impactScore: 89,
    volatilityScore: 91,
    primarySector: 'Energy - Crude Oil',
    affectedTickers: [
      {
        symbol: 'XOM',
        name: 'Exxon Mobil Corp.',
        sector: 'Energy - Oil & Gas',
        exchange: 'NYSE',
        action: 'STRONG BUY',
        confidence: 93,
        targetPriceDelta: +6.5,
        currentPrice: 119.60,
        rationale: 'Direct operating margin expansion on unhedged Permian crude production volume.'
      },
      {
        symbol: 'CVX',
        name: 'Chevron Corporation',
        sector: 'Energy - Oil & Gas',
        exchange: 'NYSE',
        action: 'BUY',
        confidence: 90,
        targetPriceDelta: +5.2,
        currentPrice: 154.20,
        rationale: 'High sensitivity to cash flow yield per $10 change in crude benchmark prices.'
      },
      {
        symbol: 'DAL',
        name: 'Delta Air Lines',
        sector: 'Consumer Discretionary - Aviation',
        exchange: 'NYSE',
        action: 'SHORT',
        confidence: 84,
        targetPriceDelta: -4.8,
        currentPrice: 56.40,
        rationale: 'Jet fuel crack spreads expand rapidly, compressing airline operating margins.'
      }
    ],
    primaryAction: 'STRONG BUY',
    targetSymbol: 'XOM',
    region: 'MIDDLE_EAST',
    countryCode: 'SAU',
    sentimentScore: 0.72,
    vixCorrelation: 0.45,
    liquidityImpact: 'HIGH',
    recommendedHorizon: '1-2 Days',
    stopLossPct: 2.8
  },
  {
    id: 'news-3',
    headline: 'Federal Reserve Chair Comments Signal Zero Rate Cuts if Sticky Services CPI Persists',
    summary: 'Speaking at macroeconomic policy summit, remarks emphasize that disinflation momentum has stalled in shelter and core services. 2-Year US Treasury yields spike 14 basis points to 4.28% as traders eliminate December easing odds.',
    source: 'Reuters Macro Live',
    timestamp: '23:54:20 EST',
    minutesAgo: 13,
    urgency: 'URGENT',
    impact: 'HIGH',
    impactScore: 86,
    volatilityScore: 87,
    primarySector: 'Macro - Monetary Policy',
    affectedTickers: [
      {
        symbol: 'QQQ',
        name: 'Invesco QQQ (NASDAQ 100)',
        sector: 'Technology - High Multiple',
        exchange: 'NASDAQ',
        action: 'SHORT',
        confidence: 86,
        targetPriceDelta: -3.8,
        currentPrice: 504.60,
        rationale: 'Higher discount rates directly compress price-to-earnings multiples on growth equities.'
      },
      {
        symbol: 'JPM',
        name: 'JPMorgan Chase & Co.',
        sector: 'Financials - Mega Bank',
        exchange: 'NYSE',
        action: 'BUY',
        confidence: 81,
        targetPriceDelta: +3.2,
        currentPrice: 224.50,
        rationale: 'Prolonged higher-for-longer regime supports net interest margin (NIM) yields.'
      }
    ],
    primaryAction: 'SHORT',
    targetSymbol: 'QQQ',
    region: 'US',
    countryCode: 'USA',
    sentimentScore: -0.62,
    vixCorrelation: 0.76,
    liquidityImpact: 'HIGH',
    recommendedHorizon: '1-2 Days',
    stopLossPct: 2.4
  },
  {
    id: 'news-4',
    headline: 'NVIDIA Announces Next-Gen Optical Interconnect Architecture with 4x Bandwidth',
    summary: 'Company reveals co-packaged optics (CPO) quantum interconnect for ultra-scale datacenters, eliminating silicon photonics thermal bottlenecks. Cloud hyperscalers including Microsoft and Google place advance volume commitments.',
    source: 'Bloomberg Tech Direct',
    timestamp: '23:42:10 EST',
    minutesAgo: 25,
    urgency: 'STANDARD',
    impact: 'HIGH',
    impactScore: 82,
    volatilityScore: 84,
    primarySector: 'Artificial Intelligence & Cloud',
    affectedTickers: [
      {
        symbol: 'NVDA',
        name: 'NVIDIA Corporation',
        sector: 'AI Hardware',
        exchange: 'NASDAQ',
        action: 'STRONG BUY',
        confidence: 95,
        targetPriceDelta: +7.8,
        currentPrice: 138.25,
        rationale: 'Widening architectural moat against custom ASIC competition; validates $50B datacenter runway.'
      },
      {
        symbol: 'MSFT',
        name: 'Microsoft Corporation',
        sector: 'Cloud Enterprise',
        exchange: 'NASDAQ',
        action: 'BUY',
        confidence: 85,
        targetPriceDelta: +3.6,
        currentPrice: 428.90,
        rationale: 'Primary deployment partner for Azure AI clusters, driving enterprise monetization.'
      }
    ],
    primaryAction: 'STRONG BUY',
    targetSymbol: 'NVDA',
    region: 'US',
    countryCode: 'USA',
    sentimentScore: 0.88,
    vixCorrelation: -0.35,
    liquidityImpact: 'HIGH',
    recommendedHorizon: 'Swing (1-2 Weeks)',
    stopLossPct: 2.5
  },
  {
    id: 'news-5',
    headline: 'European Commission Proposes Retaliatory Tariffs on US Tech Cloud & Electric Vehicles',
    summary: 'Draft legislation in Brussels proposes a 15% digital services equalization levy alongside tariff audits for autonomous vehicle imports. US Trade Representative issues immediate statement warning of reciprocal counter-measures.',
    source: 'Financial Times Alert',
    timestamp: '23:28:40 EST',
    minutesAgo: 39,
    urgency: 'STANDARD',
    impact: 'MEDIUM',
    impactScore: 68,
    volatilityScore: 72,
    primarySector: 'Global Trade & Automotive',
    affectedTickers: [
      {
        symbol: 'TSLA',
        name: 'Tesla Inc.',
        sector: 'Automotive & Clean Tech',
        exchange: 'NASDAQ',
        action: 'SHORT',
        confidence: 82,
        targetPriceDelta: -4.5,
        currentPrice: 268.80,
        rationale: 'European Gigafactory export margins impacted by trade friction and retaliatory tit-for-tat tariffs.'
      },
      {
        symbol: 'GOOGL',
        name: 'Alphabet Inc.',
        sector: 'Technology - Advertising & Cloud',
        exchange: 'NASDAQ',
        action: 'SHORT',
        confidence: 76,
        targetPriceDelta: -2.9,
        currentPrice: 178.90,
        rationale: 'Digital services levy acts as direct excise drag on EU advertising revenues.'
      }
    ],
    primaryAction: 'SHORT',
    targetSymbol: 'TSLA',
    region: 'EUROPE',
    countryCode: 'DEU',
    sentimentScore: -0.58,
    vixCorrelation: 0.42,
    liquidityImpact: 'MODERATE',
    recommendedHorizon: '1-2 Days',
    stopLossPct: 2.6
  },
  {
    id: 'news-6',
    headline: 'Bank of Japan Signals Possible Emergency Rate Hike to Defend Rapid Yen Slide Past 154',
    summary: 'Governor Kazuo Ueda calls unscheduled meeting with Ministry of Finance officials as currency depreciates rapidly. Currency options price in 68% probability of surprise 25bps rate hike before year end.',
    source: 'Nikkei Financial Wire',
    timestamp: '23:14:05 EST',
    minutesAgo: 53,
    urgency: 'STANDARD',
    impact: 'MEDIUM',
    impactScore: 65,
    volatilityScore: 70,
    primarySector: 'Asian Markets - Foreign Exchange',
    affectedTickers: [
      {
        symbol: 'USD/JPY',
        name: 'US Dollar vs Japanese Yen',
        sector: 'Forex Pair',
        exchange: 'FOREX',
        action: 'STRONG SHORT',
        confidence: 89,
        targetPriceDelta: -3.2,
        currentPrice: 153.48,
        rationale: 'Intervention threats and tightening policy yield spread collapse drive violent yen rebound.'
      },
      {
        symbol: '7203',
        name: 'Toyota Motor Corp.',
        sector: 'Automotive Exporters',
        exchange: 'TYO',
        action: 'SHORT',
        confidence: 78,
        targetPriceDelta: -3.5,
        currentPrice: 2680.00,
        rationale: 'Yen strengthening reduces repatriated foreign earnings windfall for Japanese automakers.'
      }
    ],
    primaryAction: 'SHORT',
    targetSymbol: '7203',
    region: 'ASIA',
    countryCode: 'JPN',
    sentimentScore: -0.42,
    vixCorrelation: 0.52,
    liquidityImpact: 'HIGH',
    recommendedHorizon: '1-2 Days',
    stopLossPct: 2.2
  }
];

// Historical candles are fetched exclusively from /api/market/candles (real market data).

/**
 * Play terminal sound alert using Web Audio API (no external asset dependencies)
 */
export function playTerminalAlertSound(type: 'warning' | 'critical' | 'tick' = 'warning') {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (type === 'critical') {
      // Dual-tone urgent alert (high-low)
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(880, ctx.currentTime); // A5
      osc1.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12); // E5
      osc2.frequency.setValueAtTime(440, ctx.currentTime);

      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + 0.35);
      osc2.stop(ctx.currentTime + 0.35);
    } else if (type === 'warning') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else {
      // Minimal tick
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, ctx.currentTime);
      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    }
  } catch {
    // Ignore audio context user interaction blocks
  }
}
