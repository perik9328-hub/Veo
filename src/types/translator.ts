export type WorkspaceTab = 'screen' | 'clipboard' | 'extension' | 'history';

export type TonePreset = 'natural' | 'formal' | 'gaming' | 'technical';

export type TranslationMode = 'screen' | 'clipboard' | 'manual';

export interface RegionBox {
  /** Normalized 0..1 coordinates relative to media dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeName: string;
  speechLang: string;
}

export interface TranslationConfig {
  sourceLang: string;
  targetLang: string;
  tone: TonePreset;
  intervalMs: number;
  sensitivity: number; // pixel diff percentage threshold (0..100)
}

export interface TranslationEntry {
  id: string;
  timestamp: number;
  mode: TranslationMode;
  detectedSourceLang: string;
  targetLang: string;
  sourceText: string;
  translatedText: string;
  alternativePhrasing?: string;
  notes?: string;
  pinned: boolean;
}

export interface ImageTranslationResponse {
  hasText: boolean;
  detectedLang: string;
  sourceText: string;
  translatedText: string;
  notes?: string;
}

export interface TextTranslationResponse {
  detectedLang: string;
  translatedText: string;
  alternativePhrasing?: string;
}
