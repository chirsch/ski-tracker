import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { InstallHintView } from "./install-hint";
import { OfflineNote } from "./pwa";

const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

describe("OfflineNote", () => {
  const savedAt = new Date(2026, 10, 29, 7, 42);
  const now = new Date(2026, 10, 29, 9, 0);

  it("says the data is from the saved time", () => {
    const html = renderToStaticMarkup(
      <OfflineNote savedAt={savedAt} offline now={now} />,
    );
    expect(text(html)).toContain("Offline, showing data from today 7:42 AM.");
    expect(html).toContain('role="status"');
    expect(html).not.toContain("Reload");
  });

  it("offers a reload on a weak connection", () => {
    const html = renderToStaticMarkup(
      <OfflineNote savedAt={savedAt} offline={false} now={now} />,
    );
    expect(text(html)).toContain(
      "Weak connection, showing data from today 7:42 AM.",
    );
    expect(html).toContain("Reload");
  });
});

describe("InstallHintView", () => {
  it("gives iOS the Share steps and no install button", () => {
    const html = renderToStaticMarkup(
      <InstallHintView kind="ios" onInstall={vi.fn()} onDismiss={vi.fn()} />,
    );
    expect(text(html)).toContain("tap Share, then Add to Home Screen");
    expect(html).not.toContain(">Install<");
    expect(html).toContain('aria-label="Dismiss install hint"');
  });

  it("shows an Install button when Chrome can prompt", () => {
    const html = renderToStaticMarkup(
      <InstallHintView kind="prompt" onInstall={vi.fn()} onDismiss={vi.fn()} />,
    );
    expect(html).toContain(">Install<");
  });
});
