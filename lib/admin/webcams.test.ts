import { describe, expect, it } from "vitest";
import { moveWebcam, parseWebcamForm } from "./webcams";

const form = (o: Record<string, string>) => new Map(Object.entries(o));

describe("parseWebcamForm", () => {
  it("accepts a link-only webcam", () => {
    expect(
      parseWebcamForm(
        form({
          label: " Summit ",
          page_url: "https://whiteface.com/mountain/webcams/",
        }),
      ),
    ).toEqual({
      ok: true,
      value: {
        label: "Summit",
        page_url: "https://whiteface.com/mountain/webcams/",
        image_url: null,
      },
    });
  });

  it("keeps an https still image", () => {
    const r = parseWebcamForm(
      form({
        label: "Base",
        page_url: "https://example.com/cams",
        image_url: "https://example.com/base.jpg",
      }),
    );
    expect(r.ok && r.value.image_url).toBe("https://example.com/base.jpg");
  });

  it("rejects bad input", () => {
    const r = parseWebcamForm(
      form({
        label: "",
        page_url: "javascript:alert(1)",
        image_url: "http://example.com/a.jpg",
      }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual([
        "image_url",
        "label",
        "page_url",
      ]);
  });

  it("rejects a long label", () => {
    const r = parseWebcamForm(
      form({ label: "x".repeat(81), page_url: "https://example.com/" }),
    );
    expect(r.ok).toBe(false);
  });
});

describe("moveWebcam", () => {
  const rows = [
    { id: 10, sort: 0 },
    { id: 11, sort: 1 },
    { id: 12, sort: 2 },
  ];

  it("swaps with the neighbour", () => {
    expect(moveWebcam(rows, 12, "up")).toEqual([
      { id: 12, sort: 1 },
      { id: 11, sort: 2 },
    ]);
    expect(moveWebcam(rows, 10, "down")).toEqual([
      { id: 11, sort: 0 },
      { id: 10, sort: 1 },
    ]);
  });

  it("does nothing at the ends or for an unknown id", () => {
    expect(moveWebcam(rows, 10, "up")).toEqual([]);
    expect(moveWebcam(rows, 12, "down")).toEqual([]);
    expect(moveWebcam(rows, 99, "up")).toEqual([]);
  });

  it("renumbers ties by id", () => {
    const tied = [
      { id: 5, sort: 0 },
      { id: 3, sort: 0 },
      { id: 4, sort: 7 },
    ];
    expect(moveWebcam(tied, 4, "up")).toEqual([
      { id: 4, sort: 1 },
      { id: 5, sort: 2 },
    ]);
  });
});
