import type { Mesh, PackOptions, XAtlas, XAtlasModule } from "xatlas-wasm";
import { AddMeshError } from "xatlas-wasm";

import {
  DEFAULT_UNWRAP_TEXELS_PER_UNIT,
  resolveAtlasSizing,
  type ResolvedAtlasSizing
} from "../atlas.js";
import type {
  AtlasMetadata,
  MeshInput,
  UnwrappedObject,
  UnwrappedScene,
  Vec3
} from "../types.js";

export const UV_MAX = 1 - 1e-6;
const UV_AREA_EPSILON = 1e-14;
/** `Uint32Array` encoding of xatlas's `chartIndex === -1` (not in any chart). */
const UNCHARTED = 0xffffffff;
const MAX_PACK_ATTEMPTS = 4;
/** Absorb non-linear packing when the cap forces a density reduction. */
const CAP_MARGIN = 0.98;

/**
 * Normalize an xatlas texel coordinate. The lightmapper's positive-mod maps
 * exactly 1.0 to 0.0, so the atlas edge is clamped to `UV_MAX`; coordinates
 * outside the atlas are invalid and rejected.
 */
export function normalizeAtlasUv(texel: number, size: number): number {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`atlas UV: invalid atlas size ${size}`);
  }
  if (!Number.isFinite(texel)) {
    throw new Error(`atlas UV: non-finite texel coordinate ${texel}`);
  }
  if (texel < 0 || texel > size) {
    throw new Error(`atlas UV: texel ${texel} is outside the atlas range [0, ${size}]`);
  }
  return Math.min(Math.max(texel / size, 0), UV_MAX);
}

export interface UnwrapMeshesOptions {
  module: XAtlasModule;
  /** Fixed atlas target; mutually exclusive with `texelsPerUnit`. */
  size?: number;
  /** Texels per world unit; defaults to the preview density (16). */
  texelsPerUnit?: number;
  /** Hard cap for both atlas dimensions; defaults to 4096. */
  maxSize?: number;
  /** Chart padding in texels; defaults to 2. */
  padding?: number;
  label?: string;
}

/** Unwrap lit meshes into one shared atlas. Emissive meshes are not handled. */
export function unwrapMeshes(
  meshes: MeshInput[],
  options: UnwrapMeshesOptions
): UnwrappedScene {
  const label = options.label ?? "scene";
  if (meshes.length === 0) throw new Error(`${label}: no lit meshes to unwrap`);
  const sizing = resolveAtlasSizing(
    {
      size: options.size,
      texelsPerUnit: options.texelsPerUnit,
      maxSize: options.maxSize
    },
    DEFAULT_UNWRAP_TEXELS_PER_UNIT
  );
  const padding = options.padding ?? 2;
  if (!Number.isInteger(padding) || padding < 0 || padding > 64) {
    throw new Error(`${label}: atlas padding ${padding} must be an integer in [0, 64]`);
  }

  const atlas = options.module.createAtlas();
  try {
    for (const mesh of meshes) {
      validateLitInput(label, mesh);
      const error = atlas.addMesh({
        positions: mesh.positions,
        normals: mesh.normals,
        indices: mesh.indices,
        meshCountHint: meshes.length
      });
      if (error !== AddMeshError.Success) {
        throw new Error(
          `${label}/${mesh.name ?? "mesh"}: xatlas addMesh failed: ${options.module.addMeshErrorString(error)}`
        );
      }
    }

    packAtlas(atlas, sizing, padding, label);

    if (atlas.meshCount !== meshes.length) {
      throw new Error(
        `${label}: xatlas produced ${atlas.meshCount} meshes for ${meshes.length} inputs`
      );
    }
    if (atlas.atlasCount !== 1) {
      throw new Error(`${label}: xatlas produced ${atlas.atlasCount} atlases; one is required`);
    }
    if (atlas.width <= 0 || atlas.height <= 0) {
      throw new Error(`${label}: xatlas produced an empty atlas`);
    }

    const litObjects = meshes.map((mesh, index) =>
      unwrapObject(label, mesh, atlas.getMesh(index), atlas.width, atlas.height)
    );

    const metadata: AtlasMetadata = {
      width: atlas.width,
      height: atlas.height,
      chartCount: atlas.chartCount,
      utilization: atlas.getUtilization(0),
      padding,
      texelsPerUnit: atlas.texelsPerUnit
    };

    return { litObjects, emissiveObjects: [], atlas: metadata };
  } finally {
    atlas.destroy();
  }
}

/**
 * Pack one atlas in the requested sizing mode, reducing the target if the
 * packed bounds exceed `maxSize`. The retry keeps capped bakes deterministic:
 * the size sequence depends only on the input, never on wall-clock state.
 */
function packAtlas(
  atlas: XAtlas,
  sizing: ResolvedAtlasSizing,
  padding: number,
  label: string
): void {
  const densityMode = sizing.size === null;
  let target = sizing.size ?? sizing.texelsPerUnit ?? 1;

  for (let attempt = 0; attempt < MAX_PACK_ATTEMPTS; attempt += 1) {
    const packOptions: PackOptions = {
      padding,
      bilinear: true,
      blockAlign: true,
      ...(densityMode
        ? { resolution: 0, texelsPerUnit: target }
        : { resolution: Math.max(1, Math.round(target)) })
    };
    atlas.generate({ maxIterations: 1 }, packOptions);

    const largest = Math.max(atlas.width, atlas.height);
    if (largest <= sizing.maxSize) return;

    const scaled = target * (sizing.maxSize / largest) * CAP_MARGIN;
    const next = densityMode ? scaled : Math.max(1, Math.floor(scaled));
    if (!(next < target)) break;
    target = next;
  }

  const width = atlas.width;
  const height = atlas.height;
  if (Math.max(width, height) > sizing.maxSize) {
    throw new Error(
      `${label}: atlas ${width}x${height} exceeds maxSize ${sizing.maxSize}`
    );
  }
}

function validateLitInput(label: string, mesh: MeshInput): void {
  const name = mesh.name || "mesh";
  if (!mesh.normals) throw new Error(`${label}/${name}: lit mesh needs normals for xatlas`);
  if (mesh.positions.length === 0 || mesh.indices.length === 0) {
    throw new Error(`${label}/${name}: lit mesh has empty geometry`);
  }
  if (mesh.positions.length % 3 !== 0) {
    throw new Error(`${label}/${name}: positions must be an xyz array`);
  }
  if (mesh.normals.length !== mesh.positions.length) {
    throw new Error(`${label}/${name}: normals must match positions`);
  }
  if (mesh.indices.length % 3 !== 0) {
    throw new Error(`${label}/${name}: indices must be a triangle list`);
  }
  const vertexCount = mesh.positions.length / 3;
  for (let i = 0; i < mesh.indices.length; i += 1) {
    if (mesh.indices[i] >= vertexCount) {
      throw new Error(`${label}/${name}: index ${mesh.indices[i]} is out of range`);
    }
  }
  assertFinite(mesh.positions, `${label}/${name} positions`);
  assertFinite(mesh.normals, `${label}/${name} normals`);
  if (mesh.albedo !== undefined) {
    if (!Array.isArray(mesh.albedo) || mesh.albedo.length !== 3 || mesh.albedo.some((v) => !Number.isFinite(v))) {
      throw new Error(`${label}/${name}: albedo must be three finite values`);
    }
  }
}

function unwrapObject(
  sceneId: string,
  input: MeshInput,
  output: Mesh,
  width: number,
  height: number
): UnwrappedObject {
  const name = input.name || "mesh";
  const label = `${sceneId}/${name}`;
  if (output.indexCount === 0) throw new Error(`${label}: xatlas output has no indices`);
  if (output.indices.length % 3 !== 0) throw new Error(`${label}: xatlas output is not triangles`);

  const inputNormals = input.normals;
  if (!inputNormals) throw new Error(`${label}: missing input normals`);

  const positions = new Float32Array(output.vertexCount * 3);
  const normals = new Float32Array(output.vertexCount * 3);
  const uvs = new Float32Array(output.vertexCount * 2);
  const charts = new Uint32Array(output.vertexCount);
  const xrefs = new Uint32Array(output.vertexCount);
  const inputVertexCount = input.positions.length / 3;

  for (let i = 0; i < output.vertexCount; i += 1) {
    const vertex = output.vertices[i];
    const xref = vertex.xref;
    if (!Number.isInteger(xref) || xref < 0 || xref >= inputVertexCount) {
      throw new Error(`${label}: xatlas xref ${xref} at vertex ${i} is out of range`);
    }
    positions[i * 3] = input.positions[xref * 3];
    positions[i * 3 + 1] = input.positions[xref * 3 + 1];
    positions[i * 3 + 2] = input.positions[xref * 3 + 2];
    normals[i * 3] = inputNormals[xref * 3];
    normals[i * 3 + 1] = inputNormals[xref * 3 + 1];
    normals[i * 3 + 2] = inputNormals[xref * 3 + 2];
    uvs[i * 2] = normalizeAtlasUv(vertex.uv[0], width);
    uvs[i * 2 + 1] = normalizeAtlasUv(vertex.uv[1], height);
    charts[i] = vertex.chartIndex >= 0 ? vertex.chartIndex : UNCHARTED;
    xrefs[i] = xref;
  }

  assertFinite(positions, `${label} positions`);
  assertFinite(normals, `${label} normals`);
  assertFinite(uvs, `${label} uvs`);
  const filtered = filterUvTriangles(label, uvs, charts, output.indices);

  const albedo: Vec3 = input.albedo ?? [0.8, 0.8, 0.8];

  return {
    name,
    positions,
    normals,
    uvs,
    indices: filtered.indices,
    charts,
    xref: xrefs,
    albedo,
    triangleCount: filtered.indices.length / 3,
    degenerateTriangleCount: filtered.degenerateTriangleCount,
    chartCount: output.chartCount
  };
}

/**
 * Drop triangles xatlas could not chart. It returns them with
 * `chartIndex === -1` and UVs at (0,0), usually because the source triangle is
 * zero-area or too small to pack. The lightmapper explicitly skips zero-area
 * UV triangles, so keeping them would only produce a bogus atlas sample. Valid
 * charted triangles still have their UV range and area validated.
 */
function filterUvTriangles(
  label: string,
  uvs: Float32Array,
  charts: Uint32Array,
  source: Uint32Array
): { indices: Uint32Array; degenerateTriangleCount: number } {
  const vertexCount = uvs.length / 2;
  const indices = new Uint32Array(source.length);
  let write = 0;
  let degenerateTriangleCount = 0;

  for (let i = 0; i < source.length; i += 3) {
    const a = source[i]!;
    const b = source[i + 1]!;
    const c = source[i + 2]!;
    if (a >= vertexCount || b >= vertexCount || c >= vertexCount) {
      throw new Error(`${label}: xatlas index out of range at triangle ${i / 3}`);
    }
    if (charts[a] === UNCHARTED || charts[b] === UNCHARTED || charts[c] === UNCHARTED) {
      degenerateTriangleCount += 1;
      continue;
    }

    const ua = uvs[a * 2]!;
    const va = uvs[a * 2 + 1]!;
    const ub = uvs[b * 2]!;
    const vb = uvs[b * 2 + 1]!;
    const uc = uvs[c * 2]!;
    const vc = uvs[c * 2 + 1]!;
    if (
      ua < 0 || ua >= 1 || va < 0 || va >= 1 ||
      ub < 0 || ub >= 1 || vb < 0 || vb >= 1 ||
      uc < 0 || uc >= 1 || vc < 0 || vc >= 1
    ) {
      throw new Error(`${label}: UV outside [0, 1) at triangle ${i / 3}`);
    }
    const area = Math.abs((ub - ua) * (vc - va) - (uc - ua) * (vb - va)) * 0.5;
    if (!(area > UV_AREA_EPSILON)) {
      // Defensive: a charted triangle should not collapse, but never hand the
      // lightmapper a zero-area triangle.
      degenerateTriangleCount += 1;
      continue;
    }

    indices[write] = a;
    indices[write + 1] = b;
    indices[write + 2] = c;
    write += 3;
  }

  if (write === 0) {
    throw new Error(
      `${label}: xatlas left all ${source.length / 3} triangles uncharted; nothing to bake`
    );
  }
  return { indices: indices.slice(0, write), degenerateTriangleCount };
}

function assertFinite(values: Float32Array, label: string): void {
  for (let i = 0; i < values.length; i += 1) {
    if (!Number.isFinite(values[i])) {
      throw new Error(`${label}: non-finite value at index ${i}: ${values[i]}`);
    }
  }
}
