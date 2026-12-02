# Tasks

## 1. Public types and occluder validation

- [x] 1.1 Add `OccluderMeshInput` and optional `BakeInput.occluders` to `src/types.ts`, export the type from `src/index.ts`, and document that entries are world-space positions/normals/indices with no UVs or albedo; verify with `npm run build && npm run typecheck`.
- [x] 1.2 Add `BakeOccluderObject` and optional `BakeScene.occluders` to `src/bake/types.ts` and the public exports, leaving the `BakeObject` union and existing count fields untouched; verify with `npm run build && npm run typecheck` and inspect the emitted declarations.
- [x] 1.3 Add an occluder normalization/validation helper that checks non-empty XYZ positions, matching normals, a non-empty triangle index list, in-range indices and finite values, and converts indices to `Uint32Array`; invoke it before the xatlas load and unwrap in `studio.bake`, and add unit tests for valid input plus each invalid case; verify with `npm run build && node --test test/unit.test.mjs`.

## 2. Bake pipeline and rendering

- [x] 2.1 Map normalized occluders into `BakeScene.occluders` in `src/studio.ts` while keeping them out of `BakeScene.objects`, `scene.litObjects`, `scene.emissiveObjects`, `objectCount` and `triangleCount`; verify with `npm run build && npm run typecheck` and the headless checks in 2.3.
- [x] 2.2 Validate and upload low-level occluders in the harness with zero UVs, and draw them with an explicit opaque-black shader mode in every hemisphere pass while keeping only lit objects as lightmapper targets; verify with `npm run build && npm run typecheck` and the headless checks in 2.3.
- [x] 2.3 Extend `test/bake-page.js` with baseline and ground-plane-occluder bakes of the same lit scene, asserting lower `stats.mean`, identical atlas metadata and dimensions, identical lit/emissive object data, unchanged `objectCount`/`triangleCount`, and no occluder entries in the result; verify with `npm run test:headless` on the verification server or in CI.
- [x] 2.4 Cover the multi-bounce black-absorber contract in the headless checks by baking baseline and occluded variants with `bounces > 1` and asserting the occluded result stays darker and never exceeds the unoccluded result, proving the occluder adds no radiance; verify with `npm run test:headless`.

## 3. Documentation

- [x] 3.1 Add an occluder section to `README.md` with the `BakeInput.occluders` / `OccluderMeshInput` snippet, the ground-plane use case, no-unwrap/no-atlas/no-result/count exclusions, opaque black absorption with `bounces > 1`, single-sided winding, the depth-range note, and a pointer away from the zero-radiance emitter workaround; verify every documented field and default matches `src/types.ts` and the passing tests.

## 4. Integration verification

- [x] 4.1 Run the fast gate (`npm ci && npm run build && npm run typecheck && npm test`) and fix any failures.
- [x] 4.2 Run `npm run test:consumer`, `npm run test:pack` and `npm run test:headless` to confirm the additive exports, tarball contents and browser bake path still pass.

## Workflow follow-up

- Archive the change after review and verification are complete.
