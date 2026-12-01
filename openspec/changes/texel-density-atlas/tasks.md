# Tasks

## 1. Sizing settings and presets

- [x] 1.1 Add `texelsPerUnit` and `maxSize` to `BakeInput.atlas`, `BakeOverrides` and `UnwrapOptions`, and add `texelsPerUnit` to `AtlasMetadata`; verify `npm run typecheck` passes.
- [x] 1.2 Replace `atlasSize` with `texelsPerUnit` in `QUALITY_PRESETS` (`draft` 8, `preview` 16, `final` 32), resolve explicit density/size overrides and reject conflicting sizing modes; verify unit tests cover preset values and validation.
- [x] 1.3 Update `test/unit.test.mjs` for the new preset shape, density validation and mutual exclusion; verify with `npm run build && node --test test/unit.test.mjs`.
- [x] 1.4 Update the README quick start and quality preset table to density values, including 64 as an explicit override; verify every documented number matches the tests.

## 2. Density packing and maximum size

- [x] 2.1 Add density-driven packing to `unwrapMeshes` using `resolution: 0` and `texelsPerUnit`, plus a shared scaled-retry helper that caps both dimensions at `maxSize`; populate `AtlasMetadata.texelsPerUnit`; verify `npm run build` and existing unwrap tests pass.
- [x] 2.2 Add unwrap tests for a small scene producing a small atlas, density scaling between scene sizes, the 4096 default cap, capped-bake determinism, fixed-size compatibility and invalid inputs; verify with `node --test test/unwrap.test.mjs`.
- [x] 2.3 Document density semantics (world units, glTF meters), tight non-power-of-two bounds, the 4096 cap and the fixed-size escape hatch in the README; verify examples use the public API as written.

## 3. Studio and showcase integration

- [x] 3.1 Pass resolved density and cap through `studio.bake` and `studio.unwrap` and return the effective density in results; verify typecheck and the unwrap/unit suites.
- [x] 3.2 Replace the showcase atlas-size dropdown with a density selector (8/16/32/64), pass `atlas.texelsPerUnit`, show the effective density in the atlas inspector and update the test hook; verify showcase `npm run typecheck && npm test && npm run build`.
- [ ] 3.3 Update any showcase smoke expectations that assume a fixed atlas size; verify the smoke on the verification server or in CI.

## 4. Verification and release

- [x] 4.1 Run the full fast gate (`npm ci && npm run build && npm run typecheck && npm test`) and fix any failures.
- [x] 4.2 Run `npm run test:consumer` and `npm run test:pack`, updating the hardcoded `0.2.0` expectations; verify both pass.
- [x] 4.3 Run the headless bake suite (`npm run test:headless`) on the verification server or in CI, covering a non-power-of-two atlas and a capped density.
- [x] 4.4 Bump `package.json` and `StudioImpl.version` to `0.3.0`, update the README pre-1.0 note and remaining version expectations; verify `scripts/check-release-version.mjs` accepts `v0.3.0`.
- [ ] 4.5 Commit the change and push it to `Main`; verify the CI workflow passes.
- [ ] 4.6 Tag `v0.3.0` and push the tag; verify the Release workflow publishes to npm and `npm view lightmap-studio@0.3.0` reports the new version.

## Workflow follow-up

- Archive the `texel-density-atlas` change after the release is verified.
