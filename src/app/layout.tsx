import type { Metadata, Viewport } from "next";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "./globals.css";
import { PwaClient } from "@/components/pwa/pwa-client";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/lib/theme";

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://credo.fit";
const DESCRIPTION =
  "Strength, stability, cardio and protein. One app, one score. Built on the science of living longer and better.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "Credo",
  title: {
    default: "Credo — Train for Longevity",
    template: "%s · Credo",
  },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Credo",
    title: "Credo — Train for the body you want today, and need at 80",
    description: DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Credo — Train for the body you want today, and need at 80",
    description: DESCRIPTION,
  },
  appleWebApp: { capable: true, title: "Credo", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_COLORS.light} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <PwaClient />
      </body>
    </html>
  );
}
