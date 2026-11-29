/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  FilePlus2,
  Link2,
  FileText,
  AlertCircle,
  Loader2,
  Zap,
  Globe,
} from 'lucide-react';
import {
  DEFAULT_MANUAL_SOURCE,
  MANUAL_SECTOR_OPTIONS,
  ManualInjectionMode,
  ManualNewsInjectRequest,
  validatePublicHttpUrl,
} from '../utils/manualNews';
import { NewsItem } from '../utils/volatilityEngine';

export interface ManualInjectSubmitResult {
  ok: boolean;
  item?: NewsItem;
  extractionStatus?: 'DIRECT' | 'EXTRACTED' | 'FALLBACK';
  extractionMessage?: string;
  error?: string;
}

interface InjectNewsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: ManualNewsInjectRequest) => Promise<ManualInjectSubmitResult>;
  onSuccess?: (result: ManualInjectSubmitResult) => void;
}

export const InjectNewsModal: React.FC<InjectNewsModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  onSuccess,
}) => {
  const [mode, setMode] = useState<ManualInjectionMode>('text');
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('');
  const [source, setSource] = useState('');
  const [sector, setSector] = useState('');
  const [tickers, setTickers] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const resetForm = () => {
    setHeadline('');
    setBody('');
    setUrl('');
    setSource('');
    setSector('');
    setTickers('');
    setErrorMsg(null);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'text') {
      if (!headline.trim() || !body.trim()) {
        setErrorMsg('Please enter both a Headline and Article / News Body.');
        return;
      }
    } else {
      const check = validatePublicHttpUrl(url);
      if (!check.ok) {
        setErrorMsg(check.error);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload: ManualNewsInjectRequest = {
        mode,
        headline: headline.trim() || undefined,
        body: body.trim() || undefined,
        url: mode === 'url' ? url.trim() : undefined,
        source: source.trim() || undefined,
        sector: sector.trim() || undefined,
        tickers: tickers.trim() || undefined,
      };

      const res = await onSubmit(payload);
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to score and inject news item.');
        return;
      }

      resetForm();
      onSuccess?.(res);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected error injecting story.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inject-news-modal-title"
    >
      <div className="w-full max-w-xl bg-[#0f1216] border border-[#ff9900]/70 rounded-[2px] overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-4 py-2.5 bg-[#08090a] border-b border-[#262c36] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1 rounded-[2px] bg-[#ff9900]/15 text-[#ff9900] border border-[#ff9900]/40">
              <FilePlus2 className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="inject-news-modal-title"
                className="text-xs sm:text-sm font-bold text-[#ff9900] uppercase tracking-wider"
              >
                NewsPulse Wire Injection Desk
              </h3>
              <p className="text-[11px] text-gray-400">
                Score, tag, &amp; rank custom breaking copy or external article URLs alongside live RSS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close inject news modal"
            className="p-1 rounded-[2px] text-gray-400 hover:text-white hover:bg-[#14181f] border border-transparent hover:border-[#262c36] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 py-2 bg-[#08090a] border-b border-[#262c36] flex items-center gap-1.5">
          <button
            type="button"
            data-testid="inject-mode-text"
            onClick={() => {
              setMode('text');
              setErrorMsg(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-[2px] text-[11px] font-bold transition-colors cursor-pointer border ${
              mode === 'text'
                ? 'bg-[#ff9900] text-black border-[#ff9900]'
                : 'bg-[#14181f] text-gray-300 border-[#262c36] hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PASTE HEADLINE &amp; ARTICLE</span>
          </button>
          <button
            type="button"
            data-testid="inject-mode-url"
            onClick={() => {
              setMode('url');
              setErrorMsg(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-[2px] text-[11px] font-bold transition-colors cursor-pointer border ${
              mode === 'url'
                ? 'bg-[#ff9900] text-black border-[#ff9900]'
                : 'bg-[#14181f] text-gray-300 border-[#262c36] hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>PASTE URL</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
          {errorMsg && (
            <div
              data-testid="inject-news-error"
              className="p-2 rounded-[2px] bg-[#ff3b30]/10 border border-[#ff3b30]/50 text-[#ff3b30] flex items-start gap-2 text-[11px]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'url' && (
            <div>
              <label
                htmlFor="inject-article-url"
                className="block text-[10px] font-bold text-[#38bdf8] uppercase tracking-wider mb-1"
              >
                Article URL (http / https) <span className="text-[#ff3b30]">*</span>
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-2" />
                <input
                  id="inject-article-url"
                  data-testid="inject-url-input"
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://finance.yahoo.com/news/..."
                  required
                  className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] pl-8 pr-2.5 py-1.5 text-xs text-gray-100 placeholder:text-gray-600 outline-none focus:border-[#ff9900]"
                />
              </div>
              <p className="text-[10px] text-gray-500 mt-1">
                NewsPulse fetches and extracts the article headline, summary, and publisher safely on the server, falling back cleanly if the target blocks automated reads.
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="inject-headline"
              className="block text-[10px] font-bold text-gray-300 uppercase tracking-wider mb-1"
            >
              {mode === 'text' ? (
                <>
                  Headline <span className="text-[#ff3b30]">*</span>
                </>
              ) : (
                'Headline Override (Optional)'
              )}
            </label>
            <input
              id="inject-headline"
              data-testid="inject-headline-input"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder={
                mode === 'text'
                  ? 'e.g., Fed Signals Emergency Liquidity Facility for Regional Banks'
                  : 'Leave blank to extract title from article URL'
              }
              required={mode === 'text'}
              maxLength={260}
              className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] px-2.5 py-1.5 text-xs text-gray-100 placeholder:text-gray-600 outline-none focus:border-[#ff9900]"
            />
          </div>

          <div>
            <label
              htmlFor="inject-body"
              className="block text-[10px] font-bold text-gray-300 uppercase tracking-wider mb-1"
            >
              {mode === 'text' ? (
                <>
                  Article / News Body <span className="text-[#ff3b30]">*</span>
                </>
              ) : (
                'Notes / Summary Override (Optional)'
              )}
            </label>
            <textarea
              id="inject-body"
              data-testid="inject-body-input"
              rows={mode === 'text' ? 4 : 3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                mode === 'text'
                  ? 'Paste full article text or breaking wire summary for volatility & time-series trend scoring...'
                  : 'Optional analyst summary or context if the publisher restricts extraction...'
              }
              required={mode === 'text'}
              maxLength={5000}
              className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] px-2.5 py-1.5 text-xs text-gray-100 placeholder:text-gray-600 outline-none focus:border-[#ff9900] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="inject-source"
                className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1"
              >
                Source (Optional)
              </label>
              <input
                id="inject-source"
                data-testid="inject-source-input"
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder={DEFAULT_MANUAL_SOURCE}
                maxLength={80}
                className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] px-2 py-1.5 text-[11px] text-gray-100 placeholder:text-gray-600 outline-none focus:border-[#ff9900]"
              />
            </div>

            <div>
              <label
                htmlFor="inject-sector"
                className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1"
              >
                Sector Tag (Optional)
              </label>
              <select
                id="inject-sector"
                data-testid="inject-sector-select"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] px-2 py-1.5 text-[11px] text-gray-100 outline-none focus:border-[#ff9900] cursor-pointer"
              >
                <option value="">Auto-Detect Sector</option>
                {MANUAL_SECTOR_OPTIONS.map((sec) => (
                  <option key={sec} value={sec} className="bg-[#0f1216] text-gray-200">
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inject-tickers"
                className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1"
              >
                Tickers (Optional)
              </label>
              <input
                id="inject-tickers"
                data-testid="inject-tickers-input"
                type="text"
                value={tickers}
                onChange={(e) => setTickers(e.target.value)}
                placeholder="NVDA, TSLA, SPY"
                maxLength={60}
                className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] px-2 py-1.5 text-[11px] font-mono uppercase text-gray-100 placeholder:text-gray-600 placeholder:normal-case outline-none focus:border-[#ff9900]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#262c36] flex items-center justify-between gap-2">
            <span className="text-[10px] text-gray-500 flex items-center gap-1">
              <Zap className="w-3 h-3 text-[#ff9900]" />
              Runs real volatility, ticker, &amp; time-series alignment scoring
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-3 py-1.5 rounded-[2px] bg-[#14181f] hover:bg-[#1a2029] text-gray-300 border border-[#262c36] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                CANCEL
              </button>
              <button
                type="submit"
                data-testid="inject-submit-button"
                disabled={isSubmitting}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-[#ff9900] hover:bg-[#ffb000] text-black font-bold text-[11px] cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>SCORING &amp; ANALYZING...</span>
                  </>
                ) : (
                  <>
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>INJECT &amp; SCORE</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
