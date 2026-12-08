"use client";

import { ThemeProvider } from "next-themes";
import { ErrorNotice } from "@/components/error-notice";
import { geistMono, geistSans } from "@/lib/fonts";
import "./globals.css";

/**
 * Shown when the root layout itself failed in the browser (the header, the chat, the theme). It replaces the layout,
 * so it brings its own document, styles, fonts and theme. No header or footer: they may be what failed, and the
 * footer's profile comes from the server. No `metadata` in a client component, hence React's `<title>`.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    // As in the root layout: next-themes sets the `dark` class on <html>, so this one attribute may differ.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-dvh">
        <title>Something went wrong</title>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <main id="main">
            <ErrorNotice retry={retry} fullReload />
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
