import { z } from "zod";

/**
 * The garment's 3D model for the studio preview (CLAUDE.md section 6). A binary glTF
 * (.glb) with three named parts: `Body` takes the garment colour, `PrintFront` and
 * `PrintBack` show the editor canvases (UV-mapped 0–1 over the 30 × 40 cm print area).
 */
export const MODEL_CONTENT_TYPE = "model/gltf-binary";
export const MAX_MODEL_BYTES = 30 * 1024 * 1024;
/** The JSON part of a GLB comes first; models with more than this much JSON are refused. */
export const MAX_MODEL_JSON_BYTES = 4 * 1024 * 1024;
export const GLB_HEADER_BYTES = 20;
export const REQUIRED_PARTS = ["Body", "PrintFront", "PrintBack"] as const;

/**
 * Extensions the browser would need an extra decoder for, loaded from another site.
 * The shop loads nothing from third parties, so these are refused with a hint instead.
 */
const NEEDS_DECODER: Record<string, string> = {
  KHR_draco_mesh_compression: "Draco compression",
  KHR_texture_basisu: "KTX2/Basis textures",
};

export const modelStart = z.object({
  size: z.number().int().min(1).max(MAX_MODEL_BYTES, "3D models can be at most 30 MB."),
});
export const modelComplete = z.object({
  key: z.string().regex(/^models\/[a-z0-9]+\/[0-9a-f]{16}\.glb$/),
});

export function modelKey(garmentId: string, random: string): string {
  return `models/${garmentId.toLowerCase()}/${random}.glb`;
}

/** From the first 20 bytes: how many bytes hold the header plus the JSON part, or an error. */
export function glbJsonEnd(head: Uint8Array): number | { error: string } {
  if (head.length < GLB_HEADER_BYTES) return { error: "That file is too small to be a 3D model." };
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (v.getUint32(0, true) !== 0x46546c67) return { error: "That file isn't a .glb 3D model." };
  if (v.getUint32(4, true) !== 2) return { error: "Only glTF 2.0 models (.glb) are supported." };
  if (v.getUint32(16, true) !== 0x4e4f534a) return { error: "That .glb file is damaged." };
  const jsonLength = v.getUint32(12, true);
  if (jsonLength > MAX_MODEL_JSON_BYTES) return { error: "That model's scene description is too large." };
  return GLB_HEADER_BYTES + jsonLength;
}

export type ModelCheck = { ok: true; parts: string[] } | { ok: false; error: string };

/** Checks a GLB's header and JSON part (the bytes up to `glbJsonEnd`) against the contract. */
export function inspectGlb(bytes: Uint8Array): ModelCheck {
  const end = glbJsonEnd(bytes);
  if (typeof end !== "number") return { ok: false, error: end.error };
  if (bytes.length < end) return { ok: false, error: "That .glb file is damaged." };
  let gltf: {
    nodes?: { name?: string; mesh?: number }[];
    meshes?: { name?: string }[];
    extensionsRequired?: string[];
  };
  try {
    gltf = JSON.parse(
      new TextDecoder().decode(bytes.subarray(GLB_HEADER_BYTES, end)).replace(/[\s\0]+$/, ""),
    );
  } catch {
    return { ok: false, error: "That .glb file is damaged." };
  }
  const decoders = (gltf.extensionsRequired ?? []).filter((e) => e in NEEDS_DECODER);
  if (decoders.length) {
    return {
      ok: false,
      error: `Please export the model without ${decoders.map((e) => NEEDS_DECODER[e]).join(" or ")}.`,
    };
  }
  // three.js names each mesh object after its node (or the mesh, if the node has no name).
  const parts = (gltf.nodes ?? [])
    .filter((n) => n.mesh !== undefined)
    .map((n) => n.name || gltf.meshes?.[n.mesh!]?.name || "")
    .filter(Boolean);
  const missing = REQUIRED_PARTS.filter((p) => !parts.includes(p));
  if (missing.length) {
    return {
      ok: false,
      error: `The model needs parts named ${REQUIRED_PARTS.join(", ")}. Missing: ${missing.join(", ")}.`,
    };
  }
  return { ok: true, parts };
}
