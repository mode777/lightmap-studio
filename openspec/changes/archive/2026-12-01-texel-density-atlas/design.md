# Design

## Context

See `proposal.md` for motivation. Current behavior relevant to this design:

- `unwrapMeshes` calls `atlas.generate(chartOptions, { resolution: size, ... })`.
  xatlas treats `resolution` as a target: it estimates a density, packs, and
  reports the tight packed bounds, which may be rectangular and may exceed the
  requested number on one axis (a 1 m cube at `size: 1024` becomes 760 x 1140).
- `lightmapper-wasm` accepts arbitrary `width`/`height`; the bake harness
  allocates two RGBA32F float buffers (32 bytes per texel total) plus one
  RGBA32F GPU texture (16 bytes per texel).
- `xatlas-wasm` 0.2.0 already exposes `PackOptions.texelsPerUnit` and
  `PackOptions.resolution: 0`, which pack a single atlas at the requested
  density; `atlas.texelsPerUnit` reads back the effective value.
- The public API is pre-1.0 and `QUALITY_PRESETS` is exported, so the preset
  field rename is a documented breaking change.

## Goals / Non-Goals

**Goals:**

- Make texel density the default sizing input and atlas dimensions the output.
- Keep the existing fixed-size mode and its exact output dimensions.
- Bound bake memory with a default maximum atlas dimension of 4096.
- Keep bakes deterministic and surface the effective density to callers.

**Non-Goals:**

- Per-object atlases or per-object densities; the scene keeps one shared atlas.
- Automatic density selection from a memory or time budget.
- Power-of-two padding or mipmapped lightmaps.
- Changing the lightmapper, the environment pipeline, or the export format.

## Decisions

### D1: Use xatlas `texelsPerUnit` with `resolution: 0`

xatlas already performs the density-to-size calculation, including chart
distortion and padding, and returns the tight packed rectangle. A manual
`totalArea * density^2` estimate plus a power-of-two round would waste area and
ignore chart shape. The studio passes `resolution: 0`, `texelsPerUnit`, and the
existing `padding`/`bilinear`/`blockAlign` options, then records
`atlas.width`, `atlas.height`, and `atlas.texelsPerUnit`.

Atlas dimensions are intentionally not rounded to powers of two: WebGL2 and
glTF accept non-power-of-two textures, and `blockAlign: true` keeps dimensions
4-aligned in practice for later block compression. The atlas is also not
clamped to a square; the packed rectangle is the smallest representation.

### D2: Fixed size and density are mutually exclusive sizing modes

`atlas.size` and `atlas.texelsPerUnit` describe the same degree of freedom, so
supplying both is a validation error instead of a silent precedence rule. The
same applies to `options.atlasSize` versus `options.texelsPerUnit`. Resolution
order is: explicit `atlas.*`, then `options.*`, then the preset density.

An explicit `size` keeps today's behavior: xatlas estimates a density for that
target and returns the tight packed bounds. `AtlasMetadata.texelsPerUnit`
reports the packer's effective value in both modes.

### D3: Cap by scaled retry, then fail

Both modes run through one packing helper that caps `max(width, height)` at
`maxSize` (default 4096, validated as a positive integer). After each
`generate`, if the largest dimension exceeds the cap, the target is multiplied
by `(maxSize / largestDimension) * 0.98` and packing is retried, at most four
attempts. Packing efficiency varies with scale, so the 2% margin and retries
absorb non-linear changes; if the final attempt still exceeds the cap, unwrap
fails with an `atlas` error rather than returning an oversized allocation.

For density mode the scaled target is a reduced `texelsPerUnit`; for fixed mode
it is a reduced `resolution`. The effective value comes from
`atlas.texelsPerUnit` after the final `generate`, never from the requested
value, so cap-induced reductions are observable via
`scene.atlas.texelsPerUnit`.

The default 4096 is deliberate: 4096 x 4096 costs roughly 512 MiB across the
two CPU float buffers plus 256 MiB for the GPU texture. Callers that need more
must raise `maxSize` explicitly.

### D4: Presets express density, with 64 as an override

`QUALITY_PRESETS` becomes `draft: 8`, `preview: 16`, `final: 32` texels per
world unit. 64 is not a fourth preset: it is an explicit `texelsPerUnit`
override and a selector option in the showcase, so quality presets keep
controlling hemisphere size, bounces, dilation and smoothing independently of
density. `BakeOverrides.texelsPerUnit` and `maxSize` allow per-scene overrides
without changing the preset table.

### D5: Showcase exposes density directly

The bake panel replaces the atlas-size dropdown (512/1024/2048) with a density
dropdown (8/16/32/64) and always passes `atlas.texelsPerUnit`, so the dropdown
is the single sizing control and the quality preset only controls sampling
options. The inspector and test hook read the result's actual dimensions and
`scene.atlas.texelsPerUnit`, not the requested value.

## Risks / Trade-offs

- [Atlas dimensions differ across xatlas versions or chart layouts] -> Tests
  assert bounds and relative scaling, not exact pixel dimensions; README
  examples state measured ranges.
- [A density preset can make a large scene much slower than the old fixed
  preset] -> `maxSize` bounds dimensions; `scene.atlas.texelsPerUnit` exposes
  when the cap reduced quality.
- [Non-power-of-two, rectangular atlases may surprise consumers] -> Document
  that width/height are actual packed bounds; WebGL2/glTF accept them and
  `blockAlign` keeps 4-alignment.
- [The preset field rename breaks code reading `QUALITY_PRESETS.*.atlasSize`]
  -> Treat it as a pre-1.0 breaking change, bump to 0.3.0, and describe the
  migration (`atlas.size` still works for fixed sizing).
- [Tiny scenes produce tiny atlases where fixed texel padding dominates] ->
  Keep padding user-configurable; document that padding is in texels and grows
  relatively more expensive as the atlas shrinks.
- [Explicit `size` values above 4096 are now capped by default] -> Document that
  `maxSize` must be raised together with `size`; the cap protects the bake from
  multi-GiB allocations.

## Migration Plan

1. Add the new optional fields and metadata; keep `atlas.size` working.
2. Switch presets to density and update the README table and examples.
3. Update the showcase control and test hook.
4. Bump to 0.3.0. Existing fixed-size callers keep exact behavior; preset-only
   callers get density-based atlases and can pass `atlas.size` to restore the
   old fixed target.
