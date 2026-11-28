/**
 * Theme constants shared by the pre-paint script (root layout) and the ThemeProvider.
 * The two colours below are the `bg` tokens from globals.css, needed as literal values for
 * `<meta name="theme-color">` (the browser chrome cannot read CSS variables).
 */
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "credo-theme";
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#FAF8F4",
  dark: "#0D0C0B",
};

/**
 * Runs synchronously in <head> before first paint: resolves the stored preference (or the
 * system setting) and applies `data-theme`, `color-scheme` and the theme-color meta.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement,s=null;try{s=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})}catch(e){}var t=s==="light"||s==="dark"?s:(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");d.setAttribute("data-theme",t);d.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="dark"?${JSON.stringify(
  THEME_COLORS.dark,
)}:${JSON.stringify(THEME_COLORS.light)})}catch(e){}})()`;
