/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { INITIAL_STOCKS } from './marketData';

export type UniverseExchange =
  | 'NASDAQ'
  | 'NYSE'
  | 'TYO'
  | 'HKEX'
  | 'EURONEXT'
  | 'COMMODITY'
  | 'CRYPTO';

export type MarketUniverseFilter =
  | 'ALL'
  | 'S&P 500'
  | 'NASDAQ'
  | 'NYSE'
  | 'TYO'
  | 'HKEX'
  | 'COMMODITY'
  | 'CRYPTO';

export type CanonicalSector =
  | 'Technology & Semiconductors'
  | 'Energy & Commodities'
  | 'Automobiles & EVs'
  | 'Financials & Banking'
  | 'Industrials & Defense'
  | 'Consumer & Retail'
  | 'Healthcare'
  | 'Global / Macro';

export const CANONICAL_SECTORS: readonly CanonicalSector[] = [
  'Technology & Semiconductors',
  'Energy & Commodities',
  'Automobiles & EVs',
  'Financials & Banking',
  'Industrials & Defense',
  'Consumer & Retail',
  'Healthcare',
  'Global / Macro',
] as const;

export interface UniverseSymbolMeta {
  symbol: string;
  name: string;
  exchange: UniverseExchange;
  secondaryExchange?: UniverseExchange;
  sector: CanonicalSector;
  subSector?: string;
  isSp500: boolean;
  country: string;
}

type CompactEntry = readonly [
  symbol: string,
  name: string,
  exchange: 'NASDAQ' | 'NYSE',
  sector: string
];

// Curated S&P 500 Constituents across all 11 GICS sectors with primary listing exchange (NASDAQ / NYSE)
const SP500_CONSTITUENTS: CompactEntry[] = [
  // Information Technology
  ['AAPL', 'Apple Inc.', 'NASDAQ', 'Information Technology'],
  ['MSFT', 'Microsoft Corporation', 'NASDAQ', 'Information Technology'],
  ['NVDA', 'NVIDIA Corporation', 'NASDAQ', 'Information Technology'],
  ['AVGO', 'Broadcom Inc.', 'NASDAQ', 'Information Technology'],
  ['ORCL', 'Oracle Corporation', 'NYSE', 'Information Technology'],
  ['CRM', 'Salesforce Inc.', 'NYSE', 'Information Technology'],
  ['ADBE', 'Adobe Inc.', 'NASDAQ', 'Information Technology'],
  ['AMD', 'Advanced Micro Devices Inc.', 'NASDAQ', 'Information Technology'],
  ['CSCO', 'Cisco Systems Inc.', 'NASDAQ', 'Information Technology'],
  ['ACN', 'Accenture plc', 'NYSE', 'Information Technology'],
  ['INTU', 'Intuit Inc.', 'NASDAQ', 'Information Technology'],
  ['QCOM', 'QUALCOMM Incorporated', 'NASDAQ', 'Information Technology'],
  ['TXN', 'Texas Instruments Incorporated', 'NASDAQ', 'Information Technology'],
  ['IBM', 'International Business Machines', 'NYSE', 'Information Technology'],
  ['NOW', 'ServiceNow Inc.', 'NYSE', 'Information Technology'],
  ['AMAT', 'Applied Materials Inc.', 'NASDAQ', 'Information Technology'],
  ['MU', 'Micron Technology Inc.', 'NASDAQ', 'Information Technology'],
  ['LRCX', 'Lam Research Corporation', 'NASDAQ', 'Information Technology'],
  ['ADI', 'Analog Devices Inc.', 'NASDAQ', 'Information Technology'],
  ['KLAC', 'KLA Corporation', 'NASDAQ', 'Information Technology'],
  ['PANW', 'Palo Alto Networks Inc.', 'NASDAQ', 'Information Technology'],
  ['CRWD', 'CrowdStrike Holdings Inc.', 'NASDAQ', 'Information Technology'],
  ['PLTR', 'Palantir Technologies Inc.', 'NASDAQ', 'Information Technology'],
  ['SNPS', 'Synopsys Inc.', 'NASDAQ', 'Information Technology'],
  ['CDNS', 'Cadence Design Systems Inc.', 'NASDAQ', 'Information Technology'],
  ['APH', 'Amphenol Corporation', 'NYSE', 'Information Technology'],
  ['MSI', 'Motorola Solutions Inc.', 'NYSE', 'Information Technology'],
  ['INTC', 'Intel Corporation', 'NASDAQ', 'Information Technology'],
  ['ADSK', 'Autodesk Inc.', 'NASDAQ', 'Information Technology'],
  ['FTNT', 'Fortinet Inc.', 'NASDAQ', 'Information Technology'],
  ['NXPI', 'NXP Semiconductors N.V.', 'NASDAQ', 'Information Technology'],
  ['ROP', 'Roper Technologies Inc.', 'NASDAQ', 'Information Technology'],
  ['ANET', 'Arista Networks Inc.', 'NYSE', 'Information Technology'],
  ['DELL', 'Dell Technologies Inc.', 'NYSE', 'Information Technology'],
  ['MPWR', 'Monolithic Power Systems Inc.', 'NASDAQ', 'Information Technology'],
  ['FICO', 'Fair Isaac Corporation', 'NYSE', 'Information Technology'],
  ['CTSH', 'Cognizant Technology Solutions', 'NASDAQ', 'Information Technology'],
  ['IT', 'Gartner Inc.', 'NYSE', 'Information Technology'],
  ['GLW', 'Corning Incorporated', 'NYSE', 'Information Technology'],
  ['HPQ', 'HP Inc.', 'NYSE', 'Information Technology'],
  ['HPE', 'Hewlett Packard Enterprise', 'NYSE', 'Information Technology'],
  ['MCHP', 'Microchip Technology Inc.', 'NASDAQ', 'Information Technology'],
  ['ON', 'ON Semiconductor Corporation', 'NASDAQ', 'Information Technology'],
  ['KEYS', 'Keysight Technologies Inc.', 'NYSE', 'Information Technology'],
  ['CDW', 'CDW Corporation', 'NASDAQ', 'Information Technology'],
  ['TYL', 'Tyler Technologies Inc.', 'NYSE', 'Information Technology'],
  ['NTAP', 'NetApp Inc.', 'NASDAQ', 'Information Technology'],
  ['WDC', 'Western Digital Corporation', 'NASDAQ', 'Information Technology'],
  ['STX', 'Seagate Technology Holdings', 'NASDAQ', 'Information Technology'],
  ['SMCI', 'Super Micro Computer Inc.', 'NASDAQ', 'Information Technology'],
  ['FSLR', 'First Solar Inc.', 'NASDAQ', 'Information Technology'],
  ['TER', 'Teradyne Inc.', 'NASDAQ', 'Information Technology'],
  ['ZBRA', 'Zebra Technologies Corporation', 'NASDAQ', 'Information Technology'],
  ['TRMB', 'Trimble Inc.', 'NASDAQ', 'Information Technology'],
  ['AKAM', 'Akamai Technologies Inc.', 'NASDAQ', 'Information Technology'],
  ['VRSN', 'VeriSign Inc.', 'NASDAQ', 'Information Technology'],
  ['PTC', 'PTC Inc.', 'NASDAQ', 'Information Technology'],
  ['ANSS', 'ANSYS Inc.', 'NASDAQ', 'Information Technology'],
  ['GDDY', 'GoDaddy Inc.', 'NYSE', 'Information Technology'],
  ['GEN', 'Gen Digital Inc.', 'NASDAQ', 'Information Technology'],
  ['SWKS', 'Skyworks Solutions Inc.', 'NASDAQ', 'Information Technology'],
  ['JNPR', 'Juniper Networks Inc.', 'NYSE', 'Information Technology'],
  ['EPAM', 'EPAM Systems Inc.', 'NYSE', 'Information Technology'],
  ['ENPH', 'Enphase Energy Inc.', 'NASDAQ', 'Information Technology'],
  ['FFIV', 'F5 Inc.', 'NASDAQ', 'Information Technology'],
  ['JBL', 'Jabil Inc.', 'NYSE', 'Information Technology'],
  ['TDY', 'Teledyne Technologies Inc.', 'NYSE', 'Information Technology'],
  ['TEL', 'TE Connectivity plc', 'NYSE', 'Information Technology'],

  // Communication Services
  ['GOOGL', 'Alphabet Inc. (Class A)', 'NASDAQ', 'Communication Services'],
  ['GOOG', 'Alphabet Inc. (Class C)', 'NASDAQ', 'Communication Services'],
  ['META', 'Meta Platforms Inc.', 'NASDAQ', 'Communication Services'],
  ['NFLX', 'Netflix Inc.', 'NASDAQ', 'Communication Services'],
  ['TMUS', 'T-Mobile US Inc.', 'NASDAQ', 'Communication Services'],
  ['DIS', 'The Walt Disney Company', 'NYSE', 'Communication Services'],
  ['VZ', 'Verizon Communications Inc.', 'NYSE', 'Communication Services'],
  ['CMCSA', 'Comcast Corporation', 'NASDAQ', 'Communication Services'],
  ['T', 'AT&T Inc.', 'NYSE', 'Communication Services'],
  ['CHTR', 'Charter Communications Inc.', 'NASDAQ', 'Communication Services'],
  ['EA', 'Electronic Arts Inc.', 'NASDAQ', 'Communication Services'],
  ['TTWO', 'Take-Two Interactive Software', 'NASDAQ', 'Communication Services'],
  ['WBD', 'Warner Bros. Discovery Inc.', 'NASDAQ', 'Communication Services'],
  ['OMC', 'Omnicom Group Inc.', 'NYSE', 'Communication Services'],
  ['IPG', 'Interpublic Group of Companies', 'NYSE', 'Communication Services'],
  ['LYV', 'Live Nation Entertainment Inc.', 'NYSE', 'Communication Services'],
  ['FOXA', 'Fox Corporation (Class A)', 'NASDAQ', 'Communication Services'],
  ['FOX', 'Fox Corporation (Class B)', 'NASDAQ', 'Communication Services'],
  ['NWSA', 'News Corporation (Class A)', 'NASDAQ', 'Communication Services'],
  ['MTCH', 'Match Group Inc.', 'NASDAQ', 'Communication Services'],
  ['PARA', 'Paramount Global', 'NASDAQ', 'Communication Services'],

  // Consumer Discretionary
  ['AMZN', 'Amazon.com Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['TSLA', 'Tesla Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['HD', 'The Home Depot Inc.', 'NYSE', 'Consumer Discretionary'],
  ['MCD', "McDonald's Corporation", 'NYSE', 'Consumer Discretionary'],
  ['LOW', "Lowe's Companies Inc.", 'NYSE', 'Consumer Discretionary'],
  ['BKNG', 'Booking Holdings Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['TJX', 'The TJX Companies Inc.', 'NYSE', 'Consumer Discretionary'],
  ['SBUX', 'Starbucks Corporation', 'NASDAQ', 'Consumer Discretionary'],
  ['NKE', 'NIKE Inc.', 'NYSE', 'Consumer Discretionary'],
  ['CMG', 'Chipotle Mexican Grill Inc.', 'NYSE', 'Consumer Discretionary'],
  ['MAR', 'Marriott International Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['HLT', 'Hilton Worldwide Holdings Inc.', 'NYSE', 'Consumer Discretionary'],
  ['ABNB', 'Airbnb Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['ORLY', "O'Reilly Automotive Inc.", 'NASDAQ', 'Consumer Discretionary'],
  ['AZO', 'AutoZone Inc.', 'NYSE', 'Consumer Discretionary'],
  ['ROST', 'Ross Stores Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['GM', 'General Motors Company', 'NYSE', 'Consumer Discretionary'],
  ['F', 'Ford Motor Company', 'NYSE', 'Consumer Discretionary'],
  ['RCL', 'Royal Caribbean Cruises Ltd.', 'NYSE', 'Consumer Discretionary'],
  ['CCL', 'Carnival Corporation', 'NYSE', 'Consumer Discretionary'],
  ['NCLH', 'Norwegian Cruise Line Holdings', 'NYSE', 'Consumer Discretionary'],
  ['DHI', 'D.R. Horton Inc.', 'NYSE', 'Consumer Discretionary'],
  ['LEN', 'Lennar Corporation', 'NYSE', 'Consumer Discretionary'],
  ['PHM', 'PulteGroup Inc.', 'NYSE', 'Consumer Discretionary'],
  ['NVR', 'NVR Inc.', 'NYSE', 'Consumer Discretionary'],
  ['YUM', 'Yum! Brands Inc.', 'NYSE', 'Consumer Discretionary'],
  ['DRI', 'Darden Restaurants Inc.', 'NYSE', 'Consumer Discretionary'],
  ['DPZ', "Domino's Pizza Inc.", 'NASDAQ', 'Consumer Discretionary'],
  ['TSCO', 'Tractor Supply Company', 'NASDAQ', 'Consumer Discretionary'],
  ['ULTA', 'Ulta Beauty Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['LVS', 'Las Vegas Sands Corp.', 'NYSE', 'Consumer Discretionary'],
  ['WYNN', 'Wynn Resorts Limited', 'NASDAQ', 'Consumer Discretionary'],
  ['MGM', 'MGM Resorts International', 'NYSE', 'Consumer Discretionary'],
  ['CZR', 'Caesars Entertainment Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['EXPE', 'Expedia Group Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['EBAY', 'eBay Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['ETSY', 'Etsy Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['DECK', 'Deckers Outdoor Corporation', 'NYSE', 'Consumer Discretionary'],
  ['LULU', 'Lululemon Athletica Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['TPR', 'Tapestry Inc.', 'NYSE', 'Consumer Discretionary'],
  ['RL', 'Ralph Lauren Corporation', 'NYSE', 'Consumer Discretionary'],
  ['BBY', 'Best Buy Co. Inc.', 'NYSE', 'Consumer Discretionary'],
  ['GPC', 'Genuine Parts Company', 'NYSE', 'Consumer Discretionary'],
  ['GRMN', 'Garmin Ltd.', 'NYSE', 'Consumer Discretionary'],
  ['POOL', 'Pool Corporation', 'NASDAQ', 'Consumer Discretionary'],
  ['LKQ', 'LKQ Corporation', 'NASDAQ', 'Consumer Discretionary'],
  ['KMX', 'CarMax Inc.', 'NYSE', 'Consumer Discretionary'],
  ['BWA', 'BorgWarner Inc.', 'NYSE', 'Consumer Discretionary'],
  ['APTV', 'Aptiv PLC', 'NYSE', 'Consumer Discretionary'],
  ['MHK', 'Mohawk Industries Inc.', 'NYSE', 'Consumer Discretionary'],
  ['HAS', 'Hasbro Inc.', 'NASDAQ', 'Consumer Discretionary'],
  ['DASH', 'DoorDash Inc.', 'NASDAQ', 'Consumer Discretionary'],

  // Consumer Staples
  ['WMT', 'Walmart Inc.', 'NYSE', 'Consumer Staples'],
  ['COST', 'Costco Wholesale Corporation', 'NASDAQ', 'Consumer Staples'],
  ['PG', 'Procter & Gamble Company', 'NYSE', 'Consumer Staples'],
  ['KO', 'The Coca-Cola Company', 'NYSE', 'Consumer Staples'],
  ['PEP', 'PepsiCo Inc.', 'NASDAQ', 'Consumer Staples'],
  ['PM', 'Philip Morris International', 'NYSE', 'Consumer Staples'],
  ['MO', 'Altria Group Inc.', 'NYSE', 'Consumer Staples'],
  ['MDLZ', 'Mondelez International Inc.', 'NASDAQ', 'Consumer Staples'],
  ['CL', 'Colgate-Palmolive Company', 'NYSE', 'Consumer Staples'],
  ['TGT', 'Target Corporation', 'NYSE', 'Consumer Staples'],
  ['KR', 'The Kroger Co.', 'NYSE', 'Consumer Staples'],
  ['SYY', 'Sysco Corporation', 'NYSE', 'Consumer Staples'],
  ['KMB', 'Kimberly-Clark Corporation', 'NASDAQ', 'Consumer Staples'],
  ['GIS', 'General Mills Inc.', 'NYSE', 'Consumer Staples'],
  ['KHC', 'The Kraft Heinz Company', 'NASDAQ', 'Consumer Staples'],
  ['HSY', 'The Hershey Company', 'NYSE', 'Consumer Staples'],
  ['STZ', 'Constellation Brands Inc.', 'NYSE', 'Consumer Staples'],
  ['KDP', 'Keurig Dr Pepper Inc.', 'NASDAQ', 'Consumer Staples'],
  ['MNST', 'Monster Beverage Corporation', 'NASDAQ', 'Consumer Staples'],
  ['EL', 'The Estee Lauder Companies', 'NYSE', 'Consumer Staples'],
  ['ADM', 'Archer-Daniels-Midland Co.', 'NYSE', 'Consumer Staples'],
  ['BG', 'Bunge Global SA', 'NYSE', 'Consumer Staples'],
  ['TSN', 'Tyson Foods Inc.', 'NYSE', 'Consumer Staples'],
  ['CAG', 'Conagra Brands Inc.', 'NYSE', 'Consumer Staples'],
  ['CPB', "The Campbell's Company", 'NASDAQ', 'Consumer Staples'],
  ['K', 'Kellanova', 'NYSE', 'Consumer Staples'],
  ['SJM', 'The J. M. Smucker Company', 'NYSE', 'Consumer Staples'],
  ['HRL', 'Hormel Foods Corporation', 'NYSE', 'Consumer Staples'],
  ['MKC', 'McCormick & Company Inc.', 'NYSE', 'Consumer Staples'],
  ['CHD', 'Church & Dwight Co. Inc.', 'NYSE', 'Consumer Staples'],
  ['CLX', 'The Clorox Company', 'NYSE', 'Consumer Staples'],
  ['DG', 'Dollar General Corporation', 'NYSE', 'Consumer Staples'],
  ['DLTR', 'Dollar Tree Inc.', 'NASDAQ', 'Consumer Staples'],
  ['TAP', 'Molson Coors Beverage Company', 'NYSE', 'Consumer Staples'],
  ['BF.B', 'Brown-Forman Corporation', 'NYSE', 'Consumer Staples'],
  ['KVUE', 'Kenvue Inc.', 'NYSE', 'Consumer Staples'],
  ['LW', 'Lamb Weston Holdings Inc.', 'NYSE', 'Consumer Staples'],
  ['WBA', 'Walgreens Boots Alliance Inc.', 'NASDAQ', 'Consumer Staples'],

  // Financials
  ['BRK.B', 'Berkshire Hathaway Inc. (Class B)', 'NYSE', 'Financials'],
  ['JPM', 'JPMorgan Chase & Co.', 'NYSE', 'Financials'],
  ['V', 'Visa Inc.', 'NYSE', 'Financials'],
  ['MA', 'Mastercard Incorporated', 'NYSE', 'Financials'],
  ['BAC', 'Bank of America Corporation', 'NYSE', 'Financials'],
  ['WFC', 'Wells Fargo & Company', 'NYSE', 'Financials'],
  ['GS', 'The Goldman Sachs Group Inc.', 'NYSE', 'Financials'],
  ['MS', 'Morgan Stanley', 'NYSE', 'Financials'],
  ['BLK', 'BlackRock Inc.', 'NYSE', 'Financials'],
  ['SPGI', 'S&P Global Inc.', 'NYSE', 'Financials'],
  ['C', 'Citigroup Inc.', 'NYSE', 'Financials'],
  ['AXP', 'American Express Company', 'NYSE', 'Financials'],
  ['BX', 'Blackstone Inc.', 'NYSE', 'Financials'],
  ['KKR', 'KKR & Co. Inc.', 'NYSE', 'Financials'],
  ['SCHW', 'The Charles Schwab Corp.', 'NYSE', 'Financials'],
  ['PGR', 'The Progressive Corporation', 'NYSE', 'Financials'],
  ['CB', 'Chubb Limited', 'NYSE', 'Financials'],
  ['MMC', 'Marsh & McLennan Companies', 'NYSE', 'Financials'],
  ['ICE', 'Intercontinental Exchange', 'NYSE', 'Financials'],
  ['CME', 'CME Group Inc.', 'NASDAQ', 'Financials'],
  ['MCO', "Moody's Corporation", 'NYSE', 'Financials'],
  ['PYPL', 'PayPal Holdings Inc.', 'NASDAQ', 'Financials'],
  ['FI', 'Fiserv Inc.', 'NYSE', 'Financials'],
  ['FIS', 'Fidelity National Information', 'NYSE', 'Financials'],
  ['USB', 'U.S. Bancorp', 'NYSE', 'Financials'],
  ['PNC', 'PNC Financial Services Group', 'NYSE', 'Financials'],
  ['TFC', 'Truist Financial Corporation', 'NYSE', 'Financials'],
  ['COF', 'Capital One Financial Corp.', 'NYSE', 'Financials'],
  ['AON', 'Aon plc', 'NYSE', 'Financials'],
  ['AJG', 'Arthur J. Gallagher & Co.', 'NYSE', 'Financials'],
  ['TRV', 'The Travelers Companies Inc.', 'NYSE', 'Financials'],
  ['ALL', 'The Allstate Corporation', 'NYSE', 'Financials'],
  ['AFL', 'Aflac Incorporated', 'NYSE', 'Financials'],
  ['MET', 'MetLife Inc.', 'NYSE', 'Financials'],
  ['PRU', 'Prudential Financial Inc.', 'NYSE', 'Financials'],
  ['AIG', 'American International Group', 'NYSE', 'Financials'],
  ['BK', 'Bank of New York Mellon', 'NYSE', 'Financials'],
  ['STT', 'State Street Corporation', 'NYSE', 'Financials'],
  ['TROW', 'T. Rowe Price Group Inc.', 'NASDAQ', 'Financials'],
  ['AMP', 'Ameriprise Financial Inc.', 'NYSE', 'Financials'],
  ['MSCI', 'MSCI Inc.', 'NYSE', 'Financials'],
  ['NDAQ', 'Nasdaq Inc.', 'NASDAQ', 'Financials'],
  ['CBOE', 'Cboe Global Markets Inc.', 'NYSE', 'Financials'],
  ['DFS', 'Discover Financial Services', 'NYSE', 'Financials'],
  ['SYF', 'Synchrony Financial', 'NYSE', 'Financials'],
  ['FITB', 'Fifth Third Bancorp', 'NASDAQ', 'Financials'],
  ['HBAN', 'Huntington Bancshares Inc.', 'NASDAQ', 'Financials'],
  ['RF', 'Regions Financial Corporation', 'NYSE', 'Financials'],
  ['KEY', 'KeyCorp', 'NYSE', 'Financials'],
  ['CFG', 'Citizens Financial Group Inc.', 'NYSE', 'Financials'],
  ['MTB', 'M&T Bank Corporation', 'NYSE', 'Financials'],
  ['NTRS', 'Northern Trust Corporation', 'NASDAQ', 'Financials'],
  ['PFG', 'Principal Financial Group', 'NASDAQ', 'Financials'],
  ['RJF', 'Raymond James Financial Inc.', 'NYSE', 'Financials'],
  ['HIG', 'The Hartford Financial Services', 'NYSE', 'Financials'],
  ['CINF', 'Cincinnati Financial Corp.', 'NASDAQ', 'Financials'],
  ['L', 'Loews Corporation', 'NYSE', 'Financials'],
  ['GL', 'Globe Life Inc.', 'NYSE', 'Financials'],
  ['ACGL', 'Arch Capital Group Ltd.', 'NASDAQ', 'Financials'],
  ['BRO', 'Brown & Brown Inc.', 'NYSE', 'Financials'],
  ['WRB', 'W. R. Berkley Corporation', 'NYSE', 'Financials'],
  ['EG', 'Everest Group Ltd.', 'NYSE', 'Financials'],
  ['AIZ', 'Assurant Inc.', 'NYSE', 'Financials'],
  ['IVZ', 'Invesco Ltd.', 'NYSE', 'Financials'],
  ['BEN', 'Franklin Resources Inc.', 'NYSE', 'Financials'],
  ['MKTX', 'MarketAxess Holdings Inc.', 'NASDAQ', 'Financials'],
  ['JKHY', 'Jack Henry & Associates Inc.', 'NASDAQ', 'Financials'],
  ['CPAY', 'Corpay Inc.', 'NYSE', 'Financials'],
  ['GPN', 'Global Payments Inc.', 'NYSE', 'Financials'],
  ['FDS', 'FactSet Research Systems Inc.', 'NYSE', 'Financials'],
  ['WTW', 'Willis Towers Watson plc', 'NASDAQ', 'Financials'],

  // Health Care
  ['LLY', 'Eli Lilly and Company', 'NYSE', 'Health Care'],
  ['UNH', 'UnitedHealth Group Inc.', 'NYSE', 'Health Care'],
  ['JNJ', 'Johnson & Johnson', 'NYSE', 'Health Care'],
  ['ABBV', 'AbbVie Inc.', 'NYSE', 'Health Care'],
  ['MRK', 'Merck & Co. Inc.', 'NYSE', 'Health Care'],
  ['TMO', 'Thermo Fisher Scientific Inc.', 'NYSE', 'Health Care'],
  ['ABT', 'Abbott Laboratories', 'NYSE', 'Health Care'],
  ['DHR', 'Danaher Corporation', 'NYSE', 'Health Care'],
  ['PFE', 'Pfizer Inc.', 'NYSE', 'Health Care'],
  ['AMGN', 'Amgen Inc.', 'NASDAQ', 'Health Care'],
  ['ISRG', 'Intuitive Surgical Inc.', 'NASDAQ', 'Health Care'],
  ['SYK', 'Stryker Corporation', 'NYSE', 'Health Care'],
  ['BSX', 'Boston Scientific Corporation', 'NYSE', 'Health Care'],
  ['VRTX', 'Vertex Pharmaceuticals Inc.', 'NASDAQ', 'Health Care'],
  ['REGN', 'Regeneron Pharmaceuticals', 'NASDAQ', 'Health Care'],
  ['GILD', 'Gilead Sciences Inc.', 'NASDAQ', 'Health Care'],
  ['BMY', 'Bristol-Myers Squibb Company', 'NYSE', 'Health Care'],
  ['MDT', 'Medtronic plc', 'NYSE', 'Health Care'],
  ['ELV', 'Elevance Health Inc.', 'NYSE', 'Health Care'],
  ['CI', 'The Cigna Group', 'NYSE', 'Health Care'],
  ['CVS', 'CVS Health Corporation', 'NYSE', 'Health Care'],
  ['MCK', 'McKesson Corporation', 'NYSE', 'Health Care'],
  ['COR', 'Cencora Inc.', 'NYSE', 'Health Care'],
  ['CAH', 'Cardinal Health Inc.', 'NYSE', 'Health Care'],
  ['HCA', 'HCA Healthcare Inc.', 'NYSE', 'Health Care'],
  ['ZTS', 'Zoetis Inc.', 'NYSE', 'Health Care'],
  ['BDX', 'Becton Dickinson and Company', 'NYSE', 'Health Care'],
  ['EW', 'Edwards Lifesciences Corp.', 'NYSE', 'Health Care'],
  ['A', 'Agilent Technologies Inc.', 'NYSE', 'Health Care'],
  ['IQV', 'IQVIA Holdings Inc.', 'NYSE', 'Health Care'],
  ['IDXX', 'IDEXX Laboratories Inc.', 'NASDAQ', 'Health Care'],
  ['GEHC', 'GE HealthCare Technologies', 'NASDAQ', 'Health Care'],
  ['HUM', 'Humana Inc.', 'NYSE', 'Health Care'],
  ['CNC', 'Centene Corporation', 'NYSE', 'Health Care'],
  ['MOH', 'Molina Healthcare Inc.', 'NYSE', 'Health Care'],
  ['BIIB', 'Biogen Inc.', 'NASDAQ', 'Health Care'],
  ['MRNA', 'Moderna Inc.', 'NASDAQ', 'Health Care'],
  ['DXCM', 'DexCom Inc.', 'NASDAQ', 'Health Care'],
  ['RMD', 'ResMed Inc.', 'NYSE', 'Health Care'],
  ['MTD', 'Mettler-Toledo International', 'NYSE', 'Health Care'],
  ['WAT', 'Waters Corporation', 'NYSE', 'Health Care'],
  ['ZBH', 'Zimmer Biomet Holdings Inc.', 'NYSE', 'Health Care'],
  ['STE', 'STERIS plc', 'NYSE', 'Health Care'],
  ['HOLX', 'Hologic Inc.', 'NASDAQ', 'Health Care'],
  ['BAX', 'Baxter International Inc.', 'NYSE', 'Health Care'],
  ['LH', 'Labcorp Holdings Inc.', 'NYSE', 'Health Care'],
  ['DGX', 'Quest Diagnostics Inc.', 'NYSE', 'Health Care'],
  ['ALGN', 'Align Technology Inc.', 'NASDAQ', 'Health Care'],
  ['COO', 'The Cooper Companies Inc.', 'NASDAQ', 'Health Care'],
  ['PODD', 'Insulet Corporation', 'NASDAQ', 'Health Care'],
  ['INCY', 'Incyte Corporation', 'NASDAQ', 'Health Care'],
  ['VTRS', 'Viatris Inc.', 'NASDAQ', 'Health Care'],
  ['SOLV', 'Solventum Corporation', 'NYSE', 'Health Care'],
  ['DVA', 'DaVita Inc.', 'NYSE', 'Health Care'],
  ['UHS', 'Universal Health Services', 'NYSE', 'Health Care'],
  ['RVTY', 'Revvity Inc.', 'NYSE', 'Health Care'],
  ['TECH', 'Bio-Techne Corporation', 'NASDAQ', 'Health Care'],
  ['CRL', 'Charles River Laboratories', 'NYSE', 'Health Care'],
  ['TFX', 'Teleflex Incorporated', 'NYSE', 'Health Care'],
  ['HSIC', 'Henry Schein Inc.', 'NASDAQ', 'Health Care'],
  ['WST', 'West Pharmaceutical Services', 'NYSE', 'Health Care'],

  // Industrials
  ['GE', 'GE Aerospace', 'NYSE', 'Industrials'],
  ['CAT', 'Caterpillar Inc.', 'NYSE', 'Industrials'],
  ['RTX', 'RTX Corporation', 'NYSE', 'Industrials'],
  ['HON', 'Honeywell International Inc.', 'NASDAQ', 'Industrials'],
  ['UNP', 'Union Pacific Corporation', 'NYSE', 'Industrials'],
  ['ETN', 'Eaton Corporation plc', 'NYSE', 'Industrials'],
  ['LMT', 'Lockheed Martin Corporation', 'NYSE', 'Industrials'],
  ['BA', 'The Boeing Company', 'NYSE', 'Industrials'],
  ['DE', 'Deere & Company', 'NYSE', 'Industrials'],
  ['ADP', 'Automatic Data Processing', 'NASDAQ', 'Industrials'],
  ['UPS', 'United Parcel Service Inc.', 'NYSE', 'Industrials'],
  ['GEV', 'GE Vernova Inc.', 'NYSE', 'Industrials'],
  ['TT', 'Trane Technologies plc', 'NYSE', 'Industrials'],
  ['PH', 'Parker-Hannifin Corporation', 'NYSE', 'Industrials'],
  ['GD', 'General Dynamics Corporation', 'NYSE', 'Industrials'],
  ['NOC', 'Northrop Grumman Corporation', 'NYSE', 'Industrials'],
  ['ITW', 'Illinois Tool Works Inc.', 'NYSE', 'Industrials'],
  ['WM', 'Waste Management Inc.', 'NYSE', 'Industrials'],
  ['EMR', 'Emerson Electric Co.', 'NYSE', 'Industrials'],
  ['CSX', 'CSX Corporation', 'NASDAQ', 'Industrials'],
  ['CTAS', 'Cintas Corporation', 'NASDAQ', 'Industrials'],
  ['CARR', 'Carrier Global Corporation', 'NYSE', 'Industrials'],
  ['MMM', '3M Company', 'NYSE', 'Industrials'],
  ['NSC', 'Norfolk Southern Corporation', 'NYSE', 'Industrials'],
  ['FDX', 'FedEx Corporation', 'NYSE', 'Industrials'],
  ['JCI', 'Johnson Controls International', 'NYSE', 'Industrials'],
  ['PCAR', 'PACCAR Inc.', 'NASDAQ', 'Industrials'],
  ['URI', 'United Rentals Inc.', 'NYSE', 'Industrials'],
  ['GWW', 'W.W. Grainger Inc.', 'NYSE', 'Industrials'],
  ['RSG', 'Republic Services Inc.', 'NYSE', 'Industrials'],
  ['PWR', 'Quanta Services Inc.', 'NYSE', 'Industrials'],
  ['FAST', 'Fastenal Company', 'NASDAQ', 'Industrials'],
  ['CMI', 'Cummins Inc.', 'NYSE', 'Industrials'],
  ['ODFL', 'Old Dominion Freight Line', 'NASDAQ', 'Industrials'],
  ['PAYX', 'Paychex Inc.', 'NASDAQ', 'Industrials'],
  ['VRSK', 'Verisk Analytics Inc.', 'NASDAQ', 'Industrials'],
  ['AME', 'AMETEK Inc.', 'NYSE', 'Industrials'],
  ['OTIS', 'Otis Worldwide Corporation', 'NYSE', 'Industrials'],
  ['IR', 'Ingersoll Rand Inc.', 'NYSE', 'Industrials'],
  ['ROK', 'Rockwell Automation Inc.', 'NYSE', 'Industrials'],
  ['LHX', 'L3Harris Technologies Inc.', 'NYSE', 'Industrials'],
  ['AXON', 'Axon Enterprise Inc.', 'NASDAQ', 'Industrials'],
  ['DAL', 'Delta Air Lines Inc.', 'NYSE', 'Industrials'],
  ['UAL', 'United Airlines Holdings Inc.', 'NASDAQ', 'Industrials'],
  ['LUV', 'Southwest Airlines Co.', 'NYSE', 'Industrials'],
  ['AAL', 'American Airlines Group Inc.', 'NASDAQ', 'Industrials'],
  ['XYL', 'Xylem Inc.', 'NYSE', 'Industrials'],
  ['DOV', 'Dover Corporation', 'NYSE', 'Industrials'],
  ['EFX', 'Equifax Inc.', 'NYSE', 'Industrials'],
  ['HUBB', 'Hubbell Incorporated', 'NYSE', 'Industrials'],
  ['VLTO', 'Veralto Corporation', 'NYSE', 'Industrials'],
  ['FTV', 'Fortive Corporation', 'NYSE', 'Industrials'],
  ['BR', 'Broadridge Financial Solutions', 'NYSE', 'Industrials'],
  ['WAB', 'Westinghouse Air Brake Tech', 'NYSE', 'Industrials'],
  ['TDG', 'TransDigm Group Incorporated', 'NYSE', 'Industrials'],
  ['HWM', 'Howmet Aerospace Inc.', 'NYSE', 'Industrials'],
  ['LDOS', 'Leidos Holdings Inc.', 'NYSE', 'Industrials'],
  ['EXPD', 'Expeditors International', 'NYSE', 'Industrials'],
  ['CHRW', 'C.H. Robinson Worldwide Inc.', 'NASDAQ', 'Industrials'],
  ['JBHT', 'J.B. Hunt Transport Services', 'NASDAQ', 'Industrials'],
  ['MAS', 'Masco Corporation', 'NYSE', 'Industrials'],
  ['SWK', 'Stanley Black & Decker Inc.', 'NYSE', 'Industrials'],
  ['SNA', 'Snap-on Incorporated', 'NYSE', 'Industrials'],
  ['IEX', 'IDEX Corporation', 'NYSE', 'Industrials'],
  ['TXT', 'Textron Inc.', 'NYSE', 'Industrials'],
  ['HII', 'Huntington Ingalls Industries', 'NYSE', 'Industrials'],
  ['PNR', 'Pentair plc', 'NYSE', 'Industrials'],
  ['NDSN', 'Nordson Corporation', 'NASDAQ', 'Industrials'],
  ['ROL', 'Rollins Inc.', 'NYSE', 'Industrials'],
  ['PAYC', 'Paycom Software Inc.', 'NYSE', 'Industrials'],
  ['DAY', 'Dayforce Inc.', 'NYSE', 'Industrials'],
  ['AOS', 'A. O. Smith Corporation', 'NYSE', 'Industrials'],
  ['ALLE', 'Allegion plc', 'NYSE', 'Industrials'],
  ['GNRC', 'Generac Holdings Inc.', 'NYSE', 'Industrials'],
  ['BLDR', 'Builders FirstSource Inc.', 'NYSE', 'Industrials'],

  // Energy
  ['XOM', 'Exxon Mobil Corporation', 'NYSE', 'Energy'],
  ['CVX', 'Chevron Corporation', 'NYSE', 'Energy'],
  ['COP', 'ConocoPhillips', 'NYSE', 'Energy'],
  ['EOG', 'EOG Resources Inc.', 'NYSE', 'Energy'],
  ['SLB', 'SLB (Schlumberger)', 'NYSE', 'Energy'],
  ['MPC', 'Marathon Petroleum Corp.', 'NYSE', 'Energy'],
  ['PSX', 'Phillips 66', 'NYSE', 'Energy'],
  ['VLO', 'Valero Energy Corporation', 'NYSE', 'Energy'],
  ['WMB', 'The Williams Companies Inc.', 'NYSE', 'Energy'],
  ['OKE', 'ONEOK Inc.', 'NYSE', 'Energy'],
  ['KMI', 'Kinder Morgan Inc.', 'NYSE', 'Energy'],
  ['BKR', 'Baker Hughes Company', 'NASDAQ', 'Energy'],
  ['TRGP', 'Targa Resources Corp.', 'NYSE', 'Energy'],
  ['FANG', 'Diamondback Energy Inc.', 'NASDAQ', 'Energy'],
  ['OXY', 'Occidental Petroleum Corp.', 'NYSE', 'Energy'],
  ['HES', 'Hess Corporation', 'NYSE', 'Energy'],
  ['HAL', 'Halliburton Company', 'NYSE', 'Energy'],
  ['DVN', 'Devon Energy Corporation', 'NYSE', 'Energy'],
  ['CTRA', 'Coterra Energy Inc.', 'NYSE', 'Energy'],
  ['EQT', 'EQT Corporation', 'NYSE', 'Energy'],
  ['APA', 'APA Corporation', 'NASDAQ', 'Energy'],

  // Utilities
  ['NEE', 'NextEra Energy Inc.', 'NYSE', 'Utilities'],
  ['SO', 'The Southern Company', 'NYSE', 'Utilities'],
  ['DUK', 'Duke Energy Corporation', 'NYSE', 'Utilities'],
  ['CEG', 'Constellation Energy Corp.', 'NASDAQ', 'Utilities'],
  ['VST', 'Vistra Corp.', 'NYSE', 'Utilities'],
  ['SRE', 'Sempra', 'NYSE', 'Utilities'],
  ['AEP', 'American Electric Power Co.', 'NASDAQ', 'Utilities'],
  ['D', 'Dominion Energy Inc.', 'NYSE', 'Utilities'],
  ['PEG', 'Public Service Enterprise', 'NYSE', 'Utilities'],
  ['EXC', 'Exelon Corporation', 'NASDAQ', 'Utilities'],
  ['XEL', 'Xcel Energy Inc.', 'NASDAQ', 'Utilities'],
  ['ED', 'Consolidated Edison Inc.', 'NYSE', 'Utilities'],
  ['PCG', 'PG&E Corporation', 'NYSE', 'Utilities'],
  ['EIX', 'Edison International', 'NYSE', 'Utilities'],
  ['WEC', 'WEC Energy Group Inc.', 'NYSE', 'Utilities'],
  ['AWK', 'American Water Works Co.', 'NYSE', 'Utilities'],
  ['DTE', 'DTE Energy Company', 'NYSE', 'Utilities'],
  ['ETR', 'Entergy Corporation', 'NYSE', 'Utilities'],
  ['FE', 'FirstEnergy Corp.', 'NYSE', 'Utilities'],
  ['PPL', 'PPL Corporation', 'NYSE', 'Utilities'],
  ['ES', 'Eversource Energy', 'NYSE', 'Utilities'],
  ['AEE', 'Ameren Corporation', 'NYSE', 'Utilities'],
  ['CMS', 'CMS Energy Corporation', 'NYSE', 'Utilities'],
  ['CNP', 'CenterPoint Energy Inc.', 'NYSE', 'Utilities'],
  ['ATO', 'Atmos Energy Corporation', 'NYSE', 'Utilities'],
  ['NRG', 'NRG Energy Inc.', 'NYSE', 'Utilities'],
  ['NI', 'NiSource Inc.', 'NYSE', 'Utilities'],
  ['LNT', 'Alliant Energy Corporation', 'NASDAQ', 'Utilities'],
  ['EVRG', 'Evergy Inc.', 'NASDAQ', 'Utilities'],
  ['PNW', 'Pinnacle West Capital Corp.', 'NYSE', 'Utilities'],
  ['AES', 'The AES Corporation', 'NYSE', 'Utilities'],

  // Real Estate
  ['PLD', 'Prologis Inc.', 'NYSE', 'Real Estate'],
  ['AMT', 'American Tower Corporation', 'NYSE', 'Real Estate'],
  ['EQIX', 'Equinix Inc.', 'NASDAQ', 'Real Estate'],
  ['WELL', 'Welltower Inc.', 'NYSE', 'Real Estate'],
  ['SPG', 'Simon Property Group Inc.', 'NYSE', 'Real Estate'],
  ['DLR', 'Digital Realty Trust Inc.', 'NYSE', 'Real Estate'],
  ['PSA', 'Public Storage', 'NYSE', 'Real Estate'],
  ['O', 'Realty Income Corporation', 'NYSE', 'Real Estate'],
  ['CCI', 'Crown Castle Inc.', 'NYSE', 'Real Estate'],
  ['IRM', 'Iron Mountain Incorporated', 'NYSE', 'Real Estate'],
  ['VICI', 'VICI Properties Inc.', 'NYSE', 'Real Estate'],
  ['EXR', 'Extra Space Storage Inc.', 'NYSE', 'Real Estate'],
  ['AVB', 'AvalonBay Communities Inc.', 'NYSE', 'Real Estate'],
  ['EQR', 'Equity Residential', 'NYSE', 'Real Estate'],
  ['CBRE', 'CBRE Group Inc.', 'NYSE', 'Real Estate'],
  ['SBAC', 'SBA Communications Corp.', 'NASDAQ', 'Real Estate'],
  ['WY', 'Weyerhaeuser Company', 'NYSE', 'Real Estate'],
  ['INVH', 'Invitation Homes Inc.', 'NYSE', 'Real Estate'],
  ['VTR', 'Ventas Inc.', 'NYSE', 'Real Estate'],
  ['ARE', 'Alexandria Real Estate', 'NYSE', 'Real Estate'],
  ['ESS', 'Essex Property Trust Inc.', 'NYSE', 'Real Estate'],
  ['MAA', 'Mid-America Apartment Comm.', 'NYSE', 'Real Estate'],
  ['KIM', 'Kimco Realty Corporation', 'NYSE', 'Real Estate'],
  ['DOC', 'Healthpeak Properties Inc.', 'NYSE', 'Real Estate'],
  ['UDR', 'UDR Inc.', 'NYSE', 'Real Estate'],
  ['CPT', 'Camden Property Trust', 'NYSE', 'Real Estate'],
  ['HST', 'Host Hotels & Resorts Inc.', 'NASDAQ', 'Real Estate'],
  ['REG', 'Regency Centers Corporation', 'NASDAQ', 'Real Estate'],
  ['BXP', 'BXP Inc.', 'NYSE', 'Real Estate'],
  ['FRT', 'Federal Realty Investment', 'NYSE', 'Real Estate'],

  // Materials
  ['LIN', 'Linde plc', 'NASDAQ', 'Materials'],
  ['SHW', 'The Sherwin-Williams Company', 'NYSE', 'Materials'],
  ['APD', 'Air Products and Chemicals', 'NYSE', 'Materials'],
  ['FCX', 'Freeport-McMoRan Inc.', 'NYSE', 'Materials'],
  ['ECL', 'Ecolab Inc.', 'NYSE', 'Materials'],
  ['NEM', 'Newmont Corporation', 'NYSE', 'Materials'],
  ['CTVA', 'Corteva Inc.', 'NYSE', 'Materials'],
  ['DD', 'DuPont de Nemours Inc.', 'NYSE', 'Materials'],
  ['DOW', 'Dow Inc.', 'NYSE', 'Materials'],
  ['NUE', 'Nucor Corporation', 'NYSE', 'Materials'],
  ['VMC', 'Vulcan Materials Company', 'NYSE', 'Materials'],
  ['MLM', 'Martin Marietta Materials', 'NYSE', 'Materials'],
  ['PPG', 'PPG Industries Inc.', 'NYSE', 'Materials'],
  ['IFF', 'International Flavors & Frag.', 'NYSE', 'Materials'],
  ['LYB', 'LyondellBasell Industries', 'NYSE', 'Materials'],
  ['STLD', 'Steel Dynamics Inc.', 'NASDAQ', 'Materials'],
  ['PKG', 'Packaging Corp. of America', 'NYSE', 'Materials'],
  ['IP', 'International Paper Company', 'NYSE', 'Materials'],
  ['BALL', 'Ball Corporation', 'NYSE', 'Materials'],
  ['AVY', 'Avery Dennison Corporation', 'NYSE', 'Materials'],
  ['CF', 'CF Industries Holdings Inc.', 'NYSE', 'Materials'],
  ['MOS', 'The Mosaic Company', 'NYSE', 'Materials'],
  ['ALB', 'Albemarle Corporation', 'NYSE', 'Materials'],
  ['EMN', 'Eastman Chemical Company', 'NYSE', 'Materials'],
  ['CE', 'Celanese Corporation', 'NYSE', 'Materials'],
  ['FMC', 'FMC Corporation', 'NYSE', 'Materials'],
  ['SW', 'Smurfit Westrock plc', 'NYSE', 'Materials'],
  ['AMCR', 'Amcor plc', 'NYSE', 'Materials'],
];

// Additional major NASDAQ & NYSE equities and market benchmarks outside S&P 500
const EXTRA_NASDAQ_NYSE_EQUITIES: CompactEntry[] = [
  ['SPY', 'SPDR S&P 500 ETF Trust', 'NYSE', 'Broad Market ETF'],
  ['QQQ', 'Invesco QQQ Trust (NASDAQ 100)', 'NASDAQ', 'Broad Market ETF'],
  ['DIA', 'SPDR Dow Jones Industrial ETF', 'NYSE', 'Broad Market ETF'],
  ['IWM', 'iShares Russell 2000 ETF', 'NYSE', 'Broad Market ETF'],
  ['TLT', 'iShares 20+ Year Treasury Bond', 'NASDAQ', 'Fixed Income ETF'],
  ['GLD', 'SPDR Gold Shares', 'NYSE', 'Commodity ETF'],
  ['SLV', 'iShares Silver Trust', 'NYSE', 'Commodity ETF'],
  ['USO', 'United States Oil Fund', 'NYSE', 'Commodity ETF'],
  ['SOXL', 'Direxion Daily Semiconductor 3x', 'NYSE', 'Semiconductor ETF'],
  ['TQQQ', 'ProShares UltraPro QQQ', 'NASDAQ', 'Leveraged Index ETF'],
  ['TSM', 'Taiwan Semiconductor Mfg.', 'NYSE', 'Semiconductors'],
  ['ASML', 'ASML Holding N.V. (US ADR)', 'NASDAQ', 'Semiconductor Equipment'],
  ['ARM', 'Arm Holdings plc', 'NASDAQ', 'Semiconductors'],
  ['MRVL', 'Marvell Technology Inc.', 'NASDAQ', 'Semiconductors'],
  ['SNOW', 'Snowflake Inc.', 'NYSE', 'Cloud Data Platform'],
  ['DDOG', 'Datadog Inc.', 'NASDAQ', 'Cloud Observability'],
  ['NET', 'Cloudflare Inc.', 'NYSE', 'Cloud Security & Edge'],
  ['MDB', 'MongoDB Inc.', 'NASDAQ', 'Cloud Database'],
  ['ZS', 'Zscaler Inc.', 'NASDAQ', 'Cybersecurity'],
  ['OKTA', 'Okta Inc.', 'NASDAQ', 'Identity Security'],
  ['TWLO', 'Twilio Inc.', 'NYSE', 'Cloud Communications'],
  ['SHOP', 'Shopify Inc.', 'NYSE', 'E-Commerce Software'],
  ['SPOT', 'Spotify Technology S.A.', 'NYSE', 'Digital Audio Streaming'],
  ['COIN', 'Coinbase Global Inc.', 'NASDAQ', 'Digital Asset Exchange'],
  ['MSTR', 'Strategy (MicroStrategy)', 'NASDAQ', 'Enterprise Software / BTC'],
  ['HOOD', 'Robinhood Markets Inc.', 'NASDAQ', 'Retail Brokerage'],
  ['SOFI', 'SoFi Technologies Inc.', 'NASDAQ', 'Digital Banking'],
  ['AFRM', 'Affirm Holdings Inc.', 'NASDAQ', 'Consumer FinTech'],
  ['UPST', 'Upstart Holdings Inc.', 'NASDAQ', 'AI Lending'],
  ['RIVN', 'Rivian Automotive Inc.', 'NASDAQ', 'Electric Vehicles'],
  ['LCID', 'Lucid Group Inc.', 'NASDAQ', 'Electric Vehicles'],
  ['NIO', 'NIO Inc.', 'NYSE', 'Electric Vehicles'],
  ['BABA', 'Alibaba Group Holding ADR', 'NYSE', 'E-Commerce & Cloud'],
  ['PDD', 'PDD Holdings Inc.', 'NASDAQ', 'E-Commerce'],
  ['JD', 'JD.com Inc.', 'NASDAQ', 'E-Commerce'],
  ['MELI', 'MercadoLibre Inc.', 'NASDAQ', 'LatAm E-Commerce & FinTech'],
  ['SE', 'Sea Limited', 'NYSE', 'Consumer Internet'],
  ['NU', 'Nu Holdings Ltd.', 'NYSE', 'Digital Banking'],
  ['RBLX', 'Roblox Corporation', 'NYSE', 'Interactive Entertainment'],
  ['U', 'Unity Software Inc.', 'NYSE', '3D & Gaming Engine'],
  ['TTD', 'The Trade Desk Inc.', 'NASDAQ', 'Digital AdTech'],
  ['DKNG', 'DraftKings Inc.', 'NASDAQ', 'Sports & iGaming'],
  ['ROKU', 'Roku Inc.', 'NASDAQ', 'Connected TV'],
  ['ZM', 'Zoom Communications Inc.', 'NASDAQ', 'Enterprise Collaboration'],
  ['DOCU', 'DocuSign Inc.', 'NASDAQ', 'Digital Agreement Cloud'],
  ['SNAP', 'Snap Inc.', 'NYSE', 'Social Media'],
  ['PINS', 'Pinterest Inc.', 'NYSE', 'Visual Discovery'],
  ['RDDT', 'Reddit Inc.', 'NYSE', 'Digital Communities'],
  ['DUOL', 'Duolingo Inc.', 'NASDAQ', 'EdTech Platforms'],
  ['CAVA', 'CAVA Group Inc.', 'NYSE', 'Fast Casual Dining'],
  ['IONQ', 'IonQ Inc.', 'NYSE', 'Quantum Computing'],
  ['ASTS', 'AST SpaceMobile Inc.', 'NASDAQ', 'Satellite Telecom'],
  ['MARA', 'MARA Holdings Inc.', 'NASDAQ', 'Digital Asset Infrastructure'],
  ['RIOT', 'Riot Platforms Inc.', 'NASDAQ', 'Digital Asset Infrastructure'],
  ['TOST', 'Toast Inc.', 'NYSE', 'Restaurant Tech'],
  ['IOT', 'Samsara Inc.', 'NYSE', 'Industrial IoT'],
  ['GTLB', 'GitLab Inc.', 'NASDAQ', 'DevSecOps Platform'],
  ['CHWY', 'Chewy Inc.', 'NYSE', 'E-Commerce Retail'],
  ['CPNG', 'Coupang Inc.', 'NYSE', 'E-Commerce'],
];

const AUTO_EV_SYMBOLS = new Set([
  'TSLA', 'GM', 'F', 'RIVN', 'LCID', 'NIO', '7203', 'APTV', 'BWA',
]);

const GLOBAL_MACRO_SYMBOLS = new Set([
  'SPY', 'QQQ', 'DIA', 'IWM', 'TLT', 'TQQQ', 'BTC/USD', 'MARA', 'RIOT',
]);

const ENERGY_COMMODITY_SYMBOLS = new Set([
  'CL.1', 'GC.1', 'GLD', 'SLV', 'USO', 'FSLR', 'ENPH',
]);

const FINANCIAL_EXTRA_SYMBOLS = new Set([
  'COIN', 'HOOD', 'SOFI', 'AFRM', 'UPST', 'NU',
]);

const TECH_EXTRA_SYMBOLS = new Set([
  '6758', 'GOOGL', 'GOOG', 'META', 'TMUS', 'VZ', 'T', 'CHTR', 'EA', 'TTWO',
  'SNAP', 'PINS', 'RDDT', 'DUOL', 'TOST', 'RBLX', 'U', 'TTD', 'ZM', 'DOCU',
  'IONQ', 'ASTS', 'GTLB', 'MSTR', 'SHOP', 'SOXL', 'TSM', 'ASML', 'ARM', 'MRVL',
  'SNOW', 'DDOG', 'NET', 'MDB', 'ZS', 'OKTA', 'TWLO',
]);

const INDUSTRIAL_EXTRA_SYMBOLS = new Set(['IOT']);

const CONSUMER_EXTRA_SYMBOLS = new Set([
  '9988', 'BABA', 'PDD', 'JD', 'MELI', 'SE', 'CHWY', 'CPNG', 'CAVA', 'DKNG',
  'SPOT', 'ROKU', 'DIS', 'NFLX', 'CMCSA', 'WBD', 'LYV', 'FOXA', 'FOX', 'NWSA',
  'PARA', 'OMC', 'IPG', 'MTCH',
]);

function mapToCanonicalSector(symbol: string, rawSector: string): CanonicalSector {
  const sym = symbol.trim().toUpperCase();
  if (GLOBAL_MACRO_SYMBOLS.has(sym)) return 'Global / Macro';
  if (AUTO_EV_SYMBOLS.has(sym)) return 'Automobiles & EVs';
  if (ENERGY_COMMODITY_SYMBOLS.has(sym)) return 'Energy & Commodities';
  if (FINANCIAL_EXTRA_SYMBOLS.has(sym)) return 'Financials & Banking';
  if (INDUSTRIAL_EXTRA_SYMBOLS.has(sym)) return 'Industrials & Defense';
  if (CONSUMER_EXTRA_SYMBOLS.has(sym)) return 'Consumer & Retail';
  if (TECH_EXTRA_SYMBOLS.has(sym)) return 'Technology & Semiconductors';

  const s = (rawSector || '').toLowerCase();
  if (s === 'health care' || s.includes('health') || s.includes('pharma') || s.includes('biotech')) {
    return 'Healthcare';
  }
  if (
    s === 'energy' ||
    s === 'utilities' ||
    s === 'materials' ||
    s.includes('commodity') ||
    s.includes('oil') ||
    s.includes('gold')
  ) {
    return 'Energy & Commodities';
  }
  if (s === 'financials' || s === 'real estate' || s.includes('bank') || s.includes('fintech')) {
    return 'Financials & Banking';
  }
  if (s === 'industrials' || s.includes('defense') || s.includes('aerospace')) {
    return 'Industrials & Defense';
  }
  if (
    s === 'consumer staples' ||
    s === 'consumer discretionary' ||
    s.includes('retail') ||
    s.includes('e-commerce') ||
    s.includes('dining')
  ) {
    return 'Consumer & Retail';
  }
  if (
    s === 'information technology' ||
    s === 'communication services' ||
    s.includes('semiconductor') ||
    s.includes('cloud') ||
    s.includes('cybersecurity') ||
    s.includes('software') ||
    s.includes('quantum') ||
    s.includes('telecom') ||
    s.includes('gaming')
  ) {
    return 'Technology & Semiconductors';
  }
  if (s.includes('auto') || s.includes('electric vehicle')) {
    return 'Automobiles & EVs';
  }
  return 'Global / Macro';
}

function buildMarketUniverse(): UniverseSymbolMeta[] {
  const bySymbol = new Map<string, UniverseSymbolMeta>();

  // 1. Seed with full S&P 500 constituent list
  for (const [symbol, name, exchange, subSector] of SP500_CONSTITUENTS) {
    bySymbol.set(symbol, {
      symbol,
      name,
      exchange,
      sector: mapToCanonicalSector(symbol, subSector),
      subSector,
      isSp500: true,
      country: 'United States',
    });
  }

  // 2. Add extra NASDAQ / NYSE equities & ETFs if not already present
  for (const [symbol, name, exchange, subSector] of EXTRA_NASDAQ_NYSE_EQUITIES) {
    if (!bySymbol.has(symbol)) {
      bySymbol.set(symbol, {
        symbol,
        name,
        exchange,
        sector: mapToCanonicalSector(symbol, subSector),
        subSector,
        isSp500: false,
        country: 'United States',
      });
    }
  }

  // 3. Merge INITIAL_STOCKS global/commodity/crypto entries while preserving S&P 500 membership
  for (const stock of INITIAL_STOCKS) {
    const existing = bySymbol.get(stock.symbol);
    if (existing) {
      bySymbol.set(stock.symbol, {
        ...existing,
        country: stock.country || existing.country,
      });
    } else {
      const exchange: UniverseExchange =
        stock.exchange === 'S&P 500' ? 'NYSE' : stock.exchange;
      bySymbol.set(stock.symbol, {
        symbol: stock.symbol,
        name: stock.name,
        exchange,
        secondaryExchange: stock.symbol === 'ASML' ? 'NASDAQ' : undefined,
        sector: mapToCanonicalSector(stock.symbol, stock.sector),
        subSector: stock.sector,
        isSp500: false,
        country: stock.country,
      });
    }
  }

  return Array.from(bySymbol.values());
}

export const MARKET_UNIVERSE: UniverseSymbolMeta[] = buildMarketUniverse();

export const MARKET_UNIVERSE_BY_SYMBOL: Record<string, UniverseSymbolMeta> = Object.fromEntries(
  MARKET_UNIVERSE.map((entry) => [entry.symbol.toUpperCase(), entry])
);
