/**
 * Builds small binary glTF (.glb) files for tests: a flat "shirt" with the parts the studio
 * expects (Body, PrintFront, PrintBack), or a broken variant of it.
 */
interface Part {
  name: string;
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

/** A rectangle facing +z (front) or -z (back), centred on (0, cy), at depth z. */
function quad(w: number, h: number, cy: number, z: number, back: boolean, offset = 0) {
  const x = w / 2;
  const y = h / 2;
  const positions = [-x, cy - y, z, x, cy - y, z, x, cy + y, z, -x, cy + y, z];
  const n = back ? -1 : 1;
  const normals = [0, 0, n, 0, 0, n, 0, 0, n, 0, 0, n];
  // Seen from behind, left and right swap: u still runs left to right for the viewer.
  const uvs = back ? [1, 1, 0, 1, 0, 0, 1, 0] : [0, 1, 1, 1, 1, 0, 0, 0];
  const i = back ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  return { positions, normals, uvs, indices: i.map((v) => v + offset) };
}

function merge(name: string, a: Omit<Part, "name">, b: Omit<Part, "name">): Part {
  return {
    name,
    positions: [...a.positions, ...b.positions],
    normals: [...a.normals, ...b.normals],
    uvs: [...a.uvs, ...b.uvs],
    indices: [...a.indices, ...b.indices],
  };
}

export function shirtParts(): Part[] {
  return [
    merge("Body", quad(4, 4.4, 0, 0, false), quad(4, 4.4, 0, -0.2, true, 4)),
    { name: "PrintFront", ...quad(2.4, 3.2, 0.2, 0.01, false) },
    { name: "PrintBack", ...quad(2.4, 3.2, 0.2, -0.21, true) },
  ];
}

const pad4 = (n: number) => (4 - (n % 4)) % 4;

export function buildGlb(parts: Part[], extra: { extensionsRequired?: string[] } = {}): Buffer {
  const chunks: Buffer[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const add = (data: Buffer, target: number) => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target });
    chunks.push(data, Buffer.alloc(pad4(data.length)));
    offset += data.length + pad4(data.length);
    return bufferViews.length - 1;
  };
  const meshes = parts.map((p) => {
    const pos = add(Buffer.from(new Float32Array(p.positions).buffer), 34962);
    const min = [0, 1, 2].map((k) => Math.min(...p.positions.filter((_, i) => i % 3 === k)));
    const max = [0, 1, 2].map((k) => Math.max(...p.positions.filter((_, i) => i % 3 === k)));
    accessors.push({
      bufferView: pos,
      componentType: 5126,
      count: p.positions.length / 3,
      type: "VEC3",
      min,
      max,
    });
    const nor = add(Buffer.from(new Float32Array(p.normals).buffer), 34962);
    accessors.push({ bufferView: nor, componentType: 5126, count: p.normals.length / 3, type: "VEC3" });
    const uv = add(Buffer.from(new Float32Array(p.uvs).buffer), 34962);
    accessors.push({ bufferView: uv, componentType: 5126, count: p.uvs.length / 2, type: "VEC2" });
    const idx = add(Buffer.from(new Uint16Array(p.indices).buffer), 34963);
    accessors.push({ bufferView: idx, componentType: 5123, count: p.indices.length, type: "SCALAR" });
    const a = accessors.length;
    return {
      name: p.name,
      primitives: [{ attributes: { POSITION: a - 4, NORMAL: a - 3, TEXCOORD_0: a - 2 }, indices: a - 1 }],
    };
  });
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: "2.0", generator: "onepac-tests" },
    scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map((p, i) => ({ name: p.name, mesh: i })),
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
    ...extra,
  };
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc(pad4(json.length), 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (type: number, data: Buffer) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([header, chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]);
}
