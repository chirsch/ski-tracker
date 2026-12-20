/**
 * Light / dark appearance. "system" follows the device; "light" and "dark"
 * pin it. The choice lives in localStorage (per device, like the OS setting it
 * overrides) and shows up as data-theme on <html>, which globals.css and the
 * Tailwind `dark:` variant read. With no data-theme the page follows
 * prefers-color-scheme, so it still works without JavaScript.
 */
export type ThemePreference = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "ski-theme";
export const THEME_CHANGE_EVENT = "ski-theme-change";

/** Browser chrome colours, matching --background in globals.css. */
export const THEME_COLORS = { light: "#ffffff", dark: "#0a0a0a" } as const;

export function parseTheme(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function readTheme(): ThemePreference {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

/** Saves the choice and applies it to the page at once. */
export function setTheme(pref: ThemePreference): void {
  try {
    if (pref === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Private mode or storage blocked: still switch for this page view.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** Kept in step with THEME_SCRIPT, which does the same before first paint. */
export function applyTheme(pref: ThemePreference): void {
  const root = document.documentElement;
  if (pref === "system") delete root.dataset.theme;
  else root.dataset.theme = pref;
  syncThemeColor(pref);
}

/**
 * Points every theme-color meta at the pinned colour, or back at its own
 * light/dark colour for "system".
 */
function syncThemeColor(pref: ThemePreference): void {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const own = (m.getAttribute("media") ?? "").includes("dark")
      ? THEME_COLORS.dark
      : THEME_COLORS.light;
    m.setAttribute("content", pref === "system" ? own : THEME_COLORS[pref]);
  });
}

/**
 * Runs in <head> before the page paints, so a pinned theme never flashes the
 * other one. Also follows changes made in another tab.
 */
export const THEME_SCRIPT = `(function(){var K=${JSON.stringify(
  THEME_STORAGE_KEY,
)},C=${JSON.stringify(
  THEME_COLORS,
)};function a(){var p=null;try{p=localStorage.getItem(K)}catch(e){}var r=document.documentElement;if(p==="light"||p==="dark")r.dataset.theme=p;else{delete r.dataset.theme;p=null}var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++){var d=(m[i].getAttribute("media")||"").indexOf("dark")>=0;m[i].setAttribute("content",p?C[p]:d?C.dark:C.light)}}a();try{new MutationObserver(function(){if(document.documentElement.dataset.theme)a()}).observe(document.head,{childList:true})}catch(e){}window.addEventListener("storage",function(e){if(e.key===K||e.key===null){a();window.dispatchEvent(new Event(${JSON.stringify(
  THEME_CHANGE_EVENT,
)}))}})})();`;
