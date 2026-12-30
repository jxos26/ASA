import type { Metadata, Viewport } from "next";
import { Archivo, Montserrat } from "next/font/google";
import "./globals.css";

// Archivo, the ASA brand face. Variable in weight and width (condensed for scores and headings).
const archivo = Archivo({ variable: "--font-sans", subsets: ["latin"], axes: ["wdth"] });
// Montserrat (OFL), only for the "Arimao Sports Academy" wordmark: geometric tracked capitals like the logo's lettering.
const montserrat = Montserrat({ variable: "--font-brand", subsets: ["latin"], weight: "600" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.arimaosportsacademy.com"),   // full links for shared previews
  title: { default: "Arimao Sports Academy", template: "%s · ASA" },
  description: "Badminton tournaments, results and live scores from Arimao Sports Academy.",
  openGraph: { siteName: "Arimao Sports Academy", type: "website", locale: "en_PH" },   // Facebook and Messenger link cards
};

export const viewport: Viewport = { themeColor: "#060642" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${montserrat.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
