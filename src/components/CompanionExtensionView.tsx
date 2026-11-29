import { useMemo, useState } from 'react';
import { BookmarkPlus, Check, Copy, Download, Puzzle } from 'lucide-react';
import { TARGET_LANGUAGES, getLanguageLabel } from '../constants/languages';
import { buildBookmarkletCode, generateExtensionZip } from '../utils/extensionBuilder';

interface CompanionExtensionViewProps {
  defaultTargetLang: string;
}

export function CompanionExtensionView({ defaultTargetLang }: CompanionExtensionViewProps) {
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const apiBaseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const bookmarkletHref = useMemo(
    () => buildBookmarkletCode(apiBaseUrl, targetLang),
    [apiBaseUrl, targetLang]
  );

  const handleCopyBookmarklet = () => {
    navigator.clipboard.writeText(bookmarkletHref).catch(() => undefined);
    setCopiedBookmarklet(true);
    setTimeout(() => setCopiedBookmarklet(false), 1800);
  };

  const handleDownloadExtension = async () => {
    setDownloadingZip(true);
    try {
      const blob = await generateExtensionZip(apiBaseUrl, targetLang);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `layarloka-extension-${targetLang}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto flex flex-col gap-8 overflow-y-auto h-full">
      <header className="space-y-2 border-b border-slate-400/15 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold text-slate-50 text-balance">
              Terjemahkan Langsung di Tab &amp; Aplikasi Web Lain
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
              Selain tangkap layar, Anda bisa memasang alat pendamping di browser agar cukup
              memblok teks di situs atau web app apa pun untuk auto-translate seketika.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="ext-target-lang" className="text-xs text-slate-400">
              Bahasa Tujuan
            </label>
            <select
              id="ext-target-lang"
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="bg-[#131A26] border border-slate-400/20 rounded-lg px-3 py-2 text-xs font-medium text-slate-100 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Option 1: Instant Bookmarklet */}
        <section className="bg-[#131A26]/88 backdrop-blur-sm border border-slate-400/15 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100">
              <BookmarkPlus className="w-5 h-5 text-[#3B82F6]" />
              <h2 className="font-display text-base font-semibold">
                01. Bookmarklet Sekali Klik
              </h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Cocok jika Anda ingin memakai fitur Pilih &amp; Auto-Translate di tab browser lain
              tanpa instalasi ekstensi.
            </p>
            <ol className="text-xs text-slate-300 space-y-2 leading-relaxed list-decimal list-inside pt-1">
              <li>Tarik tombol biru di bawah ke bilah Bookmark browser Anda (atau salin tautannya).</li>
              <li>Buka halaman web atau aplikasi web lain, lalu klik bookmark tersebut.</li>
              <li>Blok teks apa saja di halaman untuk memunculkan kotak terjemahan ke {getLanguageLabel(targetLang)}.</li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-400/12">
            <a
              href={bookmarkletHref}
              onClick={(e) => e.preventDefault()}
              draggable
              title="Tarik ke bilah Bookmark browser"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-grab active:cursor-grabbing"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>LayarLoka ({getLanguageLabel(targetLang)})</span>
            </a>

            <button
              type="button"
              onClick={handleCopyBookmarklet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#192231] hover:bg-[#232F44] border border-slate-400/20 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedBookmarklet ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedBookmarklet ? 'Kode Tersalin' : 'Salin Kode Bookmarklet'}</span>
            </button>
          </div>
        </section>

        {/* Option 2: Downloadable Manifest V3 Extension */}
        <section className="bg-[#131A26]/88 backdrop-blur-sm border border-slate-400/15 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100">
              <Puzzle className="w-5 h-5 text-[#3B82F6]" />
              <h2 className="font-display text-base font-semibold">
                02. Ekstensi Chrome / Edge (Manifest V3)
              </h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Paket ekstensi lengkap siap pakai yang berjalan otomatis di semua situs dan terhubung
              langsung ke server LayarLoka Anda.
            </p>
            <ol className="text-xs text-slate-300 space-y-2 leading-relaxed list-decimal list-inside pt-1">
              <li>Unduh dan ekstrak file ZIP ekstensi di komputer Anda.</li>
              <li>
                Buka <span className="font-mono text-slate-200">chrome://extensions</span> lalu
                aktifkan <strong>Developer mode</strong>.
              </li>
              <li>
                Klik <strong>Load unpacked</strong> dan pilih folder hasil ekstrak tersebut.
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-400/12">
            <span className="font-mono text-[11px] text-slate-400 truncate max-w-[200px]">
              {apiBaseUrl}
            </span>

            <button
              type="button"
              onClick={() => void handleDownloadExtension()}
              disabled={downloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingZip ? 'Menyiapkan ZIP...' : 'Unduh Paket Ekstensi (.zip)'}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
