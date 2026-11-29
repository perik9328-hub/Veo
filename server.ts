import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const TONE_INSTRUCTIONS: Record<string, string> = {
  natural:
    'Gunakan gaya bahasa sehari-hari yang alami, luwes, dan langsung mudah dipahami pembaca.',
  gaming:
    'Gunakan gaya ringkas dan ekspresif seperti subtitle film atau dialog game yang enak dibaca sekilas.',
  formal:
    'Gunakan bahasa baku, sopan, dan terstruktur yang sesuai untuk dokumen resmi atau korespondensi kerja.',
  technical:
    'Pertahankan istilah teknis IT/pemrograman/UI yang lazim dipakai tanpa menerjemahkan istilah baku secara kaku.',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Kunci API Gemini belum tersedia di Settings > Secrets.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Kunci API Gemini tidak valid atau belum memiliki izin. Periksa di Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Batas permintaan API tercapai sementara. Coba lagi dalam beberapa detik.',
    };
  }
  return {
    status: 500,
    message: 'Terjadi gangguan saat memproses terjemahan. Silakan coba kembali.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function startServer(): Promise<void> {
  const app = express();

  // CORS for companion browser extension & bookmarklet calling from other web apps
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, model: 'gemini-4-hydrogen' });
  });

  app.post('/api/translate-image', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, sourceLang, targetLang, tone } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        sourceLang?: string;
        targetLang?: string;
        tone?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Data gambar tangkapan layar tidak ditemukan.' });
        return;
      }

      const safeTarget = targetLang || 'id';
      const safeSource = sourceLang || 'auto';
      const toneRule = TONE_INSTRUCTIONS[tone ?? 'natural'] ?? TONE_INSTRUCTIONS.natural;

      const ai = getGeminiClient();

      const prompt = [
        'Baca semua teks yang terlihat jelas di dalam potongan gambar tangkapan layar aplikasi ini, lalu terjemahkan.',
        safeSource === 'auto'
          ? 'Deteksi bahasa sumber secara otomatis.'
          : `Bahasa sumber utama adalah kode "${safeSource}".`,
        `Terjemahkan ke bahasa target dengan kode "${safeTarget}" (misalnya "id" = Bahasa Indonesia, "en" = English, "ja" = Jepang, "ko" = Korea, "zh" = Mandarin).`,
        toneRule,
        'Jika tidak ada teks yang dapat dibaca pada gambar (misalnya hanya gambar polos atau buram total), isi hasText=false serta sourceText="" dan translatedText="". Jangan mengarang teks.',
        'Jika teks sudah berbahasa target, tetap salin teks tersebut ke sourceText dan rapikan di translatedText.',
      ].join('\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: imageBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'Anda adalah mesin OCR dan penerjemah real-time berpresisi tinggi. Kembalikan hanya JSON sesuai skema tanpa teks tambahan.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                hasText: {
                  type: Type.BOOLEAN,
                  description: 'true jika ada teks terbaca di gambar, false jika tidak ada teks.',
                },
                detectedLang: {
                  type: Type.STRING,
                  description: 'Kode bahasa atau nama singkat bahasa sumber yang terdeteksi, misal en, ja, id.',
                },
                sourceText: {
                  type: Type.STRING,
                  description: 'Teks asli hasil OCR dari gambar secara utuh dan rapi.',
                },
                translatedText: {
                  type: Type.STRING,
                  description: 'Hasil terjemahan dalam bahasa target.',
                },
                notes: {
                  type: Type.STRING,
                  description: 'Catatan konteks singkat jika ada idiom atau istilah khusus (opsional).',
                },
              },
              required: ['hasText', 'detectedLang', 'sourceText', 'translatedText'],
            },
          },
        })
      );

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post('/api/translate-text', async (req: Request, res: Response) => {
    try {
      const { text, sourceLang, targetLang, tone } = req.body as {
        text?: string;
        sourceLang?: string;
        targetLang?: string;
        tone?: string;
      };

      const trimmed = (text ?? '').trim();
      if (!trimmed) {
        res.status(400).json({ error: 'Teks untuk diterjemahkan masih kosong.' });
        return;
      }

      if (trimmed.length > 8000) {
        res.status(400).json({ error: 'Teks terlalu panjang (maksimal 8.000 karakter per permintaan).' });
        return;
      }

      const safeTarget = targetLang || 'id';
      const safeSource = sourceLang || 'auto';
      const toneRule = TONE_INSTRUCTIONS[tone ?? 'natural'] ?? TONE_INSTRUCTIONS.natural;

      const ai = getGeminiClient();

      const prompt = [
        safeSource === 'auto'
          ? 'Deteksi bahasa sumber teks berikut secara otomatis.'
          : `Bahasa sumber teks berikut adalah kode "${safeSource}".`,
        `Terjemahkan ke bahasa target kode "${safeTarget}" (misal "id" = Bahasa Indonesia, "en" = English).`,
        toneRule,
        'Pertahankan baris baru, format poin, atau struktur kalimat asli.',
        '',
        'Teks sumber:',
        trimmed,
      ].join('\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'Anda adalah penerjemah kontekstual lintas bahasa yang akurat dan cepat. Kembalikan JSON sesuai skema.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedLang: {
                  type: Type.STRING,
                  description: 'Kode bahasa sumber yang terdeteksi, misal en, ja, ko, id.',
                },
                translatedText: {
                  type: Type.STRING,
                  description: 'Hasil terjemahan utama yang paling tepat dan alami.',
                },
                alternativePhrasing: {
                  type: Type.STRING,
                  description: 'Satu alternatif ungkapan singkat yang lebih santai/formal jika relevan.',
                },
              },
              required: ['detectedLang', 'translatedText'],
            },
          },
        })
      );

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LayarLoka server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LayarLoka server:', err);
  process.exit(1);
});
