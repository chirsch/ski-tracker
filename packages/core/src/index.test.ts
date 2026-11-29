import { describe, expect, it } from "vitest";
import { CORE_PACKAGE } from "./index.ts";

describe("@ski/core", () => {
  it("is importable", () => {
    expect(CORE_PACKAGE).toBe("@ski/core");
  });
});
