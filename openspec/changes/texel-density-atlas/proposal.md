# Proposal

## Why

A fixed atlas size ties texel density to scene scale. Measured with the current
presets, `atlas.size: 1024` gives a 1 m cube about 363 texels per world unit but
a 10 x 10 x 3 m room only about 60. Small assets waste memory and bake time;
large assets are undersampled. glTF declares linear distances in meters, so a
density expressed per world unit is stable and lets the atlas be exactly as
large as the scene and quality require.

## What Changes

- Add density-driven atlas sizing through `atlas.texelsPerUnit` (and
  `options.texelsPerUnit` / `unwrap(..., { texelsPerUnit })`). xatlas packs a
  single atlas at that density and reports the tight packed bounds.
- Add `atlas.maxSize` (default `4096`) as a hard cap on either sizing mode.
  When a density-derived atlas exceeds it, the density is deterministically
  reduced and packing is retried; the effective density is reported.
- Add `AtlasMetadata.texelsPerUnit` with the effective density for both modes.
- **BREAKING** Replace `atlasSize` with `texelsPerUnit` in the quality preset
  table: `draft` 8, `preview` 16, `final` 32 texels per world unit. A density
  of 64 remains available as an explicit per-scene override and as a showcase
  selector option.
- Keep `atlas.size` / `options.atlasSize` as the fixed-size escape hatch.
  Supplying both a size and a density is a validation error.
- Showcase: replace the atlas-size dropdown with a texel-density selector
  (8/16/32/64), show the effective density in the atlas inspector, and update
  the smoke/test hook.
- Update README, tests, and release version to `0.3.0`.

## Capabilities

### New Capabilities

- `lightmap-atlas`: density-driven shared atlas sizing, effective density
  metadata, and a maximum atlas dimension cap.

### Modified Capabilities

- `ao-showcase-app`: the bake panel exposes texel density instead of atlas
  size, and the atlas inspector reports the effective density.

## Impact

- Library: `src/unwrap/index.ts`, `src/presets.ts`, `src/types.ts`,
  `src/studio.ts`, and the public exports in `src/index.ts`.
- Public API (pre-1.0): preset field rename in `QUALITY_PRESETS`; new optional
  fields on `BakeInput.atlas`, `BakeOverrides`, `UnwrapOptions`, and
  `AtlasMetadata`.
- Showcase: `apps/showcase/src/lib/baker.ts`, `App.tsx`, `AtlasInspector.tsx`,
  `testHook.ts`, and smoke expectations.
- Docs and tests: README preset table and atlas section, unit/unwrap tests,
  packed-consumer and headless suites.
- Release: version `0.3.0`, tag-triggered npm publish with provenance.
