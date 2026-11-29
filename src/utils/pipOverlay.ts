export interface PipPayload {
  detectedLang: string;
  targetLangLabel: string;
  sourceText: string;
  translatedText: string;
  isAutoActive: boolean;
  isTranslating: boolean;
}

interface DocumentPictureInPictureAPI {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureAPI;
  }
}

export interface PipCallbacks {
  onToggleAuto: () => void;
  onTranslateNow: () => void;
  onClose: () => void;
}

export class FloatingPipController {
  private docPipWindow: Window | null = null;
  private fallbackVideo: HTMLVideoElement | null = null;
  private fallbackCanvas: HTMLCanvasElement | null = null;
  private fallbackStream: MediaStream | null = null;
  private callbacks: PipCallbacks;
  private currentPayload: PipPayload | null = null;

  constructor(callbacks: PipCallbacks) {
    this.callbacks = callbacks;
  }

  public isSupported(): { documentPip: boolean; videoPip: boolean } {
    const documentPip = typeof window !== 'undefined' && 'documentPictureInPicture' in window;
    const videoPip =
      typeof document !== 'undefined' &&
      'pictureInPictureEnabled' in document &&
      Boolean(document.pictureInPictureEnabled);
    return { documentPip, videoPip };
  }

  public isOpen(): boolean {
    if (this.docPipWindow && !this.docPipWindow.closed) {
      return true;
    }
    if (
      typeof document !== 'undefined' &&
      this.fallbackVideo &&
      document.pictureInPictureElement === this.fallbackVideo
    ) {
      return true;
    }
    return false;
  }

  public async open(initialPayload: PipPayload): Promise<'document' | 'video'> {
    this.currentPayload = initialPayload;

    if (window.documentPictureInPicture) {
      try {
        if (this.docPipWindow && !this.docPipWindow.closed) {
          this.docPipWindow.focus();
          this.renderDocPip(initialPayload);
          return 'document';
        }

        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: 440,
          height: 250,
        });

        this.docPipWindow = pipWin;
        this.setupDocPipStyles(pipWin);
        this.renderDocPip(initialPayload);

        pipWin.addEventListener('pagehide', () => {
          this.docPipWindow = null;
          this.callbacks.onClose();
        });

        return 'document';
      } catch {
        // Fallback to Canvas Video PiP if Document PiP is blocked or unavailable
      }
    }

    return this.openVideoPipFallback(initialPayload);
  }

  public update(payload: PipPayload): void {
    this.currentPayload = payload;
    if (this.docPipWindow && !this.docPipWindow.closed) {
      this.renderDocPip(payload);
    } else if (
      this.fallbackVideo &&
      this.fallbackCanvas &&
      document.pictureInPictureElement === this.fallbackVideo
    ) {
      this.drawFallbackCanvas(payload);
    }
  }

  public async close(): Promise<void> {
    if (this.docPipWindow && !this.docPipWindow.closed) {
      this.docPipWindow.close();
      this.docPipWindow = null;
    }
    if (
      typeof document !== 'undefined' &&
      document.pictureInPictureElement &&
      document.pictureInPictureElement === this.fallbackVideo
    ) {
      await document.exitPictureInPicture().catch(() => undefined);
    }
    this.cleanupFallbackVideo();
  }

  private setupDocPipStyles(pipWin: Window): void {
    const doc = pipWin.document;
    doc.title = 'LayarLoka Mengambang';
    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        background: #0B0F17;
        color: #F8FAFC;
        font-family: "DM Sans", system-ui, -apple-system, sans-serif;
        height: 100vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 14px;
        background: #131A26;
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      }
      .meta {
        font-size: 12px;
        color: #94A3B8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .meta strong {
        color: #F8FAFC;
        font-weight: 600;
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      button {
        appearance: none;
        border: 1px solid rgba(148, 163, 184, 0.2);
        background: #192231;
        color: #E2E8F0;
        border-radius: 6px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }
      button:hover { background: #233044; }
      button.primary {
        background: #3B82F6;
        border-color: #3B82F6;
        color: #FFFFFF;
      }
      button.primary:hover { background: #2563EB; }
      button.active-auto {
        border-color: rgba(16, 185, 129, 0.5);
        color: #34D399;
      }
      .content {
        flex: 1;
        padding: 14px 16px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .translated {
        font-size: 17px;
        line-height: 1.5;
        font-weight: 500;
        color: #F8FAFC;
        white-space: pre-wrap;
      }
      .source {
        font-size: 12px;
        line-height: 1.45;
        color: #94A3B8;
        border-top: 1px solid rgba(148, 163, 184, 0.12);
        padding-top: 8px;
        white-space: pre-wrap;
      }
      .empty {
        color: #64748B;
        font-size: 14px;
        line-height: 1.5;
      }
    `;
    doc.head.appendChild(style);
  }

  private renderDocPip(payload: PipPayload): void {
    const pipWin = this.docPipWindow;
    if (!pipWin || pipWin.closed) return;
    const doc = pipWin.document;

    doc.body.innerHTML = '';

    const bar = doc.createElement('div');
    bar.className = 'bar';

    const meta = doc.createElement('div');
    meta.className = 'meta';
    const langLabel = payload.detectedLang
      ? `${payload.detectedLang} → ${payload.targetLangLabel}`
      : `Menunggu teks → ${payload.targetLangLabel}`;
    const statusLabel = payload.isTranslating
      ? 'Menerjemahkan...'
      : payload.isAutoActive
        ? 'Auto Aktif'
        : 'Dijeda';
    meta.innerHTML = `<strong>LayarLoka</strong> · ${this.escapeHtml(langLabel)} · ${statusLabel}`;

    const actions = doc.createElement('div');
    actions.className = 'actions';

    const toggleBtn = doc.createElement('button');
    toggleBtn.textContent = payload.isAutoActive ? 'Jeda' : 'Auto';
    if (payload.isAutoActive) toggleBtn.className = 'active-auto';
    toggleBtn.onclick = () => this.callbacks.onToggleAuto();

    const nowBtn = doc.createElement('button');
    nowBtn.textContent = 'Terjemah';
    nowBtn.className = 'primary';
    nowBtn.onclick = () => this.callbacks.onTranslateNow();

    const copyBtn = doc.createElement('button');
    copyBtn.textContent = 'Salin';
    copyBtn.onclick = () => {
      if (this.currentPayload?.translatedText) {
        pipWin.navigator.clipboard?.writeText(this.currentPayload.translatedText).catch(() => undefined);
        copyBtn.textContent = 'Tersalin';
        setTimeout(() => {
          copyBtn.textContent = 'Salin';
        }, 1200);
      }
    };

    actions.append(toggleBtn, nowBtn, copyBtn);
    bar.append(meta, actions);

    const content = doc.createElement('div');
    content.className = 'content';

    if (payload.translatedText) {
      const transEl = doc.createElement('div');
      transEl.className = 'translated';
      transEl.textContent = payload.translatedText;
      content.appendChild(transEl);

      if (payload.sourceText) {
        const srcEl = doc.createElement('div');
        srcEl.className = 'source';
        srcEl.textContent = payload.sourceText;
        content.appendChild(srcEl);
      }
    } else {
      const emptyEl = doc.createElement('div');
      emptyEl.className = 'empty';
      emptyEl.textContent =
        'Pilih area pada jendela aplikasi yang dibagikan atau salin teks untuk melihat terjemahan otomatis di sini.';
      content.appendChild(emptyEl);
    }

    doc.body.append(bar, content);
  }

  private async openVideoPipFallback(payload: PipPayload): Promise<'video'> {
    if (!document.pictureInPictureEnabled) {
      throw new Error('Browser Anda belum mendukung jendela mengambang Picture-in-Picture.');
    }

    if (!this.fallbackCanvas) {
      this.fallbackCanvas = document.createElement('canvas');
      this.fallbackCanvas.width = 640;
      this.fallbackCanvas.height = 360;
    }

    this.drawFallbackCanvas(payload);

    if (!this.fallbackVideo) {
      this.fallbackVideo = document.createElement('video');
      this.fallbackVideo.muted = true;
      this.fallbackVideo.playsInline = true;
      this.fallbackVideo.style.position = 'fixed';
      this.fallbackVideo.style.width = '1px';
      this.fallbackVideo.style.height = '1px';
      this.fallbackVideo.style.opacity = '0';
      this.fallbackVideo.style.pointerEvents = 'none';
      document.body.appendChild(this.fallbackVideo);

      this.fallbackStream = this.fallbackCanvas.captureStream(10);
      this.fallbackVideo.srcObject = this.fallbackStream;

      this.fallbackVideo.addEventListener('leavepictureinpicture', () => {
        this.cleanupFallbackVideo();
        this.callbacks.onClose();
      });
    }

    await this.fallbackVideo.play();
    await this.fallbackVideo.requestPictureInPicture();
    return 'video';
  }

  private drawFallbackCanvas(payload: PipPayload): void {
    const canvas = this.fallbackCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, w, h);

    // Header bar
    ctx.fillStyle = '#131A26';
    ctx.fillRect(0, 0, w, 46);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 46);
    ctx.lineTo(w, 46);
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 15px sans-serif';
    ctx.fillText('LayarLoka', 18, 29);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 14px sans-serif';
    const headerMeta = `${payload.detectedLang || 'Auto'} → ${payload.targetLangLabel}`;
    ctx.fillText(headerMeta, 110, 29);

    // Translated body
    const text =
      payload.translatedText ||
      'Menunggu teks terdeteksi dari area layar atau clipboard...';
    ctx.fillStyle = payload.translatedText ? '#F8FAFC' : '#64748B';
    ctx.font = '500 22px sans-serif';
    this.wrapCanvasText(ctx, text, 20, 86, w - 40, 30, 6);

    if (payload.sourceText) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 14px sans-serif';
      this.wrapCanvasText(ctx, payload.sourceText, 20, h - 64, w - 40, 20, 2);
    }
  }

  private wrapCanvasText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines: number
  ): void {
    const words = text.replace(/\n/g, ' \n ').split(' ');
    let line = '';
    let currentY = y;
    let linesDrawn = 0;

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (word === '\n') {
        ctx.fillText(line, x, currentY);
        line = '';
        currentY += lineHeight;
        linesDrawn++;
        if (linesDrawn >= maxLines) return;
        continue;
      }

      const testLine = line ? `${line} ${word}` : word;
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && line) {
        ctx.fillText(line, x, currentY);
        line = word;
        currentY += lineHeight;
        linesDrawn++;
        if (linesDrawn >= maxLines) return;
      } else {
        line = testLine;
      }
    }
    if (line && linesDrawn < maxLines) {
      ctx.fillText(line, x, currentY);
    }
  }

  private cleanupFallbackVideo(): void {
    if (this.fallbackStream) {
      this.fallbackStream.getTracks().forEach((t) => t.stop());
      this.fallbackStream = null;
    }
    if (this.fallbackVideo) {
      this.fallbackVideo.remove();
      this.fallbackVideo = null;
    }
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
