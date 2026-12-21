/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Terminal, 
  Globe2, 
  TrendingUp, 
  Newspaper, 
  DollarSign, 
  Bell, 
  Volume2, 
  VolumeX, 
  Search, 
  Clock, 
  Activity, 
  ShieldAlert,
  Moon,
  Sun,
  Flame,
  RefreshCw,
  Radio,
  Zap,
  LogIn,
  LogOut,
  Layers
} from 'lucide-react';
import { playTerminalAlertSound } from '../data/marketData';
import { MARKET_UNIVERSE } from '../data/marketUniverse';
import { filterSymbolUniverse, normalizeTickerInput } from '../utils/symbolUniverse';
import { getUsEquityMarketStatus, UsMarketStatus } from '../utils/marketHours';
import { useAuth } from '../context/AuthContext';

export type TerminalTab = 'dashboard' | 'chart' | 'sectors' | 'map' | 'forex';
export type ThemeColor = 'amber' | 'green' | 'cyan' | 'monochrome';
export type StreamSpeed = 'fast' | 'normal' | 'slow' | 'paused';

interface TerminalHeaderProps {
  activeTab: TerminalTab;
  onTabChange: (tab: TerminalTab) => void;
  themeColor: ThemeColor;
  onThemeChange: (theme: ThemeColor) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  notificationsEnabled: boolean;
  onRequestNotifications: () => void;
  onExecuteCommand: (command: string) => void;
  onOpenAlertModal: () => void;
  unreadAlertCount: number;
  onQuickSearchStock: (symbol: string) => void;
  onRefreshAll: () => void;
  isRefreshing: boolean;
  lastRefreshTime: string;
  streamSpeed: StreamSpeed;
  onChangeStreamSpeed: (speed: StreamSpeed) => void;
  marketStatus?: UsMarketStatus;
}

export const TerminalHeader: React.FC<TerminalHeaderProps> = ({
  activeTab,
  onTabChange,
  themeColor,
  onThemeChange,
  audioEnabled,
  onToggleAudio,
  notificationsEnabled,
  onRequestNotifications,
  onExecuteCommand,
  onOpenAlertModal,
  unreadAlertCount,
  onQuickSearchStock,
  onRefreshAll,
  isRefreshing,
  lastRefreshTime,
  streamSpeed,
  onChangeStreamSpeed,
  marketStatus
}) => {
  const { user, authConfigured, signInWithGoogle, logout } = useAuth();
  const [commandInput, setCommandInput] = useState('');
  const [time, setTime] = useState<string>('');
  const [timezone, setTimezone] = useState<'EST' | 'GMT' | 'JST'>('EST');
  const [liveMarketStatus, setLiveMarketStatus] = useState<UsMarketStatus>(() =>
    marketStatus ?? getUsEquityMarketStatus()
  );

  useEffect(() => {
    if (marketStatus) {
      setLiveMarketStatus(marketStatus);
    }
  }, [marketStatus, lastRefreshTime]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      let tzString = 'America/New_York';
      if (timezone === 'GMT') tzString = 'Europe/London';
      if (timezone === 'JST') tzString = 'Asia/Tokyo';

      setTime(now.toLocaleTimeString('en-US', { timeZone: tzString, hour12: false }) + ` ${timezone}`);
      setLiveMarketStatus(getUsEquityMarketStatus(now));
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, [timezone]);

  const commandSuggestions = React.useMemo(() => {
    const q = normalizeTickerInput(commandInput);
    if (!q || ['TOP', 'MAP', 'WORLD', 'CHART', 'STK', 'SECTOR', 'SECTORS', 'FX', 'CURR', 'ALERT', 'ALERTS', 'REFRESH', 'SYNC', 'HOME'].includes(q)) {
      return [];
    }
    return filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'ALL', query: q }).slice(0, 6);
  }, [commandInput]);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim().toUpperCase();
    if (!trimmed) return;

    if (audioEnabled) playTerminalAlertSound('tick');

    // Process Bloomberg style commands
    if (trimmed === 'REFRESH' || trimmed === 'REFRESH <GO>' || trimmed === 'SYNC' || trimmed === 'R') {
      onRefreshAll();
    } else if (trimmed === 'TOP' || trimmed === 'TOP <GO>' || trimmed === 'HOME') {
      onTabChange('dashboard');
    } else if (trimmed === 'SECTOR' || trimmed === 'SECTORS' || trimmed === 'SECTORS <GO>') {
      onTabChange('sectors');
    } else if (trimmed === 'MAP' || trimmed === 'MAP <GO>' || trimmed === 'WORLD') {
      onTabChange('map');
    } else if (trimmed === 'CHART' || trimmed === 'CHART <GO>' || trimmed === 'STK') {
      onTabChange('chart');
    } else if (trimmed === 'FX' || trimmed === 'FX <GO>' || trimmed === 'CURR') {
      onTabChange('forex');
    } else if (trimmed === 'ALERT' || trimmed === 'ALERTS' || trimmed === 'ALERT <GO>') {
      onOpenAlertModal();
    } else {
      // Treat as stock symbol lookup (e.g. NVDA <GO>, COST <GO>, BRK.B)
      const cleanSymbol = normalizeTickerInput(trimmed);
      if (cleanSymbol) {
        onQuickSearchStock(cleanSymbol);
      }
    }

    onExecuteCommand(trimmed);
    setCommandInput('');
  };

  const themeColors = {
    amber: {
      accent: 'text-[#ff9900]',
      bgAccent: 'bg-[#ff9900]',
      borderAccent: 'border-[#ff9900]/70',
      activeTabBg: 'bg-[#ff9900] text-black border-[#ff9900] font-bold'
    },
    green: {
      accent: 'text-[#00c805]',
      bgAccent: 'bg-[#00c805]',
      borderAccent: 'border-[#00c805]/70',
      activeTabBg: 'bg-[#00c805] text-black border-[#00c805] font-bold'
    },
    cyan: {
      accent: 'text-[#38bdf8]',
      bgAccent: 'bg-[#38bdf8]',
      borderAccent: 'border-[#38bdf8]/70',
      activeTabBg: 'bg-[#38bdf8] text-black border-[#38bdf8] font-bold'
    },
    monochrome: {
      accent: 'text-white',
      bgAccent: 'bg-white',
      borderAccent: 'border-white/70',
      activeTabBg: 'bg-white text-black border-white font-bold'
    }
  }[themeColor];

  return (
    <header className="border-b border-[#262c36] bg-[#08090a] sticky top-0 z-40 select-none">
      {/* Top micro status bar */}
      <div className="flex items-center justify-between px-3 py-1 text-[11px] bg-[#000000] border-b border-[#262c36] text-gray-400">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 font-bold tracking-tight whitespace-nowrap shrink-0">
            <span className={`text-xs font-extrabold tracking-wider uppercase ${themeColors.accent}`}>
              NewsPulse
            </span>
            <span className="text-[#262c36]">|</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 hidden sm:inline">
              TERMINAL EQUITY &amp; MACRO WORKSTATION
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
            <span
              data-testid="nyse-market-status"
              title={`Regular Hours: 9:30 AM – 4:00 PM ET (Mon–Fri). Current NY time: ${liveMarketStatus.etTimeLabel}`}
              className={`px-1.5 py-0.5 rounded-[2px] border font-semibold ${
                liveMarketStatus.nyse === 'OPEN'
                  ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/50'
                  : 'bg-[#14181f] text-gray-400 border-[#262c36]'
              }`}
            >
              NYSE: {liveMarketStatus.nyse}
            </span>
            <span
              data-testid="nasdaq-market-status"
              title={`Regular Hours: 9:30 AM – 4:00 PM ET (Mon–Fri). Current NY time: ${liveMarketStatus.etTimeLabel}`}
              className={`px-1.5 py-0.5 rounded-[2px] border font-semibold ${
                liveMarketStatus.nasdaq === 'OPEN'
                  ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/50'
                  : 'bg-[#14181f] text-gray-400 border-[#262c36]'
              }`}
            >
              NASDAQ: {liveMarketStatus.nasdaq}
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] text-gray-400 border border-[#262c36] font-semibold">
              TYO: CLOSED
            </span>
            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] text-[#ffb000] border border-[#262c36] font-semibold">
              FOREX: 24H
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Live stream status indicator and frequency control */}
          <div className="flex items-center gap-1.5 bg-[#0f1216] px-2 py-0.5 rounded-[2px] border border-[#262c36] text-[10px] tabular-nums">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-[1px] ${
                streamSpeed === 'paused' ? 'bg-[#facc15]' : 'bg-[#00c805]'
              }`}
            />
            <span className="text-gray-400 font-semibold">FEED:</span>
            <button
              type="button"
              onClick={() => {
                const nextSpeed: StreamSpeed = streamSpeed === 'fast' ? 'normal' : streamSpeed === 'normal' ? 'slow' : streamSpeed === 'slow' ? 'paused' : 'fast';
                onChangeStreamSpeed(nextSpeed);
              }}
              className="text-[#22c55e] font-mono font-bold hover:underline transition-colors cursor-pointer whitespace-nowrap"
              title="Click to cycle real-time quote sync speed: FAST (15s), LIVE (30s), ECO (60s), PAUSED"
            >
              {streamSpeed === 'fast' && 'SYNC (15s)'}
              {streamSpeed === 'normal' && 'SYNC (30s)'}
              {streamSpeed === 'slow' && 'ECO (60s)'}
              {streamSpeed === 'paused' && 'SYNC PAUSED'}
            </button>
            <span className="text-[#262c36] hidden sm:inline">|</span>
            <span className="text-gray-400 hidden sm:inline">LAST SYNC:</span>
            <span className="text-[#ffb000] font-mono font-medium hidden sm:inline">{lastRefreshTime || 'READY'}</span>
          </div>

          {/* Timezone switcher */}
          <div className="flex items-center gap-1 bg-[#0f1216] px-1.5 py-0.5 rounded-[2px] border border-[#262c36] tabular-nums">
            <Clock className="w-3 h-3 text-[#4ea8de]" />
            <button 
              onClick={() => setTimezone('EST')} 
              className={`px-1 rounded-[2px] text-[10px] cursor-pointer ${timezone === 'EST' ? `${themeColors.accent} font-bold` : 'text-gray-500 hover:text-gray-200'}`}
            >
              EST
            </button>
            <span className="text-[#262c36]">/</span>
            <button 
              onClick={() => setTimezone('GMT')} 
              className={`px-1 rounded-[2px] text-[10px] cursor-pointer ${timezone === 'GMT' ? `${themeColors.accent} font-bold` : 'text-gray-500 hover:text-gray-200'}`}
            >
              GMT
            </button>
            <span className="text-[#262c36]">/</span>
            <button 
              onClick={() => setTimezone('JST')} 
              className={`px-1 rounded-[2px] text-[10px] cursor-pointer ${timezone === 'JST' ? `${themeColors.accent} font-bold` : 'text-gray-500 hover:text-gray-200'}`}
            >
              JST
            </button>
            <span className="text-gray-100 ml-1 font-mono font-bold tracking-wider">{time}</span>
          </div>

          {/* Theme palette picker */}
          <div className="hidden lg:flex items-center gap-1 bg-[#0f1216] px-2 py-0.5 rounded-[2px] border border-[#262c36]">
            <span className="text-[10px] text-gray-500 mr-1 font-semibold">THEME:</span>
            <button 
              title="Bloomberg Amber"
              onClick={() => onThemeChange('amber')} 
              className={`w-3 h-3 rounded-[2px] bg-[#ff9900] transition-transform cursor-pointer ${themeColor === 'amber' ? 'ring-1 ring-white scale-110' : 'opacity-55 hover:opacity-90'}`} 
            />
            <button 
              title="Matrix Green"
              onClick={() => onThemeChange('green')} 
              className={`w-3 h-3 rounded-[2px] bg-[#00c805] transition-transform cursor-pointer ${themeColor === 'green' ? 'ring-1 ring-white scale-110' : 'opacity-55 hover:opacity-90'}`} 
            />
            <button 
              title="Cyan Ice"
              onClick={() => onThemeChange('cyan')} 
              className={`w-3 h-3 rounded-[2px] bg-[#38bdf8] transition-transform cursor-pointer ${themeColor === 'cyan' ? 'ring-1 ring-white scale-110' : 'opacity-55 hover:opacity-90'}`} 
            />
            <button 
              title="Monochrome White"
              onClick={() => onThemeChange('monochrome')} 
              className={`w-3 h-3 rounded-[2px] bg-white transition-transform cursor-pointer ${themeColor === 'monochrome' ? 'ring-1 ring-white scale-110' : 'opacity-55 hover:opacity-90'}`} 
            />
          </div>
        </div>
      </div>

      {/* Main command bar and navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between px-3 py-1.5 gap-2 bg-[#0f1216]">
        {/* Terminal command line prompt */}
        <form onSubmit={handleCommandSubmit} className="flex-1 max-w-xl flex items-center relative">
          <div className="relative w-full flex items-center">
            <div className={`absolute left-2.5 font-mono text-[11px] font-bold ${themeColors.accent} flex items-center gap-1`}>
              <Terminal className="w-3.5 h-3.5" />
              <span>CMD &gt;</span>
            </div>
            <input
              type="text"
              aria-label="Terminal command bar"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Enter S&P 500 / NASDAQ / NYSE ticker or command (COST <GO>, ORCL, MAP)..."
              className="w-full bg-[#000000] border border-[#262c36] focus:border-[#ff9900] rounded-[2px] pl-20 pr-16 py-1 text-xs font-mono text-[#ffb000] placeholder:text-gray-500 outline-none transition-colors"
            />
            <button
              type="submit"
              className={`absolute right-1 px-2 py-0.5 text-[10px] font-mono font-bold rounded-[2px] ${themeColors.bgAccent} text-black hover:bg-[#ffb000] transition-colors cursor-pointer`}
            >
              &lt;GO&gt;
            </button>
          </div>

          {commandSuggestions.length > 0 && (
            <div
              data-testid="cmd-suggestions"
              className="absolute left-0 right-0 top-full mt-1 bg-[#0f1216] border border-[#ff9900]/70 rounded-[2px] z-50 divide-y divide-[#262c36] shadow-xl"
            >
              {commandSuggestions.map((match) => (
                <button
                  key={match.symbol}
                  type="button"
                  onClick={() => {
                    onQuickSearchStock(match.symbol);
                    onExecuteCommand(`${match.symbol} <GO>`);
                    setCommandInput('');
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#14181f] flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-[#ffb000]">{match.symbol}</span>
                    <span className="text-gray-200 truncate">{match.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
                    {match.isSp500 && (
                      <span className="px-1 rounded-[2px] bg-[#ff9900]/15 text-[#ffb000] border border-[#ff9900]/40">
                        S&amp;P 500
                      </span>
                    )}
                    <span className="px-1 rounded-[2px] bg-[#14181f] text-[#38bdf8] border border-[#262c36]">
                      {match.exchange}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Interface Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 text-xs">
          <button
            onClick={() => onTabChange('dashboard')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'dashboard'
                ? themeColors.activeTabBg
                : 'border-[#262c36] bg-[#14181f] text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>TOP &lt;GO&gt;</span>
          </button>

          <button
            onClick={() => onTabChange('map')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'map'
                ? themeColors.activeTabBg
                : 'border-[#262c36] bg-[#14181f] text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <Globe2 className={`w-3.5 h-3.5 ${activeTab === 'map' ? 'text-black' : 'text-[#38bdf8]'}`} />
            <span className="font-semibold">WORLD MAP &lt;GO&gt;</span>
          </button>

          <button
            onClick={() => onTabChange('chart')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'chart'
                ? themeColors.activeTabBg
                : 'border-[#262c36] bg-[#14181f] text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>STK CHARTS &lt;GO&gt;</span>
          </button>

          <button
            onClick={() => onTabChange('sectors')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sectors'
                ? themeColors.activeTabBg
                : 'border-[#262c36] bg-[#14181f] text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>SECTORS &lt;GO&gt;</span>
          </button>

          <button
            onClick={() => onTabChange('forex')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'forex'
                ? themeColors.activeTabBg
                : 'border-[#262c36] bg-[#14181f] text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>FOREX MATRIX</span>
          </button>

          {/* Prominent REFRESH <GO> Button */}
          <button
            onClick={onRefreshAll}
            disabled={isRefreshing}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] font-mono text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRefreshing
                ? 'bg-[#ff9900]/20 text-[#ffb000] border border-[#ff9900]/60 cursor-wait'
                : 'bg-[#ff9900] text-black hover:bg-[#ffb000] border border-[#ff9900]'
            }`}
            title="Force Instant Real-Time Refresh across all feeds: Stocks, FX, Live Wire, Charts (Shortcut: F5 or R)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>REFRESH &lt;GO&gt;</span>
          </button>

          {/* Alert button */}
          <button
            onClick={onOpenAlertModal}
            aria-label="Market alerts"
            className="relative flex items-center justify-center p-1.5 rounded-[2px] border border-[#262c36] bg-[#14181f] text-gray-300 hover:text-[#ff9900] hover:border-[#ff9900] transition-colors shrink-0 cursor-pointer ml-0.5"
            title="Real-time Urgent Alerts"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadAlertCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-[2px] bg-[#ff3b30] text-[9px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                {unreadAlertCount}
              </span>
            )}
          </button>

          {/* Audio Chime Toggle */}
          <button
            onClick={onToggleAudio}
            aria-label="Toggle audio alerts"
            className={`flex items-center justify-center p-1.5 rounded-[2px] border transition-colors shrink-0 cursor-pointer ${
              audioEnabled 
                ? 'border-[#00c805]/60 text-[#22c55e] bg-[#00c805]/10' 
                : 'border-[#262c36] bg-[#14181f] text-gray-500 hover:text-gray-200'
            }`}
            title={audioEnabled ? "Terminal audio enabled (Synthesizer chimes)" : "Audio muted"}
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Optional Google Sign-In for personalized watchlist */}
          {user ? (
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title={`Signed in as ${user.email || 'Trader'} — Click to sign out`}
              className="flex items-center gap-1 px-2 py-1 rounded-[2px] border border-[#262c36] bg-[#14181f] text-gray-300 hover:text-[#ffb000] hover:border-[#ff9900] text-[10px] font-mono font-semibold shrink-0 cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden xl:inline max-w-[90px] truncate">{user.email?.split('@')[0] || 'USER'}</span>
            </button>
          ) : authConfigured ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              aria-label="Sign in with Google"
              title="Sign in with Google to save watchlist symbols"
              className="flex items-center gap-1 px-2 py-1 rounded-[2px] border border-[#262c36] bg-[#14181f] text-[#38bdf8] hover:text-[#ffb000] hover:border-[#ff9900] text-[10px] font-mono font-semibold shrink-0 cursor-pointer"
            >
              <LogIn className="w-3 h-3" />
              <span className="hidden xl:inline">SIGN IN</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
};
