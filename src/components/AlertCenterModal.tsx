/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  Trash2,
  Clock
} from 'lucide-react';
import { playTerminalAlertSound } from '../data/marketData';

export interface UrgentAlert {
  id: string;
  title: string;
  message: string;
  urgency: 'CRITICAL' | 'HIGH';
  timestamp: string;
  symbol?: string;
  action?: string;
}

interface AlertCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: UrgentAlert[];
  onClearAlerts: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  notificationsEnabled: boolean;
  onRequestNotifications: () => void;
  onSelectStock: (symbol: string) => void;
  volatilityThreshold: number;
  onUpdateThreshold: (val: number) => void;
}

export const AlertCenterModal: React.FC<AlertCenterModalProps> = ({
  isOpen,
  onClose,
  alerts,
  onClearAlerts,
  audioEnabled,
  onToggleAudio,
  notificationsEnabled,
  onRequestNotifications,
  onSelectStock,
  volatilityThreshold,
  onUpdateThreshold
}) => {
  if (!isOpen) return null;

  const handleTestSound = (type: 'warning' | 'critical') => {
    playTerminalAlertSound(type);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-[#0a0a0a] border border-white/[0.12] rounded-2xl max-w-xl w-full flex flex-col max-h-[85vh] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white tracking-tight">
                Alert Dispatcher
              </h3>
              <p className="text-xs text-zinc-400">
                Audio chimes and desktop notifications for market shocks
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-2 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Bar */}
        <div className="p-5 bg-black/40 border-b border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08] flex flex-col justify-between">
            <div>
              <span className="text-[11px] text-zinc-400 block font-medium">Desktop Notifications</span>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                Receive browser alerts when high-volatility events break.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequestNotifications}
              className={`mt-3 py-2 px-3 rounded-full font-medium text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                notificationsEnabled
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-white text-black hover:bg-zinc-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{notificationsEnabled ? 'Active' : 'Enable Notifications'}</span>
            </button>
          </div>

          <div className="p-4 bg-[#111111] rounded-xl border border-white/[0.08] flex flex-col justify-between">
            <div>
              <span className="text-[11px] text-zinc-400 block font-medium">Audio Chimes</span>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                Synthesized chime cues during rapid session spikes.
              </p>
            </div>

            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                onClick={onToggleAudio}
                className={`flex-1 py-2 px-3 rounded-full font-medium text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  audioEnabled
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-white/[0.04] text-zinc-300 border border-white/[0.08] hover:text-white'
                }`}
              >
                {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{audioEnabled ? 'On' : 'Muted'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTestSound('critical')}
                className="py-2 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-xs border border-white/[0.08] cursor-pointer transition-colors"
              >
                Test
              </button>
            </div>
          </div>
        </div>

        {/* Volatility Threshold Slider */}
        <div className="px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between text-xs tabular-nums">
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Volatility threshold</span>
            <span className="font-mono font-semibold text-white">&gt;{volatilityThreshold}%</span>
          </div>
          <input
            type="range"
            min={50}
            max={95}
            step={5}
            value={volatilityThreshold}
            onChange={(e) => onUpdateThreshold(parseInt(e.target.value, 10))}
            className="w-40 accent-indigo-400"
          />
        </div>

        {/* Alert Stream Feed */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-1 tabular-nums">
            <span className="font-medium">Active Dispatches ({alerts.length})</span>
            {alerts.length > 0 && (
              <button
                type="button"
                onClick={onClearAlerts}
                className="text-rose-400 hover:text-rose-300 flex items-center gap-1 text-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear all
              </button>
            )}
          </div>

          {alerts.length === 0 ? (
            <div className="p-10 text-center text-zinc-500 text-xs border border-dashed border-white/[0.08] rounded-xl">
              No active market shock alerts. Background monitoring is live.
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 rounded-xl bg-[#111111] border border-white/[0.08] hover:border-white/[0.16] transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 text-[10px] font-medium shrink-0">
                      {alert.urgency}
                    </span>
                    <h4 className="text-xs font-semibold text-white truncate">{alert.title}</h4>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-500 flex items-center gap-1 tabular-nums shrink-0">
                    <Clock className="w-3 h-3" /> {alert.timestamp}
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">{alert.message}</p>

                {alert.symbol && (
                  <div className="mt-3 flex items-center gap-2 text-xs font-mono">
                    <span className="text-zinc-500">Asset</span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectStock(alert.symbol!);
                        onClose();
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-white/[0.06] text-white font-medium hover:bg-white/[0.12] transition-colors cursor-pointer"
                    >
                      {alert.symbol} →
                    </button>
                    {alert.action && (
                      <span className="text-zinc-300 px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/[0.08]">
                        {alert.action}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-white/[0.06] border border-white/[0.1] text-white text-xs font-medium hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
