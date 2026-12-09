// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type AlertSettings } from "@/lib/alerts/settings";

vi.mock("@/app/alerts/actions", () => ({
  saveAlertSettings: vi.fn(),
  connectTelegram: vi.fn(),
  disconnectTelegram: vi.fn(),
  sendTestAlert: vi.fn(),
  setEmailAlerts: vi.fn(),
  setHealthAlerts: vi.fn(),
}));

const { AlertRulesForm } = await import("./alert-forms");

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function render(settings: AlertSettings) {
  act(() => root!.render(<AlertRulesForm settings={settings} />));
}

const select = (name: string) =>
  document.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;

describe("AlertRulesForm", () => {
  // React resets a form after its action runs. A <select> whose defaultValue
  // changed after mount must reset to the saved value, not the first one.
  it("keeps the saved amounts when the form resets after a save", () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    render(DEFAULT_SETTINGS);
    expect(select("storm_min_in").value).toBe("6");

    // The user picks new amounts and saves; the page re-renders with them.
    select("storm_min_in").value = "4";
    select("powder_min_in").value = "8";
    render({ ...DEFAULT_SETTINGS, stormMinIn: 4, powderMinIn: 8 });

    act(() => document.querySelector("form")!.reset());
    expect(select("storm_min_in").value).toBe("4");
    expect(select("powder_min_in").value).toBe("8");
  });
});
