import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readImageInfo, sniffType, svgIsSafe } from "../image-info";

const base = () => sharp({ create: { width: 640, height: 480, channels: 4, background: "#d06a34" } });

describe("readImageInfo", () => {
  it("reads PNG", async () => {
    expect(readImageInfo(await base().png().toBuffer())).toEqual({
      type: "image/png",
      width: 640,
      height: 480,
    });
  });

  it("reads JPEG, including EXIF rotation from phone photos", async () => {
    expect(readImageInfo(await base().jpeg().toBuffer())).toEqual({
      type: "image/jpeg",
      width: 640,
      height: 480,
    });
    const rotated = await base().jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(readImageInfo(rotated)).toEqual({ type: "image/jpeg", width: 480, height: 640 });
    const progressive = await base().jpeg({ progressive: true }).toBuffer();
    expect(readImageInfo(progressive)?.width).toBe(640);
  });

  it("reads lossy, lossless and extended WEBP", async () => {
    const opaque = sharp({ create: { width: 641, height: 479, channels: 3, background: "#fff" } });
    expect(readImageInfo(await opaque.clone().webp().toBuffer())).toMatchObject({ width: 641, height: 479 });
    expect(readImageInfo(await opaque.clone().webp({ lossless: true }).toBuffer())).toMatchObject({
      width: 641,
      height: 479,
    });
    expect(readImageInfo(await base().webp().toBuffer())).toEqual({
      type: "image/webp",
      width: 640,
      height: 480,
    });
  });

  it("reads SVG size from width/height or the viewBox", () => {
    const svg = (attrs: string) =>
      new TextEncoder().encode(
        `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" ${attrs}></svg>`,
      );
    expect(readImageInfo(svg('width="300" height="200"'))).toEqual({
      type: "image/svg+xml",
      width: 300,
      height: 200,
    });
    expect(readImageInfo(svg('viewBox="0 0 1200 800"'))).toEqual({
      type: "image/svg+xml",
      width: 1200,
      height: 800,
    });
    expect(readImageInfo(svg('width="100%"'))).toEqual({ type: "image/svg+xml", width: null, height: null });
  });

  it("rejects anything else, including renamed files", () => {
    expect(readImageInfo(new TextEncoder().encode("GIF89a……"))).toBeNull();
    expect(sniffType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(readImageInfo(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});

describe("svgIsSafe", () => {
  it.each([
    "<svg><script>alert(1)</script></svg>",
    '<svg onload="alert(1)"></svg>',
    '<svg><image href="https://evil.example/x.png"/></svg>',
    '<svg><a href="javascript:alert(1)"/></svg>',
    "<svg><foreignObject><div/></foreignObject></svg>",
    '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg/>',
  ])("refuses %s", (svg) => {
    expect(svgIsSafe(svg)).toBe(false);
  });
  it("accepts plain artwork, including embedded images", () => {
    expect(
      svgIsSafe(
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/><image href="data:image/png;base64,AAAA"/></svg>',
      ),
    ).toBe(true);
  });
});
