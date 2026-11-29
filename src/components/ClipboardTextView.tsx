import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ClipboardPaste,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  PictureInPicture2,
  Volume2,
} from 'lucide-react';
import {
  SOURCE_LANGUAGES,
  TARGET_LANGUAGES,
  TONE_PRESETS,
  getLanguageLabel,
  getSpeechLang,
} from '../constants/languages';
import {
  TextTranslationResponse,
  TonePreset,
  TranslationConfig,
  TranslationEntry,
} from '../types/translator';

interface ClipboardTextViewProps {
  config: TranslationConfig;
  onUpdateConfig: (patch: Partial<TranslationConfig>) => void;
  onSwapLanguages: () => void;
  onNewTranslation: (entry: Omit<TranslationEntry, 'id' | 'timestamp' | 'pinned'>) => void;
  isPipOpen: boolean;
  onTogglePip: () => void;
}

export function ClipboardTextView({
  config,
  onUpdateConfig,
  onSwapLanguages,
  onNewTranslation,
  isPipOpen,
  onTogglePip,
}: ClipboardTextViewProps) {
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [alternativeText, setAlternativeText] = useState('');
  const [detectedLang, setDetectedLang] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [watchClipboard, setWatchClipboard] = useState(false);
  const [clipboardStatus, setClipboardStatus] = useState<string>(
    'Aktifkan pemantau agar teks yang disalin dari aplikasi lain langsung diterjemahkan.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const lastClipboardRef = useRef('');
  const lastTranslatedQueryRef = useRef('');

  const runTranslate = useCallback(
    async (textToTranslate: string, mode: 'clipboard' | 'manual') => {
      const trimmed = textToTranslate.trim();
      if (!trimmed) {
        setTranslatedText('');
        setAlternativeText('');
        setDetectedLang('');
        return;
      }

      const queryKey = `${config.sourceLang}:${config.targetLang}:${config.tone}:${trimmed}`;
      if (lastTranslatedQueryRef.current === queryKey) return;
      lastTranslatedQueryRef.current = queryKey;

      setIsTranslating(true);
      setErrorMsg(null);

      try {
        const res = await fetch('/api/translate-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: trimmed,
            sourceLang: config.sourceLang,
            targetLang: config.targetLang,
            tone: config.tone,
          }),
        });

        const data = (await res.json()) as TextTranslationResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Gagal menerjemahkan teks.');
        }

        setTranslatedText(data.translatedText);
        setAlternativeText(data.alternativePhrasing ?? '');
        setDetectedLang(data.detectedLang || config.sourceLang);

        onNewTranslation({
          mode,
          detectedSourceLang: data.detectedLang || config.sourceLang,
          targetLang: config.targetLang,
          sourceText: trimmed,
          translatedText: data.translatedText,
          alternativePhrasing: data.alternativePhrasing,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat menerjemahkan.');
      } finally {
        setIsTranslating(false);
      }
    },
    [config.sourceLang, config.targetLang, config.tone, onNewTranslation]
  );

  // Auto-translate with 500ms debounce when typing or language changes
  useEffect(() => {
    if (!sourceText.trim()) {
      setTranslatedText('');
      setAlternativeText('');
      return;
    }
    const timer = window.setTimeout(() => {
      void runTranslate(sourceText, 'manual');
    }, 500);
    return () => window.clearTimeout(timer);
  }, [sourceText, config.sourceLang, config.targetLang, config.tone, runTranslate]);

  const checkClipboardOnce = useCallback(async () => {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      setClipboardStatus('Browser tidak mendukung pembacaan clipboard otomatis.');
      setWatchClipboard(false);
      return;
    }

    try {
      const clip = await navigator.clipboard.readText();
      const cleaned = clip.trim();
      if (cleaned && cleaned !== lastClipboardRef.current) {
        lastClipboardRef.current = cleaned;
        setSourceText(cleaned);
        setClipboardStatus(
          `Teks baru terdeteksi dari clipboard · ${new Date().toLocaleTimeString('id-ID', {
            hour12: false,
          })}`
        );
        void runTranslate(cleaned, 'clipboard');
      }
    } catch {
      setClipboardStatus(
        'Izin clipboard memerlukan fokus jendela atau klik tombol "Tempel Clipboard".'
      );
    }
  }, [runTranslate]);

  // Monitor clipboard on window focus and optional interval when enabled
  useEffect(() => {
    if (!watchClipboard) return;

    void checkClipboardOnce();
    const onFocus = () => {
      void checkClipboardOnce();
    };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(() => {
      if (document.hasFocus()) {
        void checkClipboardOnce();
      }
    }, 1500);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [watchClipboard, checkClipboardOnce]);

  const handleManualPaste = async () => {
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        lastClipboardRef.current = text.trim();
        setSourceText(text);
        void runTranslate(text, 'clipboard');
      } else {
        setErrorMsg('Clipboard Anda saat ini kosong atau tidak berisi teks.');
      }
    } catch {
      setErrorMsg('Akses clipboard ditolak browser. Tempel langsung (Ctrl+V) ke kotak kiri.');
    }
  };

  const handleCopy = () => {
    if (!translatedText) return;
    navigator.clipboard.writeText(translatedText).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSpeak = () => {
    if (!translatedText || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(translatedText);
    utter.lang = getSpeechLang(config.targetLang);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Control Strip */}
      <div className="px-5 py-3.5 bg-[#131A26]/88 backdrop-blur-sm border-b border-slate-400/15 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Bahasa sumber"
            value={config.sourceLang}
            onChange={(e) => onUpdateConfig({ sourceLang: e.target.value })}
            className="bg-[#0B0F17] border border-slate-400/20 rounded-lg px-3 py-2 text-xs font-medium text-slate-100 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            {SOURCE_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onSwapLanguages}
            disabled={config.sourceLang === 'auto'}
            title="Tukar bahasa"
            className="p-2 rounded-lg bg-[#0B0F17] border border-slate-400/20 text-slate-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <select
            aria-label="Bahasa tujuan"
            value={config.targetLang}
            onChange={(e) => onUpdateConfig({ targetLang: e.target.value })}
            className="bg-[#0B0F17] border border-slate-400/20 rounded-lg px-3 py-2 text-xs font-medium text-slate-100 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            {TARGET_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                Ke: {lang.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Gaya terjemahan"
            value={config.tone}
            onChange={(e) => onUpdateConfig({ tone: e.target.value as TonePreset })}
            className="bg-[#0B0F17] border border-slate-400/20 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            {TONE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                Gaya: {preset.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setWatchClipboard((v) => !v)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              watchClipboard
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#192231] border-slate-400/20 text-slate-200 hover:bg-[#232F44]'
            }`}
          >
            {watchClipboard ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{watchClipboard ? 'Pantau Clipboard Aktif' : 'Pantau Clipboard Otomatis'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleManualPaste()}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Tempel Clipboard</span>
          </button>

          <button
            type="button"
            onClick={onTogglePip}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>{isPipOpen ? 'Mengambang Aktif' : 'Jendela Mengambang'}</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 p-5 flex flex-col gap-4 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>{clipboardStatus}</span>
          {detectedLang && (
            <span className="font-mono text-slate-300">
              Terdeteksi: {getLanguageLabel(detectedLang)}
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 min-h-[340px] grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Source Text Pane */}
          <div className="flex flex-col bg-[#131A26]/88 backdrop-blur-sm border border-slate-400/15 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-400/12 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Teks Sumber ({getLanguageLabel(config.sourceLang)})
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {sourceText.length} karakter
                </span>
                {sourceText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceText('');
                      setTranslatedText('');
                      setAlternativeText('');
                    }}
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Bersihkan</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Salin teks dari aplikasi lain (Ctrl+C) atau ketik/tempel di sini untuk auto-translate seketika..."
              className="flex-1 w-full bg-transparent p-4 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none"
            />
          </div>

          {/* Target Output Pane */}
          <div className="flex flex-col bg-[#131A26]/88 backdrop-blur-sm border border-slate-400/15 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-400/12 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Terjemahan ({getLanguageLabel(config.targetLang)})
              </span>
              <span className="text-xs text-slate-400">
                {isTranslating ? 'Menerjemahkan...' : translatedText ? 'Siap' : 'Menunggu input'}
              </span>
            </div>

            <div className="flex-1 p-4 overflow-y-auto flex flex-col justify-between gap-4">
              {translatedText ? (
                <div className="space-y-4">
                  <div className="text-[17px] leading-relaxed font-medium text-slate-50 whitespace-pre-wrap">
                    {translatedText}
                  </div>
                  {alternativeText && (
                    <div className="pt-3 border-t border-slate-400/12 space-y-1">
                      <div className="text-xs text-slate-400">Alternatif Ungkapan</div>
                      <div className="text-sm text-slate-300 leading-relaxed">
                        {alternativeText}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-sm text-slate-500 leading-relaxed">
                  Hasil terjemahan akan muncul otomatis setelah Anda menempel atau mengetik teks.
                </div>
              )}

              <div className="pt-3 border-t border-slate-400/12 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!translatedText}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-xs font-medium text-slate-200 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Tersalin' : 'Salin Hasil'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSpeak}
                  disabled={!translatedText}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-xs font-medium text-slate-200 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Bacakan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
