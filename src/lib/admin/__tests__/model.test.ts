import { describe, expect, it } from "vitest";
import { buildGlb, shirtParts } from "../../../../e2e/fixtures/glb";
import { GLB_HEADER_BYTES, glbJsonEnd, inspectGlb, modelKey, modelComplete } from "../model";

describe("3D model checks", () => {
  it("accepts a .glb with Body, PrintFront and PrintBack", () => {
    const glb = buildGlb(shirtParts());
    const end = glbJsonEnd(glb.subarray(0, GLB_HEADER_BYTES));
    expect(typeof end).toBe("number");
    expect(inspectGlb(glb.subarray(0, end as number))).toEqual({
      ok: true,
      parts: ["Body", "PrintFront", "PrintBack"],
    });
  });

  it("names the missing parts", () => {
    const glb = buildGlb(shirtParts().filter((p) => p.name !== "PrintBack"));
    expect(inspectGlb(glb)).toEqual({ ok: false, error: expect.stringContaining("Missing: PrintBack") });
  });

  it("refuses models that need a decoder from another site", () => {
    const glb = buildGlb(shirtParts(), { extensionsRequired: ["KHR_draco_mesh_compression"] });
    expect(inspectGlb(glb)).toEqual({ ok: false, error: expect.stringContaining("Draco") });
  });

  it("refuses files that aren't glTF 2.0 binaries", () => {
    expect(inspectGlb(new Uint8Array(4))).toMatchObject({ ok: false });
    const png = Buffer.alloc(40);
    png.write("\x89PNG", 0, "latin1");
    expect(inspectGlb(png)).toEqual({ ok: false, error: "That file isn't a .glb 3D model." });
    const v1 = buildGlb(shirtParts());
    v1.writeUInt32LE(1, 4);
    expect(inspectGlb(v1)).toEqual({ ok: false, error: "Only glTF 2.0 models (.glb) are supported." });
    const cut = buildGlb(shirtParts()).subarray(0, 40);
    expect(inspectGlb(cut)).toEqual({ ok: false, error: "That .glb file is damaged." });
  });

  it("only accepts keys for the model folder", () => {
    const key = modelKey("cGarment1", "0123456789abcdef");
    expect(key).toBe("models/cgarment1/0123456789abcdef.glb");
    expect(modelComplete.safeParse({ key }).success).toBe(true);
    expect(modelComplete.safeParse({ key: "models/../x.glb" }).success).toBe(false);
  });
});
