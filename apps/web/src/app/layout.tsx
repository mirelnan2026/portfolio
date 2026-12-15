import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SkipLink } from "@/components/layout/skip-link";
import { E2eErrorTrigger } from "@/components/e2e-error-trigger";
import { getProfile } from "@/features/portfolio/queries";
import { pageSections } from "@/features/portfolio/sections";
import { ChatOpenProvider } from "@/features/chat/chat-open";
import { ChatFab } from "@/features/chat/components/chat-fab";
import { ChatMenuItem } from "@/features/chat/components/chat-menu-item";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { geistMono, geistSans } from "@/lib/fonts";
import { siteUrl } from "@/lib/site";
import "./globals.css";

/** What every page inherits: the origin for absolute URLs, and a title for pages without their own (404). */
export async function generateMetadata(): Promise<Metadata> {
  const profile = await getProfile();
  return {
    // A string, not a URL: cached values must be serialisable.
    metadataBase: siteUrl,
    // A page's own title becomes "<title> · <name>"; the home page sets an absolute one.
    title: { default: `${profile.name} · Portfolio`, template: `%s · ${profile.name}` },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const profile = await getProfile();
  const page = (
    <>
      <SiteHeader
        sections={pageSections}
        // Each flag compared here, as for the chat (ADR 0013): a build with one off has no link to its page.
        pages={
          process.env.JOB_MATCH_ENABLED === "true"
            ? [{ href: "/job-match", label: "Job match" }]
            : []
        }
        actions={process.env.CHAT_ENABLED === "true" ? <ChatPanel /> : null}
        menuActions={process.env.CHAT_ENABLED === "true" ? <ChatMenuItem /> : undefined}
      />
      <main id="main">{children}</main>
      {/* The MCP server's page is a reference, like the accessibility statement: its link sits beside it in the
          footer, not in the header (owner decision, 2026-12-15). A ternary on the flag, as everywhere (ADR 0013). */}
      <SiteFooter
        name={profile.name}
        email={profile.email}
        linkedinUrl={profile.linkedinUrl}
        pages={process.env.MCP_ENABLED === "true" ? [{ href: "/mcp", label: "MCP server" }] : []}
      />
      {/* The chat's floating button on phones, and room under the footer so it never covers the footer's links. */}
      {/* A ternary, as everywhere the flag decides (ADR 0013): with `&&` the bundler kept ChatFab in a false build. */}
      {process.env.CHAT_ENABLED === "true" ? (
        <>
          <div aria-hidden="true" className="h-20 sm:hidden" />
          <ChatFab />
        </>
      ) : null}
      {/* Test hook for global-error.tsx, only in CI builds (E2E_ERROR_PAGES); a ternary, so other builds drop it. */}
      {process.env.E2E_ERROR_PAGES === "true" ? <E2eErrorTrigger boundary="global" /> : null}
    </>
  );

  return (
    // next-themes sets the `dark` class on <html> before React hydrates, so the server HTML and the
    // browser DOM differ there on purpose: suppressHydrationWarning silences that one attribute only.
    // `data-scroll-behavior="smooth"`: globals.css scrolls smoothly (reduced motion aside), which Next 16 no longer
    // turns off for a change of page; with it, a new page starts at its top at once and anchors stay smooth.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-dvh">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SkipLink />
          {/* Compared here, not in a helper: next.config inlines the value, so a false build drops the imports.
              The provider holds whether the panel is open, for the header's button, the hero's, the floating one
              and ⌘K. */}
          {process.env.CHAT_ENABLED === "true" ? <ChatOpenProvider>{page}</ChatOpenProvider> : page}
        </ThemeProvider>

        {/* Cookieless page views, served first-party from /_vercel/insights (no consent banner needed). Not under
            `next dev`: there the package loads a debug script from Vercel's CDN, which the CSP (`'self'`) blocks, and a
            local run counts nothing anyway. */}
        {process.env.NODE_ENV === "production" ? <Analytics /> : null}
      </body>
    </html>
  );
}
