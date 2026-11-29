import JSZip from 'jszip';

export function buildBookmarkletCode(apiBaseUrl: string, targetLang: string): string {
  const cleanBase = apiBaseUrl.replace(/\/$/, '');
  const script = `(function(){
  if(window.__layarLokaInjected){window.__layarLokaToggle();return;}
  window.__layarLokaInjected=true;
  var active=true;
  var box=document.createElement('div');
  box.id='layarloka-float-box';
  box.style.cssText='position:fixed;bottom:20px;right:20px;z-index:2147483647;max-width:360px;min-width:240px;background:#0B0F17;color:#F8FAFC;border:1px solid rgba(148,163,184,0.28);border-radius:10px;padding:12px 14px;font:14px/1.5 system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
  box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12px;color:#94A3B8;"><strong style="color:#F8FAFC;">LayarLoka · Pilih Teks</strong><button id="ll-close" style="background:none;border:none;color:#94A3B8;cursor:pointer;font-size:14px;">✕</button></div><div id="ll-out" style="color:#E2E8F0;">Blok teks di halaman ini untuk auto-translate ke ${targetLang}.</div>';
  document.body.appendChild(box);
  document.getElementById('ll-close').onclick=function(){active=false;box.style.display='none';};
  window.__layarLokaToggle=function(){active=!active;box.style.display=active?'block':'none';};
  var lastText='';
  async function translateSelection(){
    if(!active)return;
    var sel=window.getSelection().toString().trim();
    if(!sel||sel===lastText||sel.length<2)return;
    lastText=sel;
    var out=document.getElementById('ll-out');
    out.textContent='Menerjemahkan...';
    try{
      var res=await fetch('${cleanBase}/api/translate-text',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({text:sel,sourceLang:'auto',targetLang:'${targetLang}',tone:'natural'})
      });
      var data=await res.json();
      if(data.translatedText){out.textContent=data.translatedText;}
      else{out.textContent=data.error||'Gagal menerjemahkan.';}
    }catch(e){out.textContent='Koneksi ke server LayarLoka gagal.';}
  }
  document.addEventListener('mouseup',function(){setTimeout(translateSelection,120);});
  document.addEventListener('keyup',function(){setTimeout(translateSelection,120);});
})();`;

  return `javascript:${encodeURIComponent(script)}`;
}

export async function generateExtensionZip(
  apiBaseUrl: string,
  targetLang: string
): Promise<Blob> {
  const cleanBase = apiBaseUrl.replace(/\/$/, '');
  const zip = new JSZip();

  const manifest = {
    manifest_version: 3,
    name: 'LayarLoka Auto-Translate',
    version: '1.0.0',
    description:
      'Pilih teks di halaman web atau aplikasi web lain untuk menerjemahkan otomatis via LayarLoka.',
    permissions: ['storage', 'activeTab'],
    host_permissions: [`${cleanBase}/*`],
    action: {
      default_popup: 'popup.html',
      default_title: 'LayarLoka Auto-Translate',
    },
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const popupHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <style>
    body { width: 280px; margin: 0; padding: 14px; background: #0B0F17; color: #F8FAFC; font-family: system-ui, sans-serif; font-size: 13px; }
    h1 { font-size: 15px; margin: 0 0 8px; }
    label { display: block; color: #94A3B8; margin: 10px 0 4px; font-size: 12px; }
    select, input { width: 100%; box-sizing: border-box; background: #131A26; color: #F8FAFC; border: 1px solid #263244; border-radius: 6px; padding: 7px 9px; font-size: 13px; }
    .row { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; }
    button { width: 100%; margin-top: 12px; background: #3B82F6; color: #fff; border: none; border-radius: 6px; padding: 8px; font-weight: 600; cursor: pointer; }
    .status { margin-top: 8px; font-size: 12px; color: #34D399; }
  </style>
</head>
<body>
  <h1>LayarLoka Auto-Translate</h1>
  <div class="row">
    <span>Aktifkan saat blok teks</span>
    <input type="checkbox" id="enabled" style="width:auto;" />
  </div>
  <label for="targetLang">Bahasa Tujuan</label>
  <select id="targetLang">
    <option value="id">Indonesia</option>
    <option value="en">Inggris</option>
    <option value="ja">Jepang</option>
    <option value="ko">Korea</option>
    <option value="zh">Mandarin</option>
  </select>
  <label for="apiBase">URL Server LayarLoka</label>
  <input type="text" id="apiBase" />
  <button id="save">Simpan Pengaturan</button>
  <div class="status" id="status"></div>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `const DEFAULT_API = ${JSON.stringify(cleanBase)};
const DEFAULT_LANG = ${JSON.stringify(targetLang)};

chrome.storage.sync.get({ enabled: true, targetLang: DEFAULT_LANG, apiBase: DEFAULT_API }, (cfg) => {
  document.getElementById('enabled').checked = cfg.enabled;
  document.getElementById('targetLang').value = cfg.targetLang;
  document.getElementById('apiBase').value = cfg.apiBase;
});

document.getElementById('save').addEventListener('click', () => {
  const enabled = document.getElementById('enabled').checked;
  const targetLang = document.getElementById('targetLang').value;
  const apiBase = document.getElementById('apiBase').value.trim().replace(/\\/$/, '');
  chrome.storage.sync.set({ enabled, targetLang, apiBase }, () => {
    const st = document.getElementById('status');
    st.textContent = 'Pengaturan tersimpan.';
    setTimeout(() => (st.textContent = ''), 1500);
  });
});`;

  const contentJs = `(() => {
  const DEFAULT_API = ${JSON.stringify(cleanBase)};
  const DEFAULT_LANG = ${JSON.stringify(targetLang)};
  let popup = null;
  let lastQuery = '';

  function ensurePopup() {
    if (popup) return popup;
    popup = document.createElement('div');
    popup.style.cssText = [
      'position: fixed',
      'z-index: 2147483647',
      'max-width: 360px',
      'background: #0B0F17',
      'color: #F8FAFC',
      'border: 1px solid rgba(148,163,184,0.28)',
      'border-radius: 10px',
      'padding: 10px 13px',
      'font: 13.5px/1.5 system-ui, -apple-system, sans-serif',
      'box-shadow: 0 12px 32px rgba(0,0,0,0.45)',
      'display: none'
    ].join(';');
    document.body.appendChild(popup);
    return popup;
  }

  function hidePopup() {
    if (popup) popup.style.display = 'none';
  }

  document.addEventListener('mousedown', (e) => {
    if (popup && !popup.contains(e.target)) hidePopup();
  });

  document.addEventListener('mouseup', () => {
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (!text || text.length < 2 || text === lastQuery) return;
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      chrome.storage.sync.get({ enabled: true, targetLang: DEFAULT_LANG, apiBase: DEFAULT_API }, async (cfg) => {
        if (!cfg.enabled) return;
        lastQuery = text;
        const el = ensurePopup();
        el.style.left = Math.min(window.innerWidth - 380, Math.max(12, rect.left)) + 'px';
        el.style.top = Math.min(window.innerHeight - 140, rect.bottom + 8) + 'px';
        el.style.display = 'block';
        el.textContent = 'Menerjemahkan...';

        try {
          const res = await fetch(cfg.apiBase + '/api/translate-text', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              sourceLang: 'auto',
              targetLang: cfg.targetLang,
              tone: 'natural'
            })
          });
          const data = await res.json();
          el.textContent = data.translatedText || data.error || 'Tidak ada hasil.';
        } catch {
          el.textContent = 'Gagal menghubungi server LayarLoka.';
        }
      });
    }, 80);
  });
})();`;

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('popup.html', popupHtml);
  zip.file('popup.js', popupJs);
  zip.file('content.js', contentJs);

  return zip.generateAsync({ type: 'blob' });
}
