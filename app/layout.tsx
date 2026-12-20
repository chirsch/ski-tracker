import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand-mark";
import { InstallHint } from "@/components/pwa/install-hint";
import { Pwa } from "@/components/pwa/pwa";
import { UserMenu } from "@/components/user-menu";
import { THEME_COLORS, THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ski Tracker",
  description: "Conditions, weather and history for Northeast ski mountains",
  applicationName: "Ski Tracker",
  appleWebApp: {
    capable: true,
    title: "Ski Tracker",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets data-theme before React hydrates.
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* A pinned light/dark choice, applied before first paint (lib/theme.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <Pwa />
        <InstallHint />
        <header className="border-b border-black/10 dark:border-white/10">
          <nav className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold tracking-tight"
            >
              <BrandMark className="h-5 w-7" />
              Ski Tracker
            </Link>
            <Suspense>
              <UserMenu />
            </Suspense>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
          {children}
        </main>
        {/* Vercel Web Analytics and Speed Insights. Suspense because both read search params. */}
        <Suspense>
          <Analytics />
          <SpeedInsights />
        </Suspense>
      </body>
    </html>
  );
}
