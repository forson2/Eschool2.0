import type { Metadata, Viewport } from "next";


export const metadata: Metadata = {
  title: "Eschool",
  description: "eSchool: online lessons, live classes and private teachers for learners in Kenya, with progress parents can follow.",
  icons: {
    icon: {
      type: "image/svg+xml",
      url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%2360A5FA'/%3E%3Cstop offset='100%25' stop-color='%232DD4BF'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='12' fill='%230F172A'/%3E%3Cpath d='M32 4 62 19 32 34 2 19Z' fill='url(%23g)'/%3E%3Cpath d='M13 24v14c0 4.5 8.5 11 19 11s19-6.5 19-11V24' fill='none' stroke='url(%23g)' stroke-width='5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M62 19v18' fill='none' stroke='url(%23g)' stroke-width='5' stroke-linecap='round'/%3E%3Ccircle cx='62' cy='41' r='4' fill='%232DD4BF'/%3E%3C/svg%3E",
    },
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0F172A" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/* eslint-disable-next-line @next/next/no-css-tags -- served unchanged on purpose: the build would rewrite it */}
        {/* Font Awesome 6.4.0, the same file the old pages loaded from cdnjs, served unchanged from this site */}
        <link rel="stylesheet" href="/vendor/fontawesome-6.4.0/css/all.min.css" precedence="vendor" />
      </head>
      <body>{children}</body>
    </html>
  );
}
