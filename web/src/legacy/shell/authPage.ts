import { forwardToOldApp } from "@/lib/legacy";

/**
 * The learner design's small account pages (Web-Forgot, Web-Forgot-sent, Web-Reset) on the same left-picture
 * layout as sign in. The old routes still decide everything (sending the email, checking the link, saving the new
 * password); these draw the answer they give (the template's values) in the new design.
 */
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const page = (title: string, inner: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} | Eschool</title>
<link rel="preload" href="/legacy/kit/fonts/Figtree.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/legacy/kit/learner-web.css?v=10"></head><body style="margin: 0">
<div class="bare"><div class="half"><section class="art" aria-label="Eschool"><img src="/legacy/kit/auth-art.svg" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: top">
<a href="/" style="position: absolute; left: 40px; top: 32px; display: flex; align-items: center; gap: 10px; font-size: 21px; font-weight: 650; color: #fff; text-decoration: none"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 28 28"><polygon points="14,4 27,11 14,18 1,11" fill="#fff"></polygon><path d="M6 15v6c4 4 12 4 16 0v-6l-8 4z" fill="#fff"></path></svg>Eschool</a>
<div style="position: absolute; left: 40px; right: 40px; bottom: 44px"><p style="font-size: 50px; line-height: 54px; font-weight: 700; letter-spacing: -.03em; margin: 0">Education<br>is a right.</p></div></section>
<main class="fm" id="main"><div>${inner}</div></main></div></div>
<script>document.querySelectorAll('.pw button').forEach(function(b){b.onclick=function(){var i=b.parentNode.querySelector('input');var s=i.type==='password';i.type=s?'text':'password';b.textContent=s?'Hide':'Show';b.setAttribute('aria-pressed',String(s));};});</script></body></html>`;
const err = (m: unknown) => (m ? `<p class="errt" role="alert" style="font-size: 13.5px; background: #FDF0F0; border-radius: 9px; padding: 10px 12px; margin: 0 0 14px">${esc(m)}</p>` : "");

async function context(request: Request) {
  const r = await forwardToOldApp(request);
  if (!r.headers.get("x-eschool-template")) return { r, c: null };   // a redirect (signed in, or done): as the old route answered
  const { context: c } = (await r.json()) as { context: Record<string, unknown> };
  return { r, c };
}
function html(body: string, status = 200, from?: Response) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of from?.headers.getSetCookie() ?? []) headers.append("set-cookie", c);
  return new Response(body, { status, headers });
}

export async function forgotPage(request: Request) {
  const { r, c } = await context(request);
  if (!c) return r;
  if (c.sent) return html(page("Check your email", `<h1>Check your email</h1><p class="mu" style="font-size: 14.5px; line-height: 21px; margin: 4px 0 18px">If <b style="color: #191E33">${esc(c.email)}</b> has an Eschool account, we sent a link to reset the password. It works for one hour.</p><div class="say"><span class="gr"><b>Nothing came?</b>Look in Spam or Promotions, or wait a minute and try again.</span></div><div class="act2"><a class="bt" href="/Login">Back to sign in</a><a class="tx" href="/forgot-password">Send it again</a></div>`), 200, r);
  return html(page("Forgot password", `<a class="bk" href="/Login">← Sign in</a><h1>Forgot your password?</h1><p class="mu" style="font-size: 14.5px; line-height: 21px; margin: 4px 0 18px">Type your email. We'll send a link to choose a new password.</p>${err(c.error)}<form method="post" action="/forgot-password"><label class="lab">Email<input type="email" name="email" value="${esc(c.email)}" autocomplete="email" required placeholder="you@example.com"></label><button class="bt" style="width: 100%; margin-top: 18px; justify-content: center">Send the link</button></form><p class="mu" style="margin-top: 16px">Remembered it? <a class="tx" href="/Login">Sign in</a></p>`), r.status, r);
}
export async function resetPage(request: Request) {
  const { r, c } = await context(request);
  if (!c) return r;
  if (c.invalid) return html(page("Link not working", `<h1>This link doesn't work any more</h1><p class="mu" style="font-size: 14.5px; line-height: 21px; margin: 4px 0 18px">${esc(c.invalid)}</p><div class="act2"><a class="bt" href="/forgot-password">Get a new link</a><a class="tx" href="/Login">Sign in</a></div>`), r.status, r);
  const action = new URL(request.url).pathname;
  return html(page("Choose a new password", `<h1>Choose a new password</h1><p class="mu" style="font-size: 14.5px; line-height: 21px; margin: 4px 0 18px">For <b style="color: #191E33">${esc(c.email)}</b>. 8 characters, with a capital, a number and a symbol.</p>${err(c.error)}<form method="post" action="${esc(action)}"><label class="lab">New password<span class="pw"><input type="password" name="password" autocomplete="new-password" required minlength="8"><button type="button" aria-label="Show password">Show</button></span></label><label class="lab" style="margin-top: 14px">Type it again<span class="pw"><input type="password" name="confirm" autocomplete="new-password" required><button type="button" aria-label="Show password">Show</button></span></label><button class="bt" style="width: 100%; margin-top: 18px; justify-content: center">Save my new password</button></form>`), r.status, r);
}
