# Design

## Context

See `proposal.md` for motivation. The current bake path builds one
`BakeScene.objects` list from unwrapped lit meshes and normalized emissive
objects. The harness validates that list, uploads every object to the GPU, and
draws it in every hemisphere pass; only lit objects are handed to
`lightmapper-wasm` as bake targets. `objectCount` is `scene.objects.length` and
`triangleCount` is accumulated across that same list, so anything added to the
list automatically affects counts. Occluders must be drawn but must not affect
those counts, the atlas, or the result scene.

`BakeInput` currently has top-level `meshes`, `lighting`, `atlas`, `quality`,
`options` and callbacks. `LightingInput` contains only light sources and the
environment. The low-level `BakeScene`/`BakeObject` types are exported, so
expanding the `BakeObject` union would make exhaustive consumer switches fail
to compile even though the high-level change is optional.

## Goals / Non-Goals

**Goals:**

- Make occlusion geometry explicit and documented without changing the atlas
  or result scene.
- Keep the existing high-level and low-level object/count semantics intact
  when no occluders are supplied.
- Render occluders consistently in direct and indirect (multi-bounce) passes.
- Prove the behavior in the existing headless bake suite.

**Non-Goals:**

- Occluder albedo, colored absorption, transparency, or light bouncing off
  occluders.
- Unwrapping occluders, exporting them, or adding them to the showcase.
- Per-occluder visibility flags, layers, or shadow-catcher materials.
- Changing the lightmapper, atlas packer, or wasm dependencies.

## Decisions

### D1: Put occluders at the top level of `BakeInput`

`BakeInput.occluders?: OccluderMeshInput[]` sits beside `meshes`, not inside
`lighting`. Occluders are scene visibility geometry, not light sources; placing
them under `lighting` would make `LightingInput` own non-emissive geometry and
would be harder to discover next to the model meshes. This also leaves the
existing lighting model and its normalization untouched.

Alternative considered: `lighting.occluders`. Rejected because it conflates
light emission with visibility and would make the lighting API the home of
future bake-only geometry that is unrelated to illumination.

### D2: Keep a separate low-level occluder list

`BakeScene` gains `occluders?: BakeOccluderObject[]` instead of adding an
`"occluder"` member to the `BakeObject` union. The harness validates and
uploads `scene.objects` and `scene.occluders` together for drawing, but keeps
the lit/emissive list and its counts unchanged. `BakeOccluderObject` extends the
existing geometry base with `kind: "occluder"` for runtime clarity, but it is
not part of `BakeObject`.

Alternative considered: extend `BakeObject` with a third kind. Rejected because
it changes an exported union (breaking exhaustive switches), makes
`scene.objects.length` silently include occluders, and pushes count-filtering
into every existing consumer of the low-level type.

### D3: Do not add a result field

`StudioResult` and `UnwrappedScene` are unchanged. Occluders are input-only
bake aids: they are not unwrapped, not part of the output scene, and callers
already own the arrays they supplied. Echoing potentially large occluder
geometry in every bounce result would duplicate memory and imply that the
result scene is renderable bake output. The existing result collections,
counts and atlas metadata remain the complete description of what was baked.

### D4: Shade occluders with an explicit opaque-black mode

The bake shader gains an occluder mode that outputs `vec4(0.0, 0.0, 0.0, 1.0)`
and writes depth. The harness assigns zero UVs to occluders, reuses the
existing VAO/buffer upload path, and draws them with the lit and emissive
objects in every hemisphere pass. Face culling is already disabled, so a
single-sided ground plane blocks light regardless of winding.

Alternative considered: reuse the emissive path with `emissive: [0, 0, 0]`.
Rejected because that path's alpha depends on `gl_FrontFacing` and its
occlusion behavior is an undocumented side effect. An explicit mode makes the
intent stable for single-sided ground planes and future shader changes.

### D5: Validate occluders before unwrap work

`OccluderMeshInput` has `name?`, `positions`, `normals` and `indices`, with no
`uvs` or `albedo`. Normalization validates non-empty XYZ positions, matching
normals, a non-empty triangle index list, in-range indices and finite values,
then converts indices to `Uint32Array` like emissive meshes. It runs alongside
lighting normalization before the xatlas asset is loaded or meshes are
unwrapped, so malformed occluders fail fast with a `validation` error naming
the occluder. `input.meshes` must still contain at least one lit mesh;
occluders alone cannot satisfy the bake.

### D6: Count and atlas exclusion follows from the data flow

Occluders never enter `unwrapMeshes`, so they cannot allocate atlas space or
change dimensions, chart count, utilization, padding or effective density.
They are not added to `BakeSnapshot.objectCount` (still
`scene.objects.length`) or `triangleCount` (still accumulated only over
`scene.objects`). The high-level `toBakeScene` maps lit objects and emitters to
`objects` and maps occluders to the separate low-level list.

### D7: Headless proof uses a ground-plane comparison

`test/bake-page.js` bakes one lit scene twice with identical meshes, atlas
settings and lighting: once without occluders and once with an occluder ground
plane placed to block the lower hemisphere of a vertical lit surface. The
checks assert the occluded bake has a lower `stats.mean`, identical atlas
metadata and lightmap dimensions, identical lit-object geometry/counts, and
identical `objectCount`/`triangleCount`. The result must also contain no
occluder entry in either result scene collection.

## Risks / Trade-offs

- [Coincident occluder and lit surfaces can z-fight] -> Document that occluders
  should be offset from lit geometry; the bake keeps `LEQUAL` depth testing.
- [Occluders beyond the configured `zNear`/`zFar` range do not block] ->
  Document that occluders must lie inside the bake's world-space depth range.
- [Users may expect occluders to bounce light after multiple bounces] ->
  Document explicitly that occluders are black absorbers and occluder albedo is
  out of scope.
- [Large occluder meshes still cost GPU upload memory even though they do not
  cost atlas memory] -> Keep occluders bake-only and out of results so the
  caller's arrays remain the single retained copy; document the distinction.
- [Adding an exported low-level type expands the API surface] -> Keep it
  optional and separate from `BakeObject`, so existing low-level callers need
  no changes.

## Migration Plan

1. Add `OccluderMeshInput`, `BakeInput.occluders`, `BakeOccluderObject` and
   `BakeScene.occluders` as optional additions.
2. Normalize and validate occluders before unwrap and map them into the
   low-level scene without touching `objects`.
3. Add the shader mode and draw occluders in every hemisphere pass.
4. Document the black-absorber semantics and add the headless comparison.
5. Omitting occluders requires no migration; zero-radiance emitters keep
   working but README guidance points to the new field.

## Open Questions

None.
