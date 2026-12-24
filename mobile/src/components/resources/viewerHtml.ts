/**
 * The page a resource opens in, as the old full-screen preview did it: videos and sound with the player's
 * own controls (no download button), PDFs page by page with PDF.js (pinch to zoom, real scrolling), plain
 * text as text, and Office files through Google's viewer. No picture-in-picture, no downloads.
 */
import { API_URL } from '@/lib/config';
import type { Kind } from '@/lib/resources';

/** PDF.js 3.11.174, served by the Eschool API (the old page loaded the same version from a CDN). */
const PDFJS = API_URL + '/static/pdfjs';

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#0F1626;color:#E8ECF6;font-family:-apple-system,Roboto,"Segoe UI",sans-serif;-webkit-tap-highlight-color:transparent}
.center{min-height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;padding:20px;text-align:center}
video{width:100%;max-height:100%;background:#000;outline:none}
.disc{width:120px;height:120px;border-radius:60px;background:#2A3350;display:flex;align-items:center;justify-content:center}
audio{width:100%;max-width:420px}
.msg{color:#AEB7CC;font-size:15px;line-height:1.5;max-width:340px}
.spin{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.18);border-top-color:#8FB0FF;animation:s 0.9s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}
#pages{padding:12px 10px 70px;display:flex;flex-direction:column;align-items:center;gap:12px}
#pages canvas{width:100%;max-width:900px;height:auto;background:#fff;border-radius:6px;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);background:rgba(20,28,48,.92);border-radius:999px;padding:8px 16px;font-size:14px;font-weight:600;color:#fff}
pre{white-space:pre-wrap;word-wrap:break-word;padding:18px;font:14px/1.55 ui-monospace,Menlo,Consolas,monospace;color:#E8ECF6}
iframe{border:0;width:100%;height:100%;background:#fff}
`;

const HEADPHONES = '<svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#B9C7FF" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 17v-4.5a8.5 8.5 0 0 1 17 0V17"/><rect x="3.5" y="14" width="4.5" height="6.5" rx="1.8"/><rect x="16" y="14" width="4.5" height="6.5" rx="1.8"/></svg>';

/** No right-click/long-press "save", and messages to the app when the file can't be shown. */
const GUARD = `
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
function tell(m) { var s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (window.parent !== window) window.parent.postMessage(s, '*'); }
`;

export function viewerHtml({ kind, ext, url, title }: { kind: Kind; ext: string; url: string; title: string }) {
  const u = esc(url);
  let body = '';
  let script = '';
  if (kind === 'video') {
    body = `<div class="center" style="padding:0;background:#000"><video controls playsinline autoplay preload="metadata" controlsList="nodownload noremoteplayback" disablePictureInPicture src="${u}"></video></div>`;
    script = `document.querySelector('video').addEventListener('error', function () { tell({ type: 'error' }); });`;
  } else if (kind === 'audio') {
    body = `<div class="center"><div class="disc">${HEADPHONES}</div><div class="msg" style="color:#fff;font-weight:600">${esc(title)}</div><audio controls autoplay controlsList="nodownload" preload="metadata" src="${u}"></audio></div>`;
    script = `document.querySelector('audio').addEventListener('error', function () { tell({ type: 'error' }); });`;
  } else if (kind === 'pdf') {
    body = `<div id="pages"><div class="center" id="wait"><div class="spin"></div><div class="msg">Opening the document…</div></div></div><div id="bar" hidden></div>
<script src="${PDFJS}/pdf.min.js"></script>`;
    script = `
(function () {
  if (!window.pdfjsLib) { tell({ type: 'error' }); return; }
  pdfjsLib.GlobalWorkerOptions.workerSrc = '${PDFJS}/pdf.worker.min.js';
  var box = document.getElementById('pages'), bar = document.getElementById('bar');
  // isEvalSupported:false closes the PDF.js font bug (CVE-2024-4367) on this release, as on the old page
  pdfjsLib.getDocument({ url: ${JSON.stringify(url)}, isEvalSupported: false }).promise.then(function (pdf) {
    document.getElementById('wait').remove();
    bar.hidden = false; bar.textContent = '1 / ' + pdf.numPages;
    tell({ type: 'pages', value: pdf.numPages });
    var canvases = [], drawn = {};
    var width = Math.min(window.innerWidth - 20, 900), ratio = Math.min(window.devicePixelRatio || 1, 2);
    for (var i = 1; i <= pdf.numPages; i++) { var c = document.createElement('canvas'); c.dataset.n = i; c.style.aspectRatio = '0.707'; box.appendChild(c); canvases.push(c); }
    function draw(c) {
      var n = +c.dataset.n; if (drawn[n]) return; drawn[n] = true;
      pdf.getPage(n).then(function (p) {
        var v = p.getViewport({ scale: 1 }), s = (width / v.width) * ratio, vp = p.getViewport({ scale: s });
        c.width = vp.width; c.height = vp.height; c.style.aspectRatio = vp.width + ' / ' + vp.height;
        p.render({ canvasContext: c.getContext('2d'), viewport: vp });
      });
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { draw(e.target); } });
    }, { rootMargin: '800px 0px' });
    canvases.forEach(function (c) { io.observe(c); });
    window.addEventListener('scroll', function () {
      var mid = window.scrollY + window.innerHeight / 2, cur = 1;
      canvases.forEach(function (c) { if (c.offsetTop <= mid) cur = +c.dataset.n; });
      bar.textContent = cur + ' / ' + pdf.numPages;
    }, { passive: true });
  }).catch(function () { tell({ type: 'error' }); });
})();`;
  } else if (['txt', 'md', 'csv'].includes(ext)) {
    body = `<pre id="t"><span class="msg">Opening…</span></pre>`;
    script = `fetch(${JSON.stringify(url)}).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (t) { document.getElementById('t').textContent = t; }).catch(function () { tell({ type: 'error' }); });`;
  } else if (kind === 'doc') {
    // Office files through Google's viewer, as on the old page (it fetches the file from the Eschool server)
    body = `<iframe src="https://docs.google.com/gview?embedded=1&amp;url=${encodeURIComponent(url)}" title="${esc(title)}" referrerpolicy="no-referrer"></iframe>`;
  } else {
    body = `<div class="center"><div class="msg">This file can’t be opened in the app.</div></div>`;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5"><title>${esc(title)}</title><style>${BASE}</style></head><body>${body}<script>${GUARD}${script}</script></body></html>`;
}
