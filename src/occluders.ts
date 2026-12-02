import type { BakeOccluderObject } from "./bake/types.js";
import { StudioError } from "./errors.js";
import type { OccluderMeshInput } from "./types.js";

/** Validate occluder geometry and convert its indices for the bake harness. */
export function normalizeOccluders(
  occluders: OccluderMeshInput[] | undefined
): BakeOccluderObject[] {
  if (!occluders) return [];

  const normalized: BakeOccluderObject[] = [];
  for (let index = 0; index < occluders.length; index += 1) {
    const mesh = occluders[index];
    const name = mesh.name || `occluder ${index + 1}`;
    if (!mesh.positions || mesh.positions.length === 0 || mesh.positions.length % 3 !== 0) {
      throw new StudioError(`${name}: positions must be a non-empty xyz array`, "validation");
    }
    if (!mesh.normals || mesh.normals.length !== mesh.positions.length) {
      throw new StudioError(`${name}: normals must match positions`, "validation");
    }
    if (!mesh.indices || mesh.indices.length === 0 || mesh.indices.length % 3 !== 0) {
      throw new StudioError(`${name}: indices must be a non-empty triangle list`, "validation");
    }

    const vertexCount = mesh.positions.length / 3;
    for (let i = 0; i < mesh.indices.length; i += 1) {
      const vertex = mesh.indices[i];
      if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
        throw new StudioError(`${name}: index ${vertex} is out of range`, "validation");
      }
    }
    assertFinite(mesh.positions, `${name} positions`);
    assertFinite(mesh.normals, `${name} normals`);

    normalized.push({
      kind: "occluder",
      name,
      positions: mesh.positions,
      normals: mesh.normals,
      indices: new Uint32Array(mesh.indices)
    });
  }
  return normalized;
}

function assertFinite(values: Float32Array, label: string): void {
  for (let i = 0; i < values.length; i += 1) {
    if (!Number.isFinite(values[i])) {
      throw new StudioError(`${label}: non-finite value at index ${i}`, "validation");
    }
  }
}
