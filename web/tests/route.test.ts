import { describe, expect, it } from "vitest";
import { pageFromLocation, pagePath } from "../src/route";

const ids = ["trade", "draft", "moves"];
const at = (pathname: string, hash = "") => pageFromLocation(ids, "trade", { pathname, hash });

describe("page addresses", () => {
  it("reads the page from the path", () => {
    expect(at("/draft")).toBe("draft");
    expect(at("/draft/")).toBe("draft");
    expect(at("/draft.html")).toBe("draft");
  });
  it("keeps old #page links working", () => {
    expect(at("/", "#moves")).toBe("moves");
    expect(at("/index.html", "#draft")).toBe("draft");
  });
  it("falls back for the home page and unknown addresses", () => {
    expect(at("/")).toBe("trade");
    expect(at("/nope", "#nope")).toBe("trade");
  });
  it("keeps the season in the address", () => {
    expect(pagePath("draft", "?sezon=2025")).toBe("/draft?sezon=2025");
  });
});
