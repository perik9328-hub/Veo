import { LanguageOption, TonePreset } from '../types/translator';

export const SOURCE_LANGUAGES: LanguageOption[] = [
  { code: 'auto', label: 'Deteksi Otomatis', nativeName: 'Otomatis', speechLang: 'en-US' },
  { code: 'en', label: 'Inggris', nativeName: 'English', speechLang: 'en-US' },
  { code: 'ja', label: 'Jepang', nativeName: '日本語', speechLang: 'ja-JP' },
  { code: 'ko', label: 'Korea', nativeName: '한국어', speechLang: 'ko-KR' },
  { code: 'zh', label: 'Mandarin', nativeName: '中文', speechLang: 'zh-CN' },
  { code: 'id', label: 'Indonesia', nativeName: 'Bahasa Indonesia', speechLang: 'id-ID' },
  { code: 'ar', label: 'Arab', nativeName: 'العربية', speechLang: 'ar-SA' },
  { code: 'es', label: 'Spanyol', nativeName: 'Español', speechLang: 'es-ES' },
  { code: 'fr', label: 'Prancis', nativeName: 'Français', speechLang: 'fr-FR' },
  { code: 'de', label: 'Jerman', nativeName: 'Deutsch', speechLang: 'de-DE' },
  { code: 'th', label: 'Thailand', nativeName: 'ไทย', speechLang: 'th-TH' },
  { code: 'vi', label: 'Vietnam', nativeName: 'Tiếng Việt', speechLang: 'vi-VN' },
  { code: 'ru', label: 'Rusia', nativeName: 'Русский', speechLang: 'ru-RU' },
  { code: 'pt', label: 'Portugis', nativeName: 'Português', speechLang: 'pt-PT' },
];

export const TARGET_LANGUAGES: LanguageOption[] = SOURCE_LANGUAGES.filter(
  (lang) => lang.code !== 'auto'
);

export const TONE_PRESETS: Array<{
  id: TonePreset;
  label: string;
  description: string;
}> = [
  {
    id: 'natural',
    label: 'Sehari-hari',
    description: 'Lugas, alami, dan mudah dibaca untuk chat atau artikel umum',
  },
  {
    id: 'gaming',
    label: 'Game & Subtitle',
    description: 'Ringkas, ekspresif, cocok untuk dialog game, komik, dan video',
  },
  {
    id: 'formal',
    label: 'Formal & Dokumen',
    description: 'Baku dan terstruktur untuk laporan, email kerja, atau kontrak',
  },
  {
    id: 'technical',
    label: 'Teknis & IT',
    description: 'Menjaga istilah teknis pemrograman, UI, dan dokumentasi',
  },
];

export const INTERVAL_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1500, label: '1.5 dtk' },
  { value: 2500, label: '2.5 dtk' },
  { value: 4000, label: '4.0 dtk' },
  { value: 6000, label: '6.0 dtk' },
];

export function getLanguageLabel(code: string): string {
  const found = SOURCE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === code.toLowerCase() || l.label.toLowerCase() === code.toLowerCase()
  );
  return found ? found.label : code;
}

export function getSpeechLang(code: string): string {
  const found = SOURCE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === code.toLowerCase() || l.label.toLowerCase() === code.toLowerCase()
  );
  return found ? found.speechLang : 'id-ID';
}
