/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  Bell, 
  ShieldAlert, 
  Volume2, 
  VolumeX, 
  X, 
  CheckCircle2, 
  AlertTriangle, 
  Settings, 
  Trash2,
  Clock,
  Sparkles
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
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] max-w-xl w-full flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="p-3 border-b border-[#262c36] bg-[#08090a] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-[2px] bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/40">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#ff9900] uppercase tracking-wider">
                NewsPulse Real-Time Push Notification Dispatcher
              </h3>
              <p className="text-[11px] text-gray-400">
                Automated audio alerts &amp; OS desktop push notifications on market shocks
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1 rounded-[2px] hover:bg-[#14181f] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Bar */}
        <div className="p-3 bg-[#08090a] border-b border-[#262c36] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {/* OS Push Notification Permission */}
          <div className="p-2.5 bg-[#14181f] rounded-[2px] border border-[#262c36] flex flex-col justify-between">
            <div>
              <span className="text-[10px] text-gray-400 block uppercase font-bold">DESKTOP PUSH NOTIFICATIONS</span>
              <p className="text-[11px] text-gray-300 mt-1">
                Receive instant browser background notifications when critical volatility events break.
              </p>
            </div>
            <button
              onClick={onRequestNotifications}
              className={`mt-2 py-1 px-2 rounded-[2px] font-bold text-[11px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                notificationsEnabled
                  ? 'bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/50'
                  : 'bg-[#ff9900] text-black hover:bg-[#ffb000]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{notificationsEnabled ? 'NOTIFICATIONS ACTIVE' : 'ENABLE DESKTOP PUSH'}</span>
            </button>
          </div>

          {/* Audio Chime Configuration */}
          <div className="p-2.5 bg-[#14181f] rounded-[2px] border border-[#262c36] flex flex-col justify-between">
            <div>
              <span className="text-[10px] text-gray-400 block uppercase font-bold">TERMINAL AUDIO CHIMES</span>
              <p className="text-[11px] text-gray-300 mt-1">
                Synthesized multi-tone dual frequency audio alerts for traders during session spikes.
              </p>
            </div>

            <div className="flex items-center gap-2 mt-2">
              <button
                onClick={onToggleAudio}
                className={`flex-1 py-1 px-2 rounded-[2px] font-bold text-[11px] transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                  audioEnabled
                    ? 'bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/50'
                    : 'bg-[#08090a] text-gray-300 border border-[#262c36] hover:text-white'
                }`}
              >
                {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{audioEnabled ? 'SOUND ON' : 'SOUND MUTED'}</span>
              </button>
              <button
                onClick={() => handleTestSound('critical')}
                className="py-1 px-2 rounded-[2px] bg-[#08090a] hover:bg-[#1b2029] text-gray-200 text-[10px] border border-[#262c36] cursor-pointer"
                title="Test synthesized chime"
              >
                TEST CHIME
              </button>
            </div>
          </div>
        </div>

        {/* Volatility Threshold Filter Slider */}
        <div className="px-3 py-2 bg-[#0f1216] border-b border-[#262c36] flex items-center justify-between text-xs tabular-nums">
          <div className="flex items-center gap-2">
            <span className="text-gray-400 text-[11px] font-semibold">ALERT VOLATILITY THRESHOLD:</span>
            <span className="font-mono font-bold text-[#ffb000]">&gt;{volatilityThreshold}%</span>
          </div>
          <input
            type="range"
            min={50}
            max={95}
            step={5}
            value={volatilityThreshold}
            onChange={(e) => onUpdateThreshold(parseInt(e.target.value, 10))}
            className="w-36 accent-[#ff9900]"
          />
        </div>

        {/* Alert Stream Feed */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-gray-400 mb-1 tabular-nums">
            <span className="font-bold">ACTIVE URGENT DISPATCHES ({alerts.length})</span>
            {alerts.length > 0 && (
              <button
                onClick={onClearAlerts}
                className="text-[#ef4444] hover:text-[#ff3b30] flex items-center gap-1 text-[10px] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear All
              </button>
            )}
          </div>

          {alerts.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-xs">
              No pending market shock alerts. Terminal monitoring continues on background feed.
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-2.5 rounded-[2px] bg-[#14181f] border border-[#262c36] hover:border-[#ff9900] transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.2 rounded-[2px] bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/50 text-[9px] font-bold">
                      {alert.urgency}
                    </span>
                    <h4 className="text-xs font-bold text-gray-100">{alert.title}</h4>
                  </div>
                  <span className="text-[10px] font-mono text-gray-400 flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3 text-[#4ea8de]" /> {alert.timestamp}
                  </span>
                </div>

                <p className="text-[11px] text-gray-300 leading-relaxed">{alert.message}</p>

                {alert.symbol && (
                  <div className="mt-2 flex items-center gap-2 text-[10px] font-mono">
                    <span className="text-gray-500">AFFECTED ASSET:</span>
                    <button
                      onClick={() => {
                        onSelectStock(alert.symbol!);
                        onClose();
                      }}
                      className="px-1.5 py-0.5 rounded-[2px] bg-[#ff9900]/15 text-[#ffb000] font-bold hover:underline cursor-pointer"
                    >
                      {alert.symbol} &lt;GO&gt;
                    </button>
                    {alert.action && (
                      <span className="font-bold text-white px-1 py-0.2 rounded-[2px] bg-[#08090a] border border-[#262c36]">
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
        <div className="p-2.5 border-t border-[#262c36] bg-[#08090a] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1 rounded-[2px] bg-[#14181f] border border-[#262c36] text-gray-200 text-xs hover:border-[#ff9900] hover:text-[#ffb000] transition-colors cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      </div>
    </div>
  );
};
