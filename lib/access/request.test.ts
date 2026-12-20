import { describe, expect, it } from "vitest";
import { NAME_MAX, NOTE_MAX, parseAccessRequest } from "./request";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe("parseAccessRequest", () => {
  it("trims and keeps an empty note as null", () => {
    expect(parseAccessRequest(form({ name: "  Sam ", note: "  " }))).toEqual({
      ok: true,
      value: { name: "Sam", note: null },
    });
  });

  it("keeps the note", () => {
    expect(
      parseAccessRequest(form({ name: "Sam", note: "Gore buddy" })),
    ).toEqual({ ok: true, value: { name: "Sam", note: "Gore buddy" } });
  });

  it("needs a name", () => {
    expect(parseAccessRequest(form({ note: "hi" }))).toEqual({
      ok: false,
      message: "Enter your name.",
    });
  });

  it("caps the lengths", () => {
    expect(
      parseAccessRequest(form({ name: "x".repeat(NAME_MAX + 1) })).ok,
    ).toBe(false);
    expect(
      parseAccessRequest(form({ name: "Sam", note: "x".repeat(NOTE_MAX + 1) }))
        .ok,
    ).toBe(false);
    expect(
      parseAccessRequest(form({ name: "Sam", note: "x".repeat(NOTE_MAX) })).ok,
    ).toBe(true);
  });
});
