// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyTheme,
  parseTheme,
  readTheme,
  setTheme,
  THEME_CHANGE_EVENT,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
} from "./theme";

function addThemeMetas() {
  document.head.innerHTML = `
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a">`;
}
const metaColors = () =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
    m.getAttribute("content"),
  );

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  addThemeMetas();
});
afterEach(() => localStorage.clear());

describe("parseTheme", () => {
  it("keeps light and dark and treats anything else as system", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("purple")).toBe("system");
  });
});

describe("setTheme", () => {
  it("pins a theme on <html>, saves it and tells listeners", () => {
    let told = 0;
    const on = () => told++;
    window.addEventListener(THEME_CHANGE_EVENT, on);
    setTheme("dark");
    window.removeEventListener(THEME_CHANGE_EVENT, on);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(readTheme()).toBe("dark");
    expect(metaColors()).toEqual(["#0a0a0a", "#0a0a0a"]);
    expect(told).toBe(1);
  });

  it("goes back to following the device on system", () => {
    setTheme("light");
    setTheme("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(metaColors()).toEqual(["#ffffff", "#0a0a0a"]);
  });
});

describe("THEME_SCRIPT", () => {
  const run = () => new Function(THEME_SCRIPT)();

  it("applies a saved choice before paint", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    run();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(metaColors()).toEqual(["#ffffff", "#ffffff"]);
  });

  it("leaves the page on the device setting with nothing saved", () => {
    applyTheme("dark");
    run();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("recolours a theme-color meta added later", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    run();
    document.head.insertAdjacentHTML(
      "beforeend",
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a">',
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(metaColors()).toEqual(["#ffffff", "#ffffff", "#ffffff"]);
  });

  it("ignores a bad saved value", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "<script>");
    run();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
