"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { ToastProvider } from "@/components/ui/toast";
import { Spinner } from "@/components/ui/spinner";
import { UserDataProvider, usePreferences, useProfile } from "@/data/hooks";
import { getProfile } from "@/data/repo";
import { cn } from "@/lib/cn";
import { onboardingHref } from "@/lib/safe-next";
import { Wordmark } from "./credo-mark";
import { destinationsFor, isChromeless, isGateExempt } from "./nav";

/** Client shell for everything under /app: providers, onboarding gate, tab bar and rail. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <UserDataProvider>
          <Chrome>{children}</Chrome>
        </UserDataProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

/*
 * Layout note: everything that depends on the pathname lives in small islands inside <Suspense>,
 * so route children are never inside a boundary that waits for URL data (dynamic [id] routes
 * cannot know the pathname at prerender time). Islands signal state to the static frame through
 * hidden markers matched with :has() — [data-chromeless] and [data-gate-pending].
 */
function Chrome({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      <a
        href="#main"
        className="sr-only z-(--z-skip-link) rounded-control bg-text px-4 py-2 text-bg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Suspense fallback={<Rail pathname={null} />}>
        <PathRail />
      </Suspense>
      <main id="main" className="min-w-0 lg:pl-64 [:root:has([data-chromeless])_&]:lg:pl-0">
        <div className="mx-auto w-full max-w-[760px] px-gutter pb-tabbar lg:px-8 [:root:has([data-chromeless])_&]:pb-safe">
          <Suspense fallback={<GatePending />}>
            <OnboardingGate />
          </Suspense>
          <div className="[:root:has([data-gate-pending])_&]:hidden">{children}</div>
        </div>
      </main>
      <Suspense fallback={<TabBar pathname={null} />}>
        <PathTabBar />
      </Suspense>
    </div>
  );
}

function PathRail() {
  const pathname = usePathname();
  if (isChromeless(pathname)) return <span data-chromeless hidden />;
  return <Rail pathname={pathname} />;
}

function PathTabBar() {
  const pathname = usePathname();
  return isChromeless(pathname) ? null : <TabBar pathname={pathname} />;
}

function GatePending() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center animate-rise text-text-3 [animation-delay:400ms]">
      <span data-gate-pending hidden />
      <Spinner size={20} />
    </div>
  );
}

/**
 * Sends people without a finished profile to /app/onboarding. Route content always renders (so it
 * prerenders and navigations stay instant) but stays hidden until the profile check passes.
 */
function OnboardingGate() {
  const pathname = usePathname();
  const profile = useProfile();
  const router = useRouter();
  const exempt = isGateExempt(pathname);
  const needsOnboarding = profile !== undefined && !profile?.onboardedAt;

  useEffect(() => {
    if (exempt || !needsOnboarding) return;
    // Confirm against the database before redirecting: a live query restored with a route kept
    // alive by the router can report the profile as it was on an earlier visit (no profile yet)
    // for a moment, which would bounce someone who just finished onboarding back into it.
    let cancelled = false;
    void getProfile().then((p) => {
      // A deep link (a shared program, a notification) survives onboarding as `?next=`.
      if (!cancelled && !p?.onboardedAt) router.replace(onboardingHref(`${pathname}${window.location.search}`));
    });
    return () => {
      cancelled = true;
    };
  }, [exempt, needsOnboarding, router, pathname]);

  const ready = exempt || (profile !== undefined && !needsOnboarding);
  return ready ? null : <GatePending />;
}

function TabBar({ pathname }: { pathname: string | null }) {
  const destinations = destinationsFor(usePreferences());
  return (
    <nav
      aria-label="Main"
      style={{ viewTransitionName: "app-tabbar" }}
      className="fixed inset-x-0 bottom-0 z-(--z-chrome) border-t border-border bg-surface/92 pb-safe backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <ul className="mx-auto flex h-(--tabbar-h) max-w-[560px] px-safe">
        {destinations.map((d) => {
          const active = pathname !== null && d.match(pathname);
          const Icon = d.icon;
          return (
            <li key={d.href} className="flex flex-1">
              <Link
                href={d.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex flex-1 flex-col items-center justify-center gap-1 rounded-control transition-colors duration-150 focus-visible:outline-offset-[-4px]",
                  active ? "text-text" : "text-text-3 active:text-text-2",
                )}
              >
                <span className="relative flex items-center justify-center">
                  <Icon
                    aria-hidden
                    className="size-[23px] transition-transform duration-150 group-active:scale-90"
                    strokeWidth={active ? 2.1 : 1.7}
                  />
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-[14px]",
                    active ? "font-semibold" : "font-medium",
                  )}
                >
                  {d.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Rail({ pathname }: { pathname: string | null }) {
  const destinations = destinationsFor(usePreferences());
  return (
    <aside
      style={{ viewTransitionName: "app-rail" }}
      className="fixed inset-y-0 left-0 z-(--z-chrome) hidden w-64 flex-col border-r border-border bg-bg px-5 pt-8 pb-6 lg:flex"
    >
      <Link
        href="/app"
        className="mb-10 self-start rounded-control px-2 py-1"
        aria-label="Credo, Today"
      >
        <Wordmark />
      </Link>
      <nav aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          {destinations.map((d) => {
            const active = pathname !== null && d.match(pathname);
            const Icon = d.icon;
            return (
              <li key={d.href}>
                <Link
                  href={d.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-3 rounded-control px-3 text-15 transition-colors duration-150",
                    active
                      ? "bg-surface-2 font-semibold text-text"
                      : "font-medium text-text-2 hover:bg-surface-2/60 hover:text-text",
                  )}
                >
                  <Icon aria-hidden className="size-5" strokeWidth={active ? 2.1 : 1.75} />
                  {d.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
