import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardTextView } from './components/ClipboardTextView';
import { CompanionExtensionView } from './components/CompanionExtensionView';
import { HistoryView } from './components/HistoryView';
import { ScreenTranslatorView } from './components/ScreenTranslatorView';
import { Sidebar } from './components/Sidebar';
import { getLanguageLabel } from './constants/languages';
import { TranslationConfig, TranslationEntry, WorkspaceTab } from './types/translator';
import { FloatingPipController } from './utils/pipOverlay';

const CONFIG_STORAGE_KEY = 'layarloka_config_v1';
const HISTORY_STORAGE_KEY = 'layarloka_history_v1';

const DEFAULT_CONFIG: TranslationConfig = {
  sourceLang: 'auto',
  targetLang: 'id',
  tone: 'natural',
  intervalMs: 2500,
  sensitivity: 2.5,
};

function loadSavedConfig(): TranslationConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<TranslationConfig>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadSavedHistory(): TranslationEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TranslationEntry[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('screen');
  const [config, setConfig] = useState<TranslationConfig>(loadSavedConfig);
  const [history, setHistory] = useState<TranslationEntry[]>(loadSavedHistory);
  const [isAutoActive, setIsAutoActive] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isPipOpen, setIsPipOpen] = useState(false);
  const [pipNotice, setPipNotice] = useState<string | null>(null);
  const [veoBgFailed, setVeoBgFailed] = useState(false);

  const translateNowRef = useRef<() => void>(() => undefined);
  const pipControllerRef = useRef<FloatingPipController | null>(null);

  // Persist config & history
  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const latestEntry = useMemo(() => history[0] ?? null, [history]);

  const updateConfig = useCallback((patch: Partial<TranslationConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const swapLanguages = useCallback(() => {
    setConfig((prev) => {
      if (prev.sourceLang === 'auto') return prev;
      return {
        ...prev,
        sourceLang: prev.targetLang,
        targetLang: prev.sourceLang,
      };
    });
  }, []);

  const handleNewTranslation = useCallback(
    (incoming: Omit<TranslationEntry, 'id' | 'timestamp' | 'pinned'>) => {
      setHistory((prev) => {
        const latest = prev[0];
        if (
          latest &&
          latest.sourceText === incoming.sourceText &&
          latest.translatedText === incoming.translatedText &&
          latest.targetLang === incoming.targetLang
        ) {
          return prev;
        }
        const nextEntry: TranslationEntry = {
          ...incoming,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: Date.now(),
          pinned: false,
        };
        const combined = [nextEntry, ...prev];
        if (combined.length > 200) {
          const pinnedOnes = combined.filter((item) => item.pinned);
          const unpinnedOnes = combined.filter((item) => !item.pinned).slice(0, 150);
          return [...pinnedOnes, ...unpinnedOnes].sort((a, b) => b.timestamp - a.timestamp);
        }
        return combined;
      });
    },
    []
  );

  const togglePin = useCallback((id: string) => {
    setHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
    );
  }, []);

  const deleteEntry = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory((prev) => prev.filter((item) => item.pinned));
  }, []);

  const registerTranslateNowHandler = useCallback((fn: () => void) => {
    translateNowRef.current = fn;
  }, []);

  // Initialize Floating PiP Controller once
  useEffect(() => {
    pipControllerRef.current = new FloatingPipController({
      onToggleAuto: () => setIsAutoActive((prev) => !prev),
      onTranslateNow: () => translateNowRef.current(),
      onClose: () => setIsPipOpen(false),
    });

    return () => {
      void pipControllerRef.current?.close();
    };
  }, []);

  // Sync live state into Floating PiP whenever translation/status updates
  useEffect(() => {
    if (!isPipOpen || !pipControllerRef.current) return;
    pipControllerRef.current.update({
      detectedLang: latestEntry ? getLanguageLabel(latestEntry.detectedSourceLang) : '',
      targetLangLabel: getLanguageLabel(config.targetLang),
      sourceText: latestEntry?.sourceText ?? '',
      translatedText: latestEntry?.translatedText ?? '',
      isAutoActive,
      isTranslating,
    });
  }, [config.targetLang, isAutoActive, isPipOpen, isTranslating, latestEntry]);

  const handleTogglePip = useCallback(async () => {
    const controller = pipControllerRef.current;
    if (!controller) return;
    setPipNotice(null);

    if (controller.isOpen()) {
      await controller.close();
      setIsPipOpen(false);
      return;
    }

    try {
      await controller.open({
        detectedLang: latestEntry ? getLanguageLabel(latestEntry.detectedSourceLang) : '',
        targetLangLabel: getLanguageLabel(config.targetLang),
        sourceText: latestEntry?.sourceText ?? '',
        translatedText: latestEntry?.translatedText ?? '',
        isAutoActive,
        isTranslating,
      });
      setIsPipOpen(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Tidak dapat membuka jendela mengambang di browser ini.';
      setPipNotice(msg);
      window.setTimeout(() => setPipNotice(null), 5000);
    }
  }, [config.targetLang, isAutoActive, isTranslating, latestEntry]);

  return (
    <div className="min-h-screen lg:h-screen bg-[#0B0F17] text-[#F8FAFC] flex flex-col lg:flex-row overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        sourceLang={config.sourceLang}
        targetLang={config.targetLang}
        isPipOpen={isPipOpen}
        onTogglePip={() => void handleTogglePip()}
        historyCount={history.length}
        isAutoActive={isAutoActive}
      />

      <main className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
        {/* Global VEO Background Layer with Measured Contrast Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#0B0F17]"
        >
          {!veoBgFailed ? (
            <img
              src="/src/assets/images/veo_vertical_rainbow_bg_1795979231515.jpg"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setVeoBgFailed(true)}
              className="w-full h-full object-cover object-center opacity-60"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B0F17] select-none leading-none">
              <span className="font-display text-[88px] font-bold bg-gradient-to-b from-rose-500 via-amber-400 via-emerald-400 via-sky-400 to-violet-500 bg-clip-text text-transparent opacity-35">
                V
              </span>
              <span className="font-display text-[88px] font-bold bg-gradient-to-b from-amber-400 via-emerald-400 to-sky-400 bg-clip-text text-transparent opacity-35">
                E
              </span>
              <span className="font-display text-[88px] font-bold bg-gradient-to-b from-sky-400 to-violet-500 bg-clip-text text-transparent opacity-35">
                O
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-[#0B0F17]/60" />
        </div>

        <div className="relative z-10 flex-1 min-h-0 flex flex-col">
          {pipNotice && (
            <div className="mx-5 mt-3 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-3">
              <span>{pipNotice}</span>
              <button
                type="button"
                onClick={() => setPipNotice(null)}
                className="text-amber-300 hover:text-white font-medium cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Keep ScreenTranslatorView mounted so active screen share & auto-translate continue when switching tabs */}
          <div className={activeTab === 'screen' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
            <ScreenTranslatorView
              config={config}
              onUpdateConfig={updateConfig}
              onSwapLanguages={swapLanguages}
              isAutoActive={isAutoActive}
              onSetAutoActive={setIsAutoActive}
              latestEntry={latestEntry}
              onNewTranslation={handleNewTranslation}
              onTogglePinLatest={() => {
                if (latestEntry) togglePin(latestEntry.id);
              }}
              isPipOpen={isPipOpen}
              onTogglePip={() => void handleTogglePip()}
              isTranslating={isTranslating}
              onSetTranslating={setIsTranslating}
              registerTranslateNowHandler={registerTranslateNowHandler}
            />
          </div>

          {activeTab === 'clipboard' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <ClipboardTextView
                config={config}
                onUpdateConfig={updateConfig}
                onSwapLanguages={swapLanguages}
                onNewTranslation={handleNewTranslation}
                isPipOpen={isPipOpen}
                onTogglePip={() => void handleTogglePip()}
              />
            </div>
          )}

          {activeTab === 'extension' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <CompanionExtensionView defaultTargetLang={config.targetLang} />
            </div>
          )}

          {activeTab === 'history' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <HistoryView
                entries={history}
                onTogglePin={togglePin}
                onDelete={deleteEntry}
                onClearAll={clearHistory}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
