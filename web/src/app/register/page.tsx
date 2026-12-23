import "@/legacy/fonts/fronten";
import "@/legacy/fonts/register";

import type { Metadata } from "next";

import { PublicLayout } from "@/components/PublicLayout";
import { css } from "@/legacy/assets";
import { Register } from "@/legacy/markup/Register";
import { RegisterMessage } from "@/legacy/markup/RegisterMessage";
import { RegisterScript } from "@/legacy/scripts/RegisterScript";
import { readFlash } from "@/lib/session";

export const metadata: Metadata = { title: "Eschool" };
export const dynamic = "force-dynamic";

/** Sign up (old Home/register.html). The form posts to /register; on a problem it comes back here with
 *  the message, and the country stays chosen (the old page kept only that). */
export default async function RegisterPage() {
  const flash = await readFlash();
  const message = flash.message ? <RegisterMessage T={() => flash.message} /> : null;
  return (
    <PublicLayout here="/register">
      <link rel="stylesheet" href={css("register")} precedence="page" />
      <Register message={message} country={flash.country ?? ""} />
      <RegisterScript />
    </PublicLayout>
  );
}
