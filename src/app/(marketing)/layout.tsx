import "@/components/marketing/marketing.css";
import { CountOnce } from "@/components/growth/count-once";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mk-site flex min-h-dvh flex-col bg-bg px-safe">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-text px-4 py-2 text-15 text-bg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <CountOnce event="landing_viewed" />
    </div>
  );
}
