import { describe, expect, it } from "vitest";
import { cleanFilename, createUploadInput, uploadKey } from "../policy";

describe("createUploadInput", () => {
  it("accepts the four studio types up to 15 MB", () => {
    expect(
      createUploadInput.safeParse({ filename: "logo.png", contentType: "image/png", size: 1000 }).success,
    ).toBe(true);
    expect(
      createUploadInput.safeParse({ filename: "a.svg", contentType: "image/svg+xml", size: 15 * 1024 * 1024 })
        .success,
    ).toBe(true);
  });
  it("refuses other types, empty and oversized files", () => {
    expect(
      createUploadInput.safeParse({ filename: "a.gif", contentType: "image/gif", size: 10 }).success,
    ).toBe(false);
    expect(
      createUploadInput.safeParse({ filename: "a.png", contentType: "image/png", size: 0 }).success,
    ).toBe(false);
    expect(
      createUploadInput.safeParse({ filename: "a.png", contentType: "image/png", size: 15 * 1024 * 1024 + 1 })
        .success,
    ).toBe(false);
  });
});

describe("uploadKey / cleanFilename", () => {
  it("builds dated keys with the extension of the type", () => {
    expect(uploadKey("abc123", "image/jpeg", new Date("2026-12-02T10:00:00Z"))).toBe(
      "uploads/2026/12/abc123.jpg",
    );
  });
  it("strips paths and odd characters", () => {
    expect(cleanFilename("../../etc/passwd")).toBe("passwd");
    expect(cleanFilename("C:\\Users\\me\\Logo <final>.png")).toBe("Logo _final_.png");
    expect(cleanFilename("Zürich (1).png")).toBe("Zürich (1).png");
  });
});
