import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Copy,
  Crop,
  ImagePlus,
  MonitorPlay,
  MonitorStop,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  ScanText,
  Volume2,
} from 'lucide-react';
import {
  INTERVAL_OPTIONS,
  SOURCE_LANGUAGES,
  TARGET_LANGUAGES,
  TONE_PRESETS,
  getLanguageLabel,
  getSpeechLang,
} from '../constants/languages';
import {
  ImageTranslationResponse,
  RegionBox,
  TonePreset,
  TranslationConfig,
  TranslationEntry,
} from '../types/translator';
import { captureRegionFrame, computeSignatureDiffPercent } from '../utils/imageDiff';

interface ScreenTranslatorViewProps {
  config: TranslationConfig;
  onUpdateConfig: (patch: Partial<TranslationConfig>) => void;
  onSwapLanguages: () => void;
  isAutoActive: boolean;
  onSetAutoActive: (active: boolean) => void;
  latestEntry: TranslationEntry | null;
  onNewTranslation: (entry: Omit<TranslationEntry, 'id' | 'timestamp' | 'pinned'>) => void;
  onTogglePinLatest: () => void;
  isPipOpen: boolean;
  onTogglePip: () => void;
  isTranslating: boolean;
  onSetTranslating: (v: boolean) => void;
  registerTranslateNowHandler: (fn: () => void) => void;
}

export function ScreenTranslatorView({
  config,
  onUpdateConfig,
  onSwapLanguages,
  isAutoActive,
  onSetAutoActive,
  latestEntry,
  onNewTranslation,
  onTogglePinLatest,
  isPipOpen,
  onTogglePip,
  isTranslating,
  onSetTranslating,
  registerTranslateNowHandler,
}: ScreenTranslatorViewProps) {
  const [mediaSourceType, setMediaSourceType] = useState<'none' | 'stream' | 'image'>('none');
  const [staticImageUrl, setStaticImageUrl] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionBox | null>(null);
  const [dragDraft, setDragDraft] = useState<RegionBox | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanStatusText, setScanStatusText] = useState<string>('Belum ada layar yang dibagikan');
  const [mediaDimensions, setMediaDimensions] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [copied, setCopied] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hashCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSignatureRef = useRef<Uint8Array | null>(null);
  const inFlightRef = useRef(false);

  // Lazy-create offscreen canvases
  useEffect(() => {
    captureCanvasRef.current = document.createElement('canvas');
    hashCanvasRef.current = document.createElement('canvas');
  }, []);

  const stopScreenShare = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (staticImageUrl) {
      URL.revokeObjectURL(staticImageUrl);
      setStaticImageUrl(null);
    }
    setMediaSourceType('none');
    setRegion(null);
    setMediaDimensions({ w: 0, h: 0 });
    lastSignatureRef.current = null;
    onSetAutoActive(false);
    setScanStatusText('Berbagi layar dihentikan');
  }, [onSetAutoActive, staticImageUrl]);

  // Attach stream whenever video element mounts
  useEffect(() => {
    if (mediaSourceType === 'stream' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => undefined);
    }
  }, [mediaSourceType]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const performCaptureAndTranslate = useCallback(
    async (forceTranslate: boolean) => {
      if (inFlightRef.current) return;
      if (mediaSourceType === 'none') return;

      const sourceEl =
        mediaSourceType === 'stream' ? videoRef.current : imageRef.current;
      if (!sourceEl || !captureCanvasRef.current || !hashCanvasRef.current) return;

      const frame = captureRegionFrame(
        sourceEl,
        region,
        captureCanvasRef.current,
        hashCanvasRef.current
      );
      if (!frame || !frame.base64) return;

      const diffPercent = computeSignatureDiffPercent(
        lastSignatureRef.current,
        frame.signature
      );

      if (!forceTranslate && diffPercent < config.sensitivity) {
        const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });
        setScanStatusText(`Area tidak berubah (${diffPercent.toFixed(1)}%) · ${nowStr}`);
        return;
      }

      inFlightRef.current = true;
      onSetTranslating(true);
      setErrorMsg(null);
      setScanStatusText('Membaca dan menerjemahkan area terpilih...');

      try {
        const res = await fetch('/api/translate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.base64,
            mimeType: frame.mimeType,
            sourceLang: config.sourceLang,
            targetLang: config.targetLang,
            tone: config.tone,
          }),
        });

        const data = (await res.json()) as ImageTranslationResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memproses gambar.');
        }

        lastSignatureRef.current = frame.signature;
        const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });

        if (!data.hasText || !data.translatedText.trim()) {
          setScanStatusText(`Tidak ada teks terbaca di area · ${nowStr}`);
          return;
        }

        setScanStatusText(`Diperbarui otomatis · ${nowStr}`);
        onNewTranslation({
          mode: 'screen',
          detectedSourceLang: data.detectedLang || config.sourceLang,
          targetLang: config.targetLang,
          sourceText: data.sourceText,
          translatedText: data.translatedText,
          notes: data.notes,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
        setErrorMsg(msg);
        setScanStatusText('Terjemahan tertunda karena kendala koneksi');
      } finally {
        inFlightRef.current = false;
        onSetTranslating(false);
      }
    },
    [
      config.sensitivity,
      config.sourceLang,
      config.targetLang,
      config.tone,
      mediaSourceType,
      onNewTranslation,
      onSetTranslating,
      region,
    ]
  );

  // Register immediate trigger for Floating PiP window button
  useEffect(() => {
    registerTranslateNowHandler(() => {
      void performCaptureAndTranslate(true);
    });
  }, [performCaptureAndTranslate, registerTranslateNowHandler]);

  // Auto-translate interval loop
  useEffect(() => {
    if (!isAutoActive || mediaSourceType !== 'stream') return;

    const timer = window.setInterval(() => {
      void performCaptureAndTranslate(false);
    }, config.intervalMs);

    return () => window.clearInterval(timer);
  }, [config.intervalMs, isAutoActive, mediaSourceType, performCaptureAndTranslate]);

  const startScreenShare = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setErrorMsg(
        'Browser atau jendela saat ini belum mendukung berbagi layar langsung. Anda tetap bisa menempel screenshot (Ctrl+V) atau mengunggah gambar.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (staticImageUrl) {
        URL.revokeObjectURL(staticImageUrl);
        setStaticImageUrl(null);
      }

      streamRef.current = stream;
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          stopScreenShare();
        });
      }

      setMediaSourceType('stream');
      setRegion(null);
      lastSignatureRef.current = null;
      onSetAutoActive(true);
      setScanStatusText('Layar aktif — seret kotak untuk memilih area teks');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setErrorMsg(
          'Izin tangkap layar dibatalkan atau dibatasi oleh iframe browser. Gunakan tombol Unggah / Tempel Screenshot (Ctrl+V) sebagai alternatif instan.'
        );
      } else {
        setErrorMsg('Tidak dapat memulai tangkap layar. Pastikan izin layar diberikan.');
      }
    }
  };

  const loadImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (staticImageUrl) {
        URL.revokeObjectURL(staticImageUrl);
      }
      const url = URL.createObjectURL(file);
      setStaticImageUrl(url);
      setMediaSourceType('image');
      setRegion(null);
      lastSignatureRef.current = null;
      onSetAutoActive(false);
      setErrorMsg(null);
      setScanStatusText('Screenshot dimuat — seret kotak pada teks untuk auto-translate');
    },
    [onSetAutoActive, staticImageUrl]
  );

  // Support Ctrl+V paste screenshot directly from clipboard
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            loadImageFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [loadImageFile]);

  // Pointer marquee selection handlers
  const getRelativePoint = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePoint(e.clientX, e.clientY);
    setDragStart(pt);
    setDragDraft({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getRelativePoint(e.clientX, e.clientY);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const width = Math.abs(pt.x - dragStart.x);
    const height = Math.abs(pt.y - dragStart.y);
    setDragDraft({ x, y, width, height });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalDraft = dragDraft;
    setDragStart(null);
    setDragDraft(null);

    if (finalDraft && finalDraft.width > 0.02 && finalDraft.height > 0.02) {
      setRegion(finalDraft);
      lastSignatureRef.current = null;
      // Wait 1 tick for state update, then trigger immediate translation of the chosen region
      window.setTimeout(() => {
        void performCaptureAndTranslate(true);
      }, 40);
    }
  };

  const activeBox = dragDraft ?? region;

  const selectedPixelStats =
    region && mediaDimensions.w > 0
      ? `${Math.round(region.width * mediaDimensions.w)} × ${Math.round(region.height * mediaDimensions.h)} px`
      : mediaDimensions.w > 0
        ? `Seluruh layar (${mediaDimensions.w} × ${mediaDimensions.h} px)`
        : null;

  const handleCopy = () => {
    if (!latestEntry?.translatedText) return;
    navigator.clipboard.writeText(latestEntry.translatedText).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSpeak = () => {
    if (!latestEntry?.translatedText || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(latestEntry.translatedText);
    utter.lang = getSpeechLang(latestEntry.targetLang);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Workspace Top Control Strip */}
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
            className="p-2 rounded-lg bg-[#0B0F17] border border-slate-400/20 text-slate-300 hover:text-white hover:border-slate-400/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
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

          <select
            aria-label="Interval pindai"
            value={config.intervalMs}
            onChange={(e) => onUpdateConfig({ intervalMs: Number(e.target.value) })}
            className="bg-[#0B0F17] border border-slate-400/20 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            {INTERVAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Tiap {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePip}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isPipOpen
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                : 'bg-[#192231] text-slate-200 border-slate-400/20 hover:bg-[#232F44]'
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isPipOpen ? 'Mengambang Aktif' : 'Jendela Mengambang'}</span>
          </button>

          {mediaSourceType === 'stream' ? (
            <button
              type="button"
              onClick={stopScreenShare}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600/90 hover:bg-rose-600 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MonitorStop className="w-3.5 h-3.5 shrink-0" />
              <span>Hentikan Berbagi</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startScreenShare()}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
              <span>Bagikan Layar Aplikasi</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col xl:flex-row">
        {/* Left: Interactive Capture & Region Selection Canvas */}
        <div className="flex-1 min-w-0 p-5 flex flex-col gap-3 overflow-hidden">
          {errorMsg && (
            <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed">
              {errorMsg}
            </div>
          )}

          {/* Stage Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate">{scanStatusText}</span>
              {selectedPixelStats && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-300 shrink-0">{selectedPixelStats}</span>
                </>
              )}
            </div>

            {mediaSourceType !== 'none' && (
              <div className="flex items-center gap-2 shrink-0">
                {region && (
                  <button
                    type="button"
                    onClick={() => {
                      setRegion(null);
                      lastSignatureRef.current = null;
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#192231] border border-slate-400/20 text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Area</span>
                  </button>
                )}

                {mediaSourceType === 'stream' && (
                  <button
                    type="button"
                    onClick={() => onSetAutoActive(!isAutoActive)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAutoActive
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-[#192231] border-slate-400/20 text-slate-200'
                    }`}
                  >
                    {isAutoActive ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Jeda Auto</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Mulai Auto</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void performCaptureAndTranslate(true)}
                  disabled={isTranslating}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ScanText className="w-3 h-3" />
                  <span>{isTranslating ? 'Memproses...' : 'Terjemahkan Sekarang'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Media Viewport */}
          <div className="flex-1 min-h-[320px] rounded-xl bg-[#0E141F]/55 backdrop-blur-[2px] border border-slate-400/15 flex items-center justify-center overflow-hidden p-3 relative">
            {mediaSourceType === 'none' ? (
              <>
                <img
                  src="/src/assets/images/veo_vertical_rainbow_bg_1795979231515.jpg"
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-75 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-[#0B0F17]/75 via-[#0B0F17]/60 to-[#0B0F17]/88 pointer-events-none"
                />
                <div className="relative z-10 max-w-lg text-center px-4 py-8 flex flex-col items-center gap-5">
                <div className="w-12 h-12 rounded-xl bg-[#192231] border border-slate-400/20 flex items-center justify-center text-[#3B82F6]">
                  <Crop className="w-6 h-6" />
                </div>

                <div className="space-y-2">
                  <h1 className="font-display text-xl font-semibold text-slate-100 text-balance">
                    Pilih Area Layar &amp; Terjemahkan Otomatis
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Bagikan jendela aplikasi lain (game, chat, PDF, atau video), lalu seret kotak
                    pada teks yang ingin diterjemahkan. Aktifkan jendela mengambang agar hasil
                    terjemahan selalu tampil di atas aplikasi target.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void startScreenShare()}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MonitorPlay className="w-4 h-4" />
                    <span>Bagikan Layar Aplikasi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Unggah / Tempel Gambar</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) loadImageFile(file);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="text-xs text-slate-300 flex flex-wrap items-center justify-center gap-2">
                  <span>1. Bagikan Jendela</span>
                  <span aria-hidden="true">·</span>
                  <span>2. Seret Kotak Area</span>
                  <span aria-hidden="true">·</span>
                  <span>3. Buka Jendela Mengambang</span>
                </div>
                </div>
              </>
            ) : (
              <div className="relative inline-flex max-w-full max-h-full select-none">
                {mediaSourceType === 'stream' ? (
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setMediaDimensions({ w: v.videoWidth, h: v.videoHeight });
                    }}
                    className="max-w-full max-h-[calc(100vh-250px)] w-auto h-auto rounded-lg block"
                  />
                ) : (
                  staticImageUrl && (
                    <img
                      ref={imageRef}
                      src={staticImageUrl}
                      alt="Tangkapan layar aplikasi untuk diterjemahkan"
                      referrerPolicy="no-referrer"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setMediaDimensions({ w: img.naturalWidth, h: img.naturalHeight });
                      }}
                      className="max-w-full max-h-[calc(100vh-250px)] w-auto h-auto rounded-lg block"
                    />
                  )
                )}

                {/* Interactive Marquee Selection Overlay */}
                <div
                  ref={overlayRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className="absolute inset-0 cursor-crosshair touch-none rounded-lg overflow-hidden"
                >
                  {activeBox && (
                    <>
                      {/* Subtle dimmed mask outside selected box using 4 rectangles */}
                      <div
                        className="absolute inset-x-0 top-0 bg-black/45 pointer-events-none"
                        style={{ height: `${activeBox.y * 100}%` }}
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 bg-black/45 pointer-events-none"
                        style={{ top: `${(activeBox.y + activeBox.height) * 100}%` }}
                      />
                      <div
                        className="absolute left-0 bg-black/45 pointer-events-none"
                        style={{
                          top: `${activeBox.y * 100}%`,
                          height: `${activeBox.height * 100}%`,
                          width: `${activeBox.x * 100}%`,
                        }}
                      />
                      <div
                        className="absolute right-0 bg-black/45 pointer-events-none"
                        style={{
                          top: `${activeBox.y * 100}%`,
                          height: `${activeBox.height * 100}%`,
                          left: `${(activeBox.x + activeBox.width) * 100}%`,
                        }}
                      />

                      {/* Selection Border Box */}
                      <div
                        className="absolute border-2 border-[#3B82F6] shadow-[0_0_0_1px_rgba(11,15,23,0.8)] pointer-events-none"
                        style={{
                          left: `${activeBox.x * 100}%`,
                          top: `${activeBox.y * 100}%`,
                          width: `${activeBox.width * 100}%`,
                          height: `${activeBox.height * 100}%`,
                        }}
                      >
                        <div className="absolute -top-6 left-0 px-2 py-0.5 rounded bg-[#3B82F6] text-white text-[11px] font-medium whitespace-nowrap">
                          Area Terjemahan
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Translation Output Panel */}
        <section
          aria-label="Hasil terjemahan layar"
          className="w-full xl:w-[390px] shrink-0 bg-[#131A26]/88 backdrop-blur-sm border-t xl:border-t-0 xl:border-l border-slate-400/15 p-5 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col gap-4 min-h-0 overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-400/12">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Hasil Terjemahan
              </h2>
              {latestEntry && (
                <span className="text-xs text-slate-400 font-mono truncate">
                  {getLanguageLabel(latestEntry.detectedSourceLang)} →{' '}
                  {getLanguageLabel(latestEntry.targetLang)} ·{' '}
                  {new Date(latestEntry.timestamp).toLocaleTimeString('id-ID', {
                    hour12: false,
                  })}
                </span>
              )}
            </div>

            {latestEntry ? (
              <div className="flex flex-col gap-4">
                <div className="text-[17px] leading-relaxed font-medium text-slate-50 whitespace-pre-wrap">
                  {latestEntry.translatedText}
                </div>

                {latestEntry.notes && (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Catatan: {latestEntry.notes}
                  </p>
                )}

                <div className="pt-3 border-t border-slate-400/12 space-y-1.5">
                  <div className="text-xs text-slate-400">Teks Asli Terdeteksi</div>
                  <div className="text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">
                    {latestEntry.sourceText}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-10 text-sm text-slate-400 leading-relaxed">
                Hasil terjemahan dari area layar yang Anda pilih akan muncul di sini dan otomatis
                tersinkron ke jendela mengambang.
              </div>
            )}
          </div>

          {/* Action Bar */}
          <div className="pt-3 border-t border-slate-400/12 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!latestEntry?.translatedText}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-xs font-medium text-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>

            <button
              type="button"
              onClick={handleSpeak}
              disabled={!latestEntry?.translatedText}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-xs font-medium text-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Bacakan</span>
            </button>

            <button
              type="button"
              onClick={onTogglePinLatest}
              disabled={!latestEntry}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                latestEntry?.pinned
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#60A5FA]'
                  : 'bg-[#192231] hover:bg-[#232F44] border-slate-400/20 text-slate-200'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{latestEntry?.pinned ? 'Disematkan' : 'Sematkan'}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
