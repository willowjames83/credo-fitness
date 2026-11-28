"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  THEME_COLORS,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

interface ThemeValue {
  /** What the user chose. */
  preference: ThemePreference;
  /** What is applied now. */
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(theme: ResolvedTheme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
}

function currentResolved(): ResolvedTheme {
  const pref = readPreference();
  return pref === "system" ? systemTheme() : pref;
}

function subscribe(notify: () => void) {
  // External changes (system setting, another tab) are applied here, outside React, so the
  // hydration pass can never flip the theme the pre-paint script chose.
  const onChange = () => {
    apply(currentResolved());
    notify();
  };
  listeners.add(notify);
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", onChange);
  const onStorage = (e: StorageEvent) => e.key === THEME_STORAGE_KEY && onChange();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    mql.removeEventListener("change", onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const snapshot = () => `${readPreference()}|${systemTheme()}`;

/**
 * Light / dark / system theme. The initial theme is applied before paint by the script in the
 * root layout; this keeps it in sync afterwards (system changes, other tabs, the user's choice).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const snap = useSyncExternalStore(subscribe, snapshot, () => "system|light");
  const [pref, sys] = snap.split("|") as [ThemePreference, ResolvedTheme];
  const resolved: ResolvedTheme = pref === "system" ? sys : pref;

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode): the choice lasts for this page only.
    }
    apply(next === "system" ? systemTheme() : next);
    listeners.forEach((l) => l());
  }, []);

  const value = useMemo(() => ({ preference: pref, resolved, setPreference }), [pref, resolved, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside <ThemeProvider>.");
  return value;
}
