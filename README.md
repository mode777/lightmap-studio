# lightmap-studio

Engine-agnostic unwrapping and lightmap baking for the web, built on
[`xatlas-wasm`](https://github.com/mode777/xatlas-wasm) and
[`lightmapper-wasm`](https://github.com/mode777/lightmapper-wasm).

The studio owns the mesh-to-lightmap path: one shared xatlas atlas, a WebGL2
lightmapper bake, optional environment prefiltering, quality presets and a
plain-data result. It does not bundle three.js and does not export renderer
objects.

## Install

```sh
npm install lightmap-studio
```

`lightmapper-wasm` (minimum `0.2.0`) and `xatlas-wasm` are installed as direct
runtime dependencies. A bundler emits both wasm assets, and the loader resolves
them beside each dependency's published entry. Consumers do not need
Emscripten, CMake or a local `lightmapper-wasm` checkout.

The package is pre-1.0: the `0.x` line may change its API before `1.0`.
Changes follow the project's OpenSpec specifications.

## Quick start

```js
import { createStudio } from "lightmap-studio";

const studio = await createStudio();

// Unwrap only (works without WebGL, including in Node).
const scene = await studio.unwrap(
  [{ name: "floor", positions, normals, indices, albedo: [0.8, 0.8, 0.8] }],
  { texelsPerUnit: 16, padding: 8 }
);

// Unwrap and bake.
const result = await studio.bake({
  meshes: [
    { name: "floor", positions, normals, indices, albedo: [0.8, 0.8, 0.8] }
  ],
  lighting: {
    environment: { data, width, height, intensity: 1 },
    ambient: [0, 0, 0],
    emitters: [
      { name: "ceiling", positions, normals, indices, emissive: [6, 5, 4] }
    ],
    points: [
      { position: [0, 2, 0], color: [1, 0.8, 0.6], power: 40, radius: 0.08 }
    ]
  },
  atlas: { texelsPerUnit: 16, padding: 8 },
  quality: "preview"
});

// result.scene.litObjects[i].uvs / positions / normals / indices / charts / xref
// result.scene.litObjects[i].degenerateTriangleCount  triangles xatlas left uncharted
// result.lightmap       Float32Array, RGBA
// result.scene.atlas    width, height, chartCount, utilization, padding, texelsPerUnit
// result.stats          mean, min, max, nonBlackRatio, litPixels
// result.scene.emissiveObjects  emitters and generated point proxies
studio.dispose();
```

`bake` unwraps raw meshes and bakes them in one call. `unwrap` is the same
atlas step without a WebGL context. Inputs and outputs are typed arrays and
plain values; no three.js type crosses the boundary.

`atlas.padding` (or `unwrap(..., { padding })`) is xatlas chart padding in
texels and defaults to `2`. Raise it when dilation or texture filtering bleeds
between UV islands; the trade-off is lower atlas utilization.

## Atlas sizing

The lightmap is one shared atlas for every lit mesh. Size it by texel density
with `atlas.texelsPerUnit`: xatlas packs the smallest rectangle that holds the
scene at that density, and `result.scene.atlas.width` / `height` are the actual
packed dimensions. They may be rectangular and are not rounded to powers of
two. Density is texels per world unit. `MeshInput` positions are world space,
and glTF defines its linear units as meters, so for glTF scenes the number is
texels per meter.

Density tracks scene scale instead of a fixed pixel budget. A 1 m cube at 16
texels per unit packs to about 68x44; a 10 x 10 x 3 m room at the same density
packs to about 280x276. Small props no longer receive hundreds of texels per
meter while large scenes stay proportional.

`atlas.maxSize` (default `4096`) caps both dimensions. When the requested
density would exceed the cap, the studio deterministically reduces the density
and repacks; `result.scene.atlas.texelsPerUnit` always reports the effective
value. A 4096 atlas costs roughly 512 MiB across the bake's two CPU float
buffers plus 256 MiB for the GPU texture, so raise `maxSize` only when you
accept that cost.

`atlas.size` remains the fixed-size escape hatch. It targets a resolution
instead of a density, and supplying it together with `texelsPerUnit` is a
validation error. `options.atlasSize` and `options.texelsPerUnit` override the
selected preset.

## Lighting model

The lightmapper integrates radiance from the geometry and sky drawn during each
hemisphere pass. The studio input reflects that:

```ts
interface LightingInput {
  environment?: EnvironmentInput; // the only sky source
  ambient?: Vec3;                 // constant term, default black
  emitters?: EmissiveMeshInput[]; // area lights, drawn during the bake
  points?: PointLightInput[];     // expanded to emissive sphere proxies
}
```

There is **no directional-light input**. Sky lighting is supplied as linear
equirectangular data; a procedural sky is simply a generator that produces
that data.

A point light is:

```ts
interface PointLightInput {
  position: Vec3;
  color: Vec3;
  power: number;   // total radiant power in scene units
  radius?: number; // proxy sphere radius, default 0.05
}
```

The proxy sphere uses uniform radiance `power / (4 * pi^2 * radius^2)`. A small
radius gives sharper shadows and more sampling noise; a larger radius gives
softer area-light shadows. The generated proxy is returned in
`result.scene.emissiveObjects` with `source: "point"` so the caller can render
the same bulb.

`EnvironmentInput` is linear RGBA radiance in bottom-up row order: row 0 is the
south pole (`v = 0`), the last row is the north pole (`v = 1`). The studio
prefilters the environment to a 128x64 irradiance copy by default. Pass
`options.environmentPrefilter: false` to draw the full-resolution environment,
or `{ width, height, radius }` to control the copy.

## Occluders

`BakeInput.occluders` adds bake-only geometry that blocks light without
entering the unwrap or atlas. This is the supported way to bake contact
darkening against a ground plane that is not part of the model:

```ts
const result = await studio.bake({
  meshes,
  occluders: [
    { name: "ground", positions, normals, indices }
  ],
  lighting: { environment, ambient: [0, 0, 0] },
  atlas: { texelsPerUnit: 16 }
});
```

An occluder is:

```ts
interface OccluderMeshInput {
  name?: string;
  positions: Float32Array; // world space
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
}
```

Occluders have no UVs or albedo. They are never unwrapped, never receive an
atlas region, and do not affect atlas size, chart count, utilization, padding
or effective texel density. They stay out of `result.scene.litObjects` and
`result.scene.emissiveObjects`, do not contribute to `objectCount` or
`triangleCount`, and are not echoed in a result collection; callers already
own the arrays they supplied.

Each occluder is drawn as opaque black, depth-writing geometry in every
hemisphere pass. It blocks both direct and indirect light but reflects none.
With `bounces > 1` an occluder therefore absorbs light instead of bouncing it;
occluder albedo is out of scope. Face culling is disabled during the bake, so a
single-sided ground plane blocks light regardless of winding. Keep occluders
slightly offset from lit surfaces to avoid z-fighting, and inside the bake's
`zNear`/`zFar` range so rays can reach them.

Use `occluders` instead of the old zero-radiance emitter trick. Emitters with
`emissive: [0, 0, 0]` remain accepted for compatibility, but their depth-writing
behavior is not the documented occlusion mechanism.

## Wasm assets

Both modules load lazily: `createStudio()` fetches nothing, `unwrap()` loads
`xatlas.wasm`, and `bake()` probes WebGL2 and `EXT_color_buffer_float` before
loading `lightmapper.wasm`. A bundler that follows the packages' default
`new URL(...)` resolution emits both `.wasm` files as build assets. Override a
module with `wasm.xatlas` / `wasm.lightmapper` when the application serves the
assets from a custom location.

## Quality presets

| Preset | Density (texels/unit) | Hemisphere | Bounces | Dilation | Smooth passes | Interpolation |
|---|---|---|---|---|---|---|
| `draft` | 8 | 32 | 1 | 4 | 1 | 1 |
| `preview` | 16 | 64 | 2 | 8 | 1 | 2 |
| `final` | 32 | 128 | 3 | 8 | 2 | 2 |

A density of **64 texels per unit** is available as an explicit override for
hero assets (in the showcase, the density selector offers 8, 16, 32 and 64).

Explicit fields in `options` override the preset. Consumers can pass
per-scene values as overrides without changing the preset table.

```ts
studio.bake({
  ...scene,
  quality: "final",
  options: {
    bounces: 4,
    texelsPerUnit: 64,
    hemisphereWeight: "cosine",
    smoothPasses: 2
  }
});
```

`hemisphereWeight` defaults to the library's `uniform`; use `"cosine"` for
physically weighted diffuse sampling. The studio seeds the lightmapper's
rotation jitter before each bake, so repeated bakes of the same scene and
options are reproducible.

## Loader options

```ts
const studio = await createStudio({
  gl, // optional existing context
  canvas, // optional canvas to create the context from
  wasm: {
    lightmapper: { url: "/wasm/lightmapper.wasm" },
    xatlas: { binary: preloadedBytes }
  },
  modules: {
    // Optional: reuse modules you already initialized.
    xatlas: existingXAtlasModule
  }
});
```

Resolution order per module: injected module, then `binary`, then `url`, then
the dependency's own default `new URL(...)` asset. Omit `wasm` to use the
package defaults.

Errors are `StudioError` instances with a `code` of `webgl2`, `float`,
`assets`, `validation`, `atlas`, `aborted`, `disposed`, `busy` or `bake`. The
original error is preserved as `cause`. Injected modules remain caller-owned
and are not disposed by the studio.

## Three-free display recipe

The result is a float RGBA lightmap and plain geometry. Any renderer can use
it. A three.js consumer can create a texture like this without the studio
depending on three:

```js
import * as THREE from "three";

const texture = new THREE.DataTexture(
  result.lightmap,
  result.width,
  result.height,
  THREE.RGBAFormat,
  THREE.FloatType
);
texture.colorSpace = THREE.LinearSRGBColorSpace;
texture.minFilter = texture.magFilter = THREE.LinearFilter;
texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
texture.generateMipmaps = false;
texture.needsUpdate = true;
```

Use `result.scene.litObjects[i].uvs` as the lightmap UV attribute and multiply
the material albedo by the texture. xatlas duplicates vertices at chart seams;
`litObjects[i].xref` maps every output vertex back to its input vertex so you
can carry TEXCOORD_0 and other per-vertex data onto the unwrapped geometry.
Triangles xatlas cannot chart (zero-area or sub-texel input triangles) are
omitted from `indices` and reported via `degenerateTriangleCount`, so one bad
triangle does not abort the bake. Use `result.scene.emissiveObjects` for
emissive geometry and point proxies.

## Showcase

A browser showcase lives in [`apps/showcase`](apps/showcase): import `.glb` /
`.gltf` documents (plus their `.bin` and texture files) with the title-bar
**Import** action or by dropping them onto the page, inspect them in a
viewport, switch between **albedo**, **AO** and **combined** (both by
default), bake **ambient occlusion** into an atlas lightmap, and export the
document back with the title-bar **Export** action and the baked AO embedded
as a standard glTF `occlusionTexture` sampled on `TEXCOORD_1`. A **Lightmap
Atlas** tab shows the baked atlas with the unwrapped chart outlines and atlas
statistics, so UV or seam problems are visible directly. The published
instance is served at `https://mode777.github.io/lightmap-studio/` via GitHub
Actions. Bake options live in a right-hand panel, while the Bake AO action and
the display-mode switch sit in the 3D viewport.

Scope notes: the showcase bakes AO only (a uniform white sky with a single
bounce), so the export is readable by any glTF 2.0 viewer. Full-radiance
lightmaps have no ratified glTF destination and are not exported. DRACO,
KTX2 and meshopt compressed documents are rejected.

To run it locally (the app consumes this repository's built `dist/`, so build
the library first):

```sh
npm ci && npm run build                 # repository root
cd apps/showcase
npm install                             # also copies codicons into public/
npm run dev                             # http://localhost:5173/lightmap-studio/
```

The application has its own checks:

```sh
npm run typecheck
npm test                                # pure-helper unit tests (node --test)
CHROME_SHELL_PATH=... npm run test:smoke  # headless bake + export gate
```

The smoke gate generates a sample document at runtime, bakes and exports it
in headless Chrome with SwiftShader WebGL, and asserts the exported GLB
carries `occlusionTexture` on a second texture-coordinate set with the base
color texture preserved. CI deploys to Pages only after the library gates and
this smoke pass.

## Build and test

```sh
npm ci
npm run build
npm run typecheck
npm test                               # unit, unwrap, loader and import boundary
npm run test:consumer                  # pack → scratch Vite app → headless load
npm run test:pack                      # published tarball layout
CHROME_SHELL_PATH=... npm run test:headless
```

`test:consumer` installs the packed tarball, builds an application that
imports `lightmap-studio`, asserts that both wasm assets are emitted and
unwraps in headless Chrome. The headless suite covers the bake result,
point-light falloff, occluder behavior, deterministic repeat bakes, abort,
busy rejection, float preflight and disposal. CI runs the same gates on Node 24
with pinned `chrome-headless-shell` 131 and ANGLE SwiftShader.

## Releases

A `v<version>` tag runs the release workflow. The tag must equal the
`package.json` version; the workflow runs the build, unit, packed-consumer,
tarball and headless gates before publishing with provenance. If npm trusted
publishing is unavailable, configure an `NPM_TOKEN` repository secret; the
workflow then uses the token with the same gates.

## License

Unlicense. See [LICENSE](./LICENSE).
