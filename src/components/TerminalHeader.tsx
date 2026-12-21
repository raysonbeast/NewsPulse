/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Globe2,
  TrendingUp,
  DollarSign,
  Bell,
  Volume2,
  VolumeX,
  Search,
  Clock,
  Activity,
  RefreshCw,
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
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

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
      const cleanSymbol = normalizeTickerInput(trimmed);
      if (cleanSymbol) {
        onQuickSearchStock(cleanSymbol);
      }
    }

    onExecuteCommand(trimmed);
    setCommandInput('');
  };

  const accentStyles = {
    monochrome: {
      text: 'text-white',
      dot: 'bg-indigo-400',
      activeNav: 'bg-white text-black font-semibold shadow-sm',
      primaryBtn: 'bg-white text-black hover:bg-zinc-200'
    },
    amber: {
      text: 'text-amber-300',
      dot: 'bg-amber-400',
      activeNav: 'bg-amber-400 text-black font-semibold',
      primaryBtn: 'bg-amber-400 text-black hover:bg-amber-300'
    },
    green: {
      text: 'text-emerald-300',
      dot: 'bg-emerald-400',
      activeNav: 'bg-emerald-400 text-black font-semibold',
      primaryBtn: 'bg-emerald-400 text-black hover:bg-emerald-300'
    },
    cyan: {
      text: 'text-indigo-300',
      dot: 'bg-indigo-400',
      activeNav: 'bg-indigo-400 text-black font-semibold',
      primaryBtn: 'bg-indigo-400 text-black hover:bg-indigo-300'
    }
  }[themeColor];

  const navItems: Array<{ id: TerminalTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Top', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'map', label: 'World Map', icon: <Globe2 className="w-3.5 h-3.5" /> },
    { id: 'chart', label: 'Stock Charts', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'sectors', label: 'Sectors', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'forex', label: 'Forex Matrix', icon: <DollarSign className="w-3.5 h-3.5" /> }
  ];

  return (
    <header className="sticky top-0 z-40 select-none backdrop-blur-md bg-black/75 border-b border-white/10">
      {/* Main sleek navigation bar (single row on md+, clean stacked search row on mobile) */}
      <div className="max-w-[1680px] mx-auto px-4 lg:px-6 py-2.5 md:py-0 md:h-14 flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 md:gap-3">
        {/* Brand */}
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <span className={`w-2 h-2 rounded-full ${accentStyles.dot}`} />
            <span className={`text-[15px] font-semibold tracking-tight ${accentStyles.text}`}>
              NewsPulse
            </span>
          </button>

          {/* Compact pill nav on desktop */}
          <nav className="hidden xl:flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? accentStyles.activeNav
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Center/Right: Minimalist ⌘K Search Bar + Utilities */}
        <div className="contents md:flex md:items-center md:gap-2.5 md:flex-1 md:justify-end md:max-w-2xl">
          <form onSubmit={handleCommandSubmit} className="relative order-3 md:order-none w-full md:w-auto md:flex-1 md:max-w-sm">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label="Terminal command bar"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Search ticker or command..."
                className="w-full h-9 bg-white/[0.04] hover:bg-white/[0.06] focus:bg-[#0d0d10] border border-white/[0.08] focus:border-white/25 rounded-full pl-9 pr-14 text-xs text-white placeholder:text-zinc-500 outline-none transition-all"
              />
              {commandInput ? (
                <button
                  type="submit"
                  className="absolute right-1.5 px-2.5 py-1 text-[10px] font-medium rounded-full bg-white text-black hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  Go
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex items-center gap-0.5 absolute right-3 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono text-zinc-400 pointer-events-none">
                  ⌘K
                </kbd>
              )}
            </div>

            {commandSuggestions.length > 0 && (
              <div
                data-testid="cmd-suggestions"
                className="absolute left-0 right-0 top-full mt-2 bg-[#0d0d10] border border-white/[0.14] rounded-2xl overflow-hidden z-[60] divide-y divide-white/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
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
                    className="w-full px-3.5 py-2.5 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono font-semibold text-white shrink-0">{match.symbol}</span>
                      <span className="text-zinc-400 truncate">{match.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                      {match.isSp500 && (
                        <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-400/20">
                          S&amp;P 500
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-400 border border-white/[0.08]">
                        {match.exchange}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </form>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

          {/* Refresh pill */}
          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isRefreshing}
            className={`flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              isRefreshing
                ? 'bg-white/10 text-zinc-300 border border-white/15 cursor-wait'
                : `${accentStyles.primaryBtn}`
            }`}
            title="Force Instant Real-Time Refresh across all feeds (Shortcut: F5 or R)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {/* Alert button */}
          <button
            type="button"
            onClick={onOpenAlertModal}
            aria-label="Market alerts"
            className="relative flex items-center justify-center w-9 h-9 rounded-full border border-white/[0.08] bg-white/[0.04] text-zinc-400 hover:text-white hover:border-white/20 transition-colors shrink-0 cursor-pointer"
            title="Real-time Urgent Alerts"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadAlertCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-[9px] font-mono font-semibold text-white flex items-center justify-center tabular-nums">
                {unreadAlertCount}
              </span>
            )}
          </button>

          {/* Audio Toggle */}
          <button
            type="button"
            onClick={onToggleAudio}
            aria-label="Toggle audio alerts"
            className={`hidden sm:flex items-center justify-center w-9 h-9 rounded-full border transition-colors shrink-0 cursor-pointer ${
              audioEnabled
                ? 'border-emerald-400/30 text-emerald-300 bg-emerald-500/10'
                : 'border-white/[0.08] bg-white/[0.04] text-zinc-500 hover:text-zinc-200 hover:border-white/20'
            }`}
            title={audioEnabled ? 'Audio alerts enabled' : 'Audio muted'}
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Optional Auth */}
          {user ? (
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title={`Signed in as ${user.email || 'User'} — Click to sign out`}
              className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:text-white hover:border-white/20 text-xs shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline max-w-[90px] truncate">{user.email?.split('@')[0] || 'Account'}</span>
            </button>
          ) : authConfigured ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              aria-label="Sign in with Google"
              title="Sign in with Google to save watchlist symbols"
              className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:text-white hover:bg-white/[0.08] text-xs font-medium shrink-0 cursor-pointer transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sign in</span>
            </button>
          ) : null}
          </div>
        </div>
      </div>

      {/* Tablet/Mobile Nav Pills Row (visible below xl) */}
      <div className="xl:hidden border-t border-white/[0.06] px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? accentStyles.activeNav
                  : 'text-zinc-400 bg-white/[0.03] border border-white/[0.06] hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Subtle status micro-bar */}
      <div className="border-t border-white/[0.05] bg-black/50">
        <div className="max-w-[1680px] mx-auto px-4 lg:px-6 py-1.5 flex items-center justify-between gap-4 text-[11px] text-zinc-500">
          <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap">
            <span
              data-testid="nyse-market-status"
              title={`Regular Hours: 9:30 AM – 4:00 PM ET (Mon–Fri). Current NY time: ${liveMarketStatus.etTimeLabel}`}
              className="flex items-center gap-1.5 font-mono tabular-nums"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveMarketStatus.nyse === 'OPEN' ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              <span className={liveMarketStatus.nyse === 'OPEN' ? 'text-zinc-200' : 'text-zinc-500'}>
                NYSE {liveMarketStatus.nyse}
              </span>
            </span>

            <span className="text-white/10">·</span>

            <span
              data-testid="nasdaq-market-status"
              title={`Regular Hours: 9:30 AM – 4:00 PM ET (Mon–Fri). Current NY time: ${liveMarketStatus.etTimeLabel}`}
              className="flex items-center gap-1.5 font-mono tabular-nums"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveMarketStatus.nasdaq === 'OPEN' ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              <span className={liveMarketStatus.nasdaq === 'OPEN' ? 'text-zinc-200' : 'text-zinc-500'}>
                NASDAQ {liveMarketStatus.nasdaq}
              </span>
            </span>

            <span className="text-white/10 hidden sm:inline">·</span>
            <span className="hidden sm:inline font-mono">TYO CLOSED</span>
            <span className="text-white/10 hidden sm:inline">·</span>
            <span className="hidden sm:inline font-mono text-zinc-400">FX 24H</span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {/* Sync cadence */}
            <button
              type="button"
              onClick={() => {
                const nextSpeed: StreamSpeed =
                  streamSpeed === 'fast'
                    ? 'normal'
                    : streamSpeed === 'normal'
                    ? 'slow'
                    : streamSpeed === 'slow'
                    ? 'paused'
                    : 'fast';
                onChangeStreamSpeed(nextSpeed);
              }}
              className="flex items-center gap-1.5 font-mono tabular-nums hover:text-zinc-200 transition-colors cursor-pointer"
              title="Cycle sync cadence: 15s, 30s, 60s, or paused"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  streamSpeed === 'paused' ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              />
              <span className="text-zinc-300">
                {streamSpeed === 'fast' && '15s'}
                {streamSpeed === 'normal' && '30s'}
                {streamSpeed === 'slow' && '60s'}
                {streamSpeed === 'paused' && 'Paused'}
              </span>
              {lastRefreshTime && (
                <span className="hidden md:inline text-zinc-500">· {lastRefreshTime}</span>
              )}
            </button>

            {/* Timezone + Clock */}
            <div className="hidden sm:flex items-center gap-1.5 font-mono tabular-nums">
              <Clock className="w-3 h-3 text-zinc-500" />
              {(['EST', 'GMT', 'JST'] as const).map((tz) => (
                <button
                  key={tz}
                  type="button"
                  onClick={() => setTimezone(tz)}
                  className={`cursor-pointer transition-colors ${
                    timezone === tz ? 'text-white font-medium' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {tz}
                </button>
              ))}
              <span className="text-zinc-300 ml-1">{time}</span>
            </div>

            {/* Subtle accent switcher */}
            <div className="hidden lg:flex items-center gap-1.5">
              {(
                [
                  { id: 'monochrome', label: 'Obsidian White', color: 'bg-white' },
                  { id: 'cyan', label: 'Indigo Glow', color: 'bg-indigo-400' },
                  { id: 'green', label: 'Emerald', color: 'bg-emerald-400' },
                  { id: 'amber', label: 'Warm Amber', color: 'bg-amber-400' }
                ] as const
              ).map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  onClick={() => onThemeChange(swatch.id)}
                  className={`w-2 h-2 rounded-full ${swatch.color} transition-all cursor-pointer ${
                    themeColor === swatch.id
                      ? 'ring-2 ring-white/40 ring-offset-1 ring-offset-black scale-110'
                      : 'opacity-40 hover:opacity-80'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
