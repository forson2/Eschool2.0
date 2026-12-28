import type { ReactNode } from "react";

/**
 * The learner design's sign-in screens (Web-Main, Web-Sign-in-error, Web-Create-account): the dark picture on the
 * left ("Education is a right.") and the form on the right. Styles: /legacy/kit/learner-web.css (.bare, .half, .fm).
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <>
      <link rel="preload" href="/legacy/kit/fonts/Figtree.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="stylesheet" href="/legacy/kit/learner-web.css?v=10" precedence="page" />
      <div className="bare">
        <div className="half">
          <section className="art" aria-label="Eschool">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/legacy/kit/auth-art.svg" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            <a href="/" style={{ position: "absolute", left: 40, top: 32, display: "flex", alignItems: "center", gap: 10, fontSize: 21, fontWeight: 650, color: "#fff", textDecoration: "none" }}>
              <svg aria-hidden="true" width="30" height="30" viewBox="0 0 28 28"><polygon points="14,4 27,11 14,18 1,11" fill="#fff" /><path d="M6 15v6c4 4 12 4 16 0v-6l-8 4z" fill="#fff" /></svg>Eschool
            </a>
            <div style={{ position: "absolute", left: 40, right: 40, bottom: 44 }}>
              <p style={{ fontSize: 50, lineHeight: "54px", fontWeight: 700, letterSpacing: "-.03em", margin: 0 }}>Education<br />is a right.</p>
              <p style={{ fontSize: 15, lineHeight: "23px", color: "#C9D1F2", maxWidth: 390, marginTop: 14 }}>Premium online learning built around real skills, clear video lessons, and a path that actually gets you somewhere.</p>
            </div>
          </section>
          <main className="fm" id="main"><div>{children}</div></main>
        </div>
      </div>
    </>
  );
}
