import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { getLanguageLabel, getSpeechLang } from '../constants/languages';
import { TranslationEntry } from '../types/translator';

interface HistoryViewProps {
  entries: TranslationEntry[];
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

type HistoryFilter = 'all' | 'pinned' | 'screen' | 'clipboard';

export function HistoryView({
  entries,
  onTogglePin,
  onDelete,
  onClearAll,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (filter === 'pinned' && !item.pinned) return false;
      if (filter === 'screen' && item.mode !== 'screen') return false;
      if (filter === 'clipboard' && item.mode !== 'clipboard' && item.mode !== 'manual') {
        return false;
      }
      if (!q) return true;
      return (
        item.sourceText.toLowerCase().includes(q) ||
        item.translatedText.toLowerCase().includes(q)
      );
    });
  }, [entries, filter, search]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  const handleSpeak = (text: string, targetLang: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getSpeechLang(targetLang);
    window.speechSynthesis.speak(utter);
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [
      ['Waktu', 'Mode', 'Bahasa Asal', 'Bahasa Tujuan', 'Teks Asli', 'Terjemahan'].join(','),
      ...filtered.map((e) =>
        [
          esc(new Date(e.timestamp).toISOString()),
          esc(e.mode),
          esc(e.detectedSourceLang),
          esc(e.targetLang),
          esc(e.sourceText),
          esc(e.translatedText),
        ].join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'riwayat-layarloka.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto flex flex-col gap-5 h-full overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-50">
            Riwayat &amp; Glosarium Tersimpan
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Semua terjemahan otomatis dari layar maupun clipboard tersimpan di perangkat Anda.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#131A26] hover:bg-[#192231] border border-slate-400/20 text-xs font-medium text-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#131A26] hover:bg-rose-500/15 border border-slate-400/20 hover:border-rose-500/35 text-xs font-medium text-slate-300 hover:text-rose-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Semua</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#131A26] border border-slate-400/15 rounded-lg">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'pinned', label: 'Disematkan' },
              { id: 'screen', label: 'Layar' },
              { id: 'clipboard', label: 'Clipboard & Teks' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#232F44] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari teks asli atau terjemahan..."
            className="w-full bg-[#131A26] border border-slate-400/20 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>
      </div>

      {/* Entries List */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#131A26]/88 backdrop-blur-sm border border-slate-400/15 rounded-xl divide-y divide-slate-400/12">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center text-sm text-slate-400">
            {entries.length === 0
              ? 'Belum ada riwayat terjemahan. Mulai bagikan layar atau tempel teks untuk melihat riwayat di sini.'
              : 'Tidak ada entri yang cocok dengan filter pencarian Anda.'}
          </div>
        ) : (
          filtered.map((entry) => {
            const modeLabel =
              entry.mode === 'screen'
                ? 'Layar'
                : entry.mode === 'clipboard'
                  ? 'Clipboard'
                  : 'Teks';
            return (
              <div
                key={entry.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#182130] transition-colors"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  {/* Unboxed metadata with middle dot separators */}
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 font-mono">
                    <span>{modeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {getLanguageLabel(entry.detectedSourceLang)} →{' '}
                      {getLanguageLabel(entry.targetLang)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(entry.timestamp).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'medium',
                      })}
                    </span>
                  </div>

                  <div className="text-[15px] font-medium text-slate-100 leading-relaxed whitespace-pre-wrap">
                    {entry.translatedText}
                  </div>
                  <div className="text-xs text-slate-400 leading-relaxed whitespace-pre-wrap">
                    {entry.sourceText}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(entry.id, entry.translatedText)}
                    title="Salin terjemahan"
                    className="p-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedId === entry.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSpeak(entry.translatedText, entry.targetLang)}
                    title="Bacakan terjemahan"
                    className="p-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onTogglePin(entry.id)}
                    title={entry.pinned ? 'Lepas sematan' : 'Sematkan ke glosarium'}
                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                      entry.pinned
                        ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#60A5FA]'
                        : 'bg-[#192231] hover:bg-[#232F44] border-slate-400/15 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    title="Hapus entri"
                    className="p-2 rounded-lg bg-[#192231] hover:bg-rose-500/15 border border-slate-400/15 hover:border-rose-500/35 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
