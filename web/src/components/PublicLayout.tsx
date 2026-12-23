import { css } from "@/legacy/assets";
import { FrontenGuest } from "@/legacy/markup/FrontenGuest";
import { FrontenSigned } from "@/legacy/markup/FrontenSigned";
import { FrontenScript } from "@/legacy/scripts/FrontenScript";
import { isSignedIn } from "@/lib/session";

/**
 * The old public layout (templates/Home/fronten.html): the top bar, the phone menu and <main>.
 * `here` is the page's address; it decides which link is highlighted, exactly as before.
 */
export async function PublicLayout({ here, children }: { here: string; children: React.ReactNode }) {
  const active = (href: string) =>
    here === href || (href === "/" && here === "/intro") || (href === "/support" && ["/policies", "/career"].includes(here));
  const T = (kind: string, href: string) =>
    kind === "active" ? (active(href) ? "active" : undefined) : kind === "current" ? (active(href) ? "page" : undefined) : undefined;
  const Top = (await isSignedIn()) ? FrontenSigned : FrontenGuest;
  return (
    <>
      <link rel="stylesheet" href={css("fronten")} precedence="page" />
      <Top T={T} />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <FrontenScript />
    </>
  );
}
