import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { getLang } from "@/lib/i18n-server";

export const metadata: Metadata = {
  title: "Qanysh Marketing",
  description: "Qanysh Olympiad Academy — AI Marketing Management System",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body>{children}</body>
    </html>
  );
}
