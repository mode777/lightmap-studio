# Proposal

## Why

Ambient occlusion often depends on geometry that should not be baked or
exported, such as a ground plane beneath a model. Today the only way to make
that geometry block light is to add a zero-radiance emissive mesh: emissive
meshes still write depth in every hemisphere pass, but that behaviour is
undocumented and fragile. A first-class occluder input makes contact darkening
explicit while keeping the atlas and output scene unchanged.

## What Changes

- Add an optional top-level `BakeInput.occluders?: OccluderMeshInput[]`.
  Each occluder supplies world-space `positions`, `normals` and `indices` and
  no UVs or albedo.
- Treat occluders as bake-only geometry: never unwrap them, never give them an
  atlas region, and exclude them from atlas sizing and utilization. They stay
  out of `result.scene.litObjects`, `result.scene.emissiveObjects`,
  `objectCount` and `triangleCount`.
- Draw occluders as opaque black, depth-writing geometry in every hemisphere
  pass, so they block direct and indirect light. No result field is added;
  callers already own the occluder arrays.
- Document that occluders are black absorbers: with `bounces > 1` they do not
  reflect light, and a future occluder albedo is out of scope. Single-sided
  ground planes work because face culling is disabled during the bake.
- Keep the change backwards compatible. Omitting `occluders` preserves every
  current result and count; zero-radiance emitters continue to work but are no
  longer the documented occlusion mechanism.
- Add headless coverage that bakes the same scene with and without an occluder,
  proves the occluded AO is darker, and proves the atlas, lit objects and
  counts are unchanged. Update README and public types.

## Capabilities

### New Capabilities

- `lightmap-bake`: bake-only occluder geometry that participates in hemisphere
  visibility without entering the atlas or result scene.

### Modified Capabilities

None.

## Impact

- Library: `src/types.ts`, `src/studio.ts`, `src/bake/types.ts`,
  `src/bake/harness.ts`, `src/bake/shaders.ts` and public exports in
  `src/index.ts`, plus a small validation helper for occluder meshes.
- Public API: additive optional `BakeInput.occluders`, `OccluderMeshInput`,
  low-level `BakeScene.occluders` and `BakeOccluderObject`. No existing field,
  default or result shape changes.
- Tests and docs: `test/bake-page.js` headless checks and README occlusion
  guidance.
- No changes to the atlas packer, lighting sources, wasm dependencies or the
  showcase application.
