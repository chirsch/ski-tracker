// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DIGEST, type DigestSettings } from "@/lib/digest/settings";

vi.mock("@/app/alerts/actions", () => ({
  saveDigestSettings: vi.fn(),
  sendTestDigest: vi.fn(),
}));

const { DigestForm } = await import("./digest-form");

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const MOUNTAINS = [
  { id: 1, name: "Belleayre" },
  { id: 2, name: "Gore" },
  { id: 3, name: "Whiteface" },
];

function render(settings: DigestSettings, followedIds = [2, 3]) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  act(() =>
    root!.render(
      <DigestForm
        settings={settings}
        mountains={MOUNTAINS}
        followedIds={followedIds}
        email="chris@example.com"
      />,
    ),
  );
  return div;
}

const checked = (div: HTMLElement, sel: string) =>
  [...div.querySelectorAll<HTMLInputElement>(sel)]
    .filter((i) => i.checked)
    .map((i) => i.value);

describe("DigestForm", () => {
  it("starts off, with weekends and 7 AM picked", () => {
    const div = render(DEFAULT_DIGEST);
    expect(
      div.querySelector<HTMLInputElement>('input[name="enabled"]')!.checked,
    ).toBe(false);
    expect(checked(div, 'input[name="day"]').sort()).toEqual(["0", "6"]);
    expect(
      div.querySelector<HTMLSelectElement>('select[name="send_hour"]')!.value,
    ).toBe("7");
    expect(div.textContent).toContain("The ones I follow (2)");
    // The mountain list only shows when picking.
    expect(div.querySelectorAll('input[name="mountain"]')).toHaveLength(0);
  });

  it("shows the picker with the followed mountains ticked when switching to pick", () => {
    const div = render(DEFAULT_DIGEST);
    const pick = div.querySelector<HTMLInputElement>(
      'input[name="which"][value="pick"]',
    )!;
    act(() => pick.click());
    expect(div.querySelectorAll('input[name="mountain"]')).toHaveLength(3);
    expect(checked(div, 'input[name="mountain"]')).toEqual(["2", "3"]);
  });

  it("shows a saved pick", () => {
    const div = render({
      ...DEFAULT_DIGEST,
      enabled: true,
      days: [1, 3],
      sendHour: 6,
      mountainIds: [1],
    });
    expect(
      div.querySelector<HTMLInputElement>('input[name="enabled"]')!.checked,
    ).toBe(true);
    expect(checked(div, 'input[name="day"]').sort()).toEqual(["1", "3"]);
    expect(checked(div, 'input[name="mountain"]')).toEqual(["1"]);
  });
});
