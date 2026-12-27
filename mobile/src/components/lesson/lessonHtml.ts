/**
 * The page a lesson is shown in: the module's own lesson HTML (from the course file, as the website shows it
 * in its dark course viewer), with a reading width, wide tables that scroll sideways, and a button at the end
 * that opens the module test. The page tells the app how far it has been read and when that button is tapped.
 */
/** The kit's dark page: the lesson files are written for a dark reader (their own boxes and colours). */
export const LESSON_BG = '#0E1122';

export function lessonHtml(body: string, opts: { accent: string; cta: string }): string {
  const accent = /^#[0-9a-f]{3,8}$/i.test(opts.accent) ? opts.accent : '#2563EB';
  const cta = opts.cta.replace(/[<>&"]/g, '');
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=4">
<style>
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; padding: 18px 18px 40px; background: ${LESSON_BG}; color: #EDF0FB;
         font: 16px/1.5 "Open Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; overflow-wrap: anywhere; }
  .desc { color: #C3CAEB; }
  h1, h2, h3, h4 { font-family: Gabarito, "Open Sans", sans-serif; color: #EDF0FB; }
  img, svg, video { max-width: 100%; height: auto; }
  table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; -webkit-overflow-scrolling: touch; }
  td, th { padding: 6px 10px; }
  pre, code { white-space: pre-wrap; }
  details { margin: 10px 0; }
  summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
  h2 { line-height: 1.3; } h3, h4 { line-height: 1.35; }
  a { color: #9DB0FF; }
  .es-next { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; height: 48px; margin-top: 32px;
             border: 0; border-radius: 12px; background: ${accent}; color: #fff; font: 600 16px "Open Sans", -apple-system, Roboto, Arial, sans-serif; }
  .es-next:active { transform: scale(0.97); }
  .es-next:active { transform: scale(0.98); }
</style></head><body>
<div class="desc">${body}</div>
<button class="es-next" type="button" onclick="esSend({ type: 'test' })">${cta} &rarr;</button>
<script>
  function esSend(m) {
    var s = JSON.stringify(m);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (window.parent !== window) window.parent.postMessage(s, '*');
  }
  var last = -1;
  function report() {
    var h = document.documentElement.scrollHeight - window.innerHeight;
    var p = h <= 0 ? 1 : Math.min(1, Math.max(0, window.scrollY / h));
    if (Math.abs(p - last) >= 0.01 || p === 1) { last = p; esSend({ type: 'progress', value: p }); }
  }
  window.addEventListener('scroll', report, { passive: true });
  window.addEventListener('load', report);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (a && /^https?:/i.test(a.href)) { e.preventDefault(); esSend({ type: 'link', href: a.href }); }
  });
</script></body></html>`;
}
