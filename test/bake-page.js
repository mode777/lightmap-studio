import { createStudio } from "/dist/index.js";

function quad({ y = 0, size = 4, facing = 1, offset = 0, emissive = null, name = "quad" }) {
  const half = size / 2;
  return {
    name,
    positions: new Float32Array([
      -half + offset, y, -half,
      half + offset, y, -half,
      half + offset, y, half,
      -half + offset, y, half
    ]),
    normals: new Float32Array([
      0, facing, 0,
      0, facing, 0,
      0, facing, 0,
      0, facing, 0
    ]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    ...(emissive ? { emissive } : { albedo: [0.8, 0.8, 0.8] })
  };
}

/** A vertical quad standing on the XZ plane, used as the lit surface for AO. */
function wall({ width = 4, height = 2, z = 0, facing = 1, name = "wall" } = {}) {
  const half = width / 2;
  return {
    name,
    positions: new Float32Array([
      -half, 0, z,
      half, 0, z,
      half, height, z,
      -half, height, z
    ]),
    normals: new Float32Array([
      0, 0, facing,
      0, 0, facing,
      0, 0, facing,
      0, 0, facing
    ]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    albedo: [0.8, 0.8, 0.8]
  };
}

/** Strip the lit-only fields from a quad so it is a pure occluder input. */
function occluderQuad(options) {
  const mesh = quad(options);
  return {
    name: mesh.name,
    positions: mesh.positions,
    normals: mesh.normals,
    indices: mesh.indices
  };
}

/** A white-sky AO scene with a vertical lit wall and optional ground occluder. */
function aoScene({ bounces = 1, occluders } = {}) {
  return {
    meshes: [wall()],
    lighting: {
      ambient: [0, 0, 0],
      environment: {
        width: 1,
        height: 1,
        data: new Float32Array([1, 1, 1, 1]),
        intensity: 1
      }
    },
    ...(occluders ? { occluders } : {}),
    atlas: { size: 64, padding: 8 },
    quality: "draft",
    options: {
      hemisphereSize: 16,
      bounces,
      dilationPasses: 1,
      environmentPrefilter: false
    }
  };
}

/** Append a zero-area triangle (duplicate position) to exercise the xatlas fallback. */
function addDegenerateTriangle(mesh) {
  const positions = new Float32Array(mesh.positions.length + 3);
  positions.set(mesh.positions);
  positions.set(mesh.positions.subarray(3, 6), mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length + 3);
  normals.set(mesh.normals);
  normals.set(mesh.normals.subarray(3, 6), mesh.normals.length);
  const indices = new Uint32Array(mesh.indices.length + 3);
  indices.set(mesh.indices);
  indices.set([0, 1, 4], mesh.indices.length);
  return { ...mesh, positions, normals, indices };
}

function scene(extraLighting = {}) {
  return {
    meshes: [addDegenerateTriangle(quad({ y: 0, size: 4, facing: 1, name: "floor" }))],
    lighting: {
      ambient: [0.02, 0.02, 0.02],
      emitters: [quad({ y: 2, size: 1.5, facing: -1, offset: 0.6, emissive: [8, 6, 4], name: "ceiling" })],
      ...extraLighting
    },
    atlas: { size: 64, padding: 8 },
    quality: "draft",
    options: { hemisphereSize: 16, bounces: 1, dilationPasses: 1, environmentPrefilter: false }
  };
}

const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail: String(detail) });
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function finite(values) {
  for (const value of values) if (!Number.isFinite(value)) return false;
  return true;
}
function sameNumbers(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}
function sameAtlas(a, b) {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.chartCount === b.chartCount &&
    a.utilization === b.utilization &&
    a.padding === b.padding &&
    a.texelsPerUnit === b.texelsPerUnit
  );
}
function sameLitObjects(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.name !== right.name ||
      left.triangleCount !== right.triangleCount ||
      left.degenerateTriangleCount !== right.degenerateTriangleCount ||
      left.chartCount !== right.chartCount ||
      !sameNumbers(left.albedo, right.albedo) ||
      !sameNumbers(left.positions, right.positions) ||
      !sameNumbers(left.normals, right.normals) ||
      !sameNumbers(left.uvs, right.uvs) ||
      !sameNumbers(left.indices, right.indices) ||
      !sameNumbers(left.charts, right.charts) ||
      !sameNumbers(left.xref, right.xref)
    ) {
      return false;
    }
  }
  return true;
}
function isPowerOfTwo(value) {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

async function main() {
  const studio = await createStudio();
  try {
    const result = await studio.bake(scene());
    check("bake returns one mesh per lit input", result.scene.litObjects.length === 1);
    check(
      "uncharted degenerate triangles are dropped",
      result.scene.litObjects[0].degenerateTriangleCount === 1,
      result.scene.litObjects[0].degenerateTriangleCount
    );
    check(
      "only charted triangles remain",
      result.scene.litObjects[0].triangleCount === 2,
      result.scene.litObjects[0].triangleCount
    );
    check("bake returns the RGBA lightmap", result.lightmap.length === result.width * result.height * 4);
    check("lightmap values are finite", finite(result.lightmap));
    check("atlas padding is reported", result.scene.atlas.padding === 8, result.scene.atlas.padding);
    check("emissive ceiling lights the floor", result.stats.max > 0.01, result.stats.max);
    check("point proxies are absent when no point lights are supplied", result.scene.emissiveObjects.length === 1);

    const near = await studio.bake(
      scene({
        ambient: [0, 0, 0],
        emitters: [],
        points: [{ position: [0, 1, 0], color: [1, 1, 1], power: 8, radius: 0.1 }]
      })
    );
    const far = await studio.bake(
      scene({
        ambient: [0, 0, 0],
        emitters: [],
        points: [{ position: [0, 2, 0], color: [1, 1, 1], power: 8, radius: 0.1 }]
      })
    );
    const ratio = far.stats.mean / near.stats.mean;
    check("point light falls off between one and two units", ratio > 0.1 && ratio < 0.5, ratio);
    check("point light proxy is returned", far.scene.emissiveObjects.some((object) => object.source === "point"));

    const aoBaseline = await studio.bake(aoScene());
    const ground = occluderQuad({ y: 0, size: 8, facing: -1, name: "ground" });
    const aoOccluded = await studio.bake(aoScene({ occluders: [ground] }));
    check(
      "occluders darken AO",
      aoOccluded.stats.mean < aoBaseline.stats.mean * 0.9,
      `${aoBaseline.stats.mean} -> ${aoOccluded.stats.mean}`
    );
    check(
      "occluders leave the atlas unchanged",
      sameAtlas(aoBaseline.scene.atlas, aoOccluded.scene.atlas) &&
        aoBaseline.width === aoOccluded.width &&
        aoBaseline.height === aoOccluded.height,
      `${aoBaseline.width}x${aoBaseline.height} vs ${aoOccluded.width}x${aoOccluded.height}`
    );
    check(
      "occluders leave lit objects unchanged",
      sameLitObjects(aoBaseline.scene.litObjects, aoOccluded.scene.litObjects)
    );
    check(
      "occluders leave emissive objects unchanged",
      aoBaseline.scene.emissiveObjects.length === aoOccluded.scene.emissiveObjects.length
    );
    check(
      "occluders do not change object or triangle counts",
      aoBaseline.objectCount === aoOccluded.objectCount &&
        aoBaseline.triangleCount === aoOccluded.triangleCount,
      `${aoOccluded.objectCount}/${aoOccluded.triangleCount}`
    );
    const resultNames = [
      ...aoOccluded.scene.litObjects,
      ...aoOccluded.scene.emissiveObjects
    ].map((object) => object.name);
    check("occluders are absent from the result scene", !resultNames.includes("ground"), resultNames.join(","));

    const bounceBaseline = await studio.bake(aoScene({ bounces: 2 }));
    const bounceOccluded = await studio.bake(aoScene({ bounces: 2, occluders: [ground] }));
    check(
      "multi-bounce occluders only remove light",
      bounceOccluded.stats.mean < bounceBaseline.stats.mean,
      `${bounceBaseline.stats.mean} -> ${bounceOccluded.stats.mean}`
    );

    const density = await studio.bake({
      ...scene(),
      atlas: { texelsPerUnit: 16, padding: 8 }
    });
    check(
      "density-driven bake reports the effective density",
      Math.abs(density.scene.atlas.texelsPerUnit - 16) < 0.01,
      density.scene.atlas.texelsPerUnit
    );
    check(
      "density-driven bake sizes the atlas from the scene",
      density.width < 512 && density.height < 512,
      `${density.width}x${density.height}`
    );

    const capped = await studio.bake({
      ...scene(),
      atlas: { texelsPerUnit: 512, maxSize: 128, padding: 8 }
    });
    check(
      "maxSize caps density-derived atlases",
      capped.width <= 128 && capped.height <= 128,
      `${capped.width}x${capped.height}`
    );
    check(
      "capped atlas reports a reduced effective density",
      capped.scene.atlas.texelsPerUnit > 0 && capped.scene.atlas.texelsPerUnit < 512,
      capped.scene.atlas.texelsPerUnit
    );
    const first = await studio.bake(scene());
    const second = await studio.bake(scene());
    check(
      "packed atlas uses tight non-power-of-two bounds",
      !isPowerOfTwo(first.scene.atlas.width) || !isPowerOfTwo(first.scene.atlas.height),
      `${first.scene.atlas.width}x${first.scene.atlas.height}`
    );
    check(
      "atlas metadata is deterministic",
      first.scene.atlas.width === second.scene.atlas.width &&
        first.scene.atlas.height === second.scene.atlas.height &&
        first.scene.atlas.chartCount === second.scene.atlas.chartCount,
      `${first.scene.atlas.width}x${first.scene.atlas.height}/${first.scene.atlas.chartCount} vs ${second.scene.atlas.width}x${second.scene.atlas.height}/${second.scene.atlas.chartCount}`
    );
    let maxUvDelta = 0;
    if (first.scene.litObjects.length === second.scene.litObjects.length) {
      for (let objectIndex = 0; objectIndex < first.scene.litObjects.length; objectIndex += 1) {
        const a = first.scene.litObjects[objectIndex];
        const b = second.scene.litObjects[objectIndex];
        if (a.uvs.length !== b.uvs.length) {
          maxUvDelta = Infinity;
          break;
        }
        for (let i = 0; i < a.uvs.length; i += 1) {
          maxUvDelta = Math.max(maxUvDelta, Math.abs(a.uvs[i] - b.uvs[i]));
        }
      }
    } else {
      maxUvDelta = Infinity;
    }
    check("atlas UVs are deterministic", maxUvDelta < 1e-9, maxUvDelta);
    let maxDelta = 0;
    if (first.lightmap.length === second.lightmap.length) {
      for (let i = 0; i < first.lightmap.length; i += 1) {
        maxDelta = Math.max(maxDelta, Math.abs(first.lightmap[i] - second.lightmap[i]));
      }
    } else {
      maxDelta = Infinity;
    }
    check("repeated bakes are deterministic", maxDelta < 1e-6, maxDelta);

    const controller = new AbortController();
    let aborted = null;
    try {
      await studio.bake({
        ...scene(),
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.stage === "bounce" && !controller.signal.aborted) controller.abort();
        }
      });
    } catch (error) {
      aborted = error;
    }
    check("abort rejects with the aborted code", aborted?.code === "aborted", aborted?.code);

    let busy = null;
    const running = studio.bake(scene());
    try {
      await studio.bake(scene());
    } catch (error) {
      busy = error;
    }
    await running;
    check("concurrent bakes are rejected", busy?.code === "busy", busy?.code);

    const floatStudio = await createStudio({
      testHooks: { failFloat: true },
      wasm: { lightmapper: { url: "/missing-lightmapper.wasm" } }
    });
    let floatError = null;
    try {
      await floatStudio.bake(scene());
    } catch (error) {
      floatError = error;
    } finally {
      floatStudio.dispose();
    }
    check("float failure rejects before the lightmapper fetch", floatError?.code === "float", floatError?.code);

    studio.dispose();
    let disposed = null;
    try {
      await studio.bake(scene());
    } catch (error) {
      disposed = error;
    }
    check("disposed studios reject bakes", disposed?.code === "disposed", disposed?.code);
  } catch (error) {
    checks.push({ name: "fatal", ok: false, detail: error?.stack ?? String(error) });
  }

  return {
    ok: checks.every((entry) => entry.ok),
    checks
  };
}

window.__studioTestResult = main();
