# lightmap-atlas Specification

## Purpose

Size the shared lightmap atlas from a texel density expressed in world units,
while bounding every bake by a maximum atlas dimension.

## Requirements

### Requirement: Density-driven atlas sizing
The studio SHALL size the shared atlas from `atlas.texelsPerUnit` when supplied without a fixed size. Atlas dimensions SHALL be the tight bounds produced by packing at that density, not a preset resolution, so larger scenes receive proportionally larger atlases at the same quality. A non-finite or non-positive density SHALL fail validation.

#### Scenario: Small scene produces a small atlas
- **WHEN** a 1 m cube is unwrapped at 16 texels per world unit
- **THEN** the resulting atlas width and height are each below 128 texels

#### Scenario: Density scales with scene size
- **WHEN** a 10 x 10 x 3 m room and a 1 m cube are unwrapped at the same density
- **THEN** the room's atlas is larger than the cube's atlas and both report the same effective density within packing tolerance

#### Scenario: Invalid density
- **WHEN** a caller supplies a zero, negative or non-finite `texelsPerUnit`
- **THEN** the studio rejects the request with a validation error

### Requirement: Fixed atlas size remains available
The studio SHALL keep `atlas.size` / `options.atlasSize` as a fixed-target sizing mode. Supplying both a fixed size and a density SHALL fail validation, and fixed mode SHALL continue to report the actual packed dimensions.

#### Scenario: Fixed size is unchanged
- **WHEN** a caller supplies only `atlas.size: 1024`
- **THEN** the atlas is packed with the existing fixed-target behavior and `texelsPerUnit` reports the packer's effective density

#### Scenario: Conflicting sizing modes
- **WHEN** a caller supplies both `atlas.size` and `atlas.texelsPerUnit`
- **THEN** the studio rejects the request with a validation error naming both options

### Requirement: Effective density is reported
`AtlasMetadata` SHALL expose `texelsPerUnit` as the effective density of the produced atlas in both sizing modes. When the maximum-size cap reduces a requested density, the field SHALL report the reduced value actually used.

#### Scenario: Density round-trips through metadata
- **WHEN** a caller unwraps a scene at 16 texels per world unit
- **THEN** `scene.atlas.texelsPerUnit` is 16 within packing tolerance

### Requirement: Maximum atlas dimension cap
`atlas.maxSize` SHALL default to 4096 and SHALL bound both atlas dimensions in either sizing mode. When packing exceeds the cap, the studio SHALL deterministically reduce the target density and repack so no dimension exceeds `maxSize`, and it SHALL report the reduced effective density. A non-integer or non-positive `maxSize` SHALL fail validation.

#### Scenario: Excessive density is capped
- **WHEN** a 1 m cube is unwrapped at 8192 texels per world unit with the default cap
- **THEN** the atlas width and height are both at most 4096 texels and the effective density is lower than 8192

#### Scenario: Capped bakes are deterministic
- **WHEN** the same capped bake runs twice
- **THEN** both runs produce the same atlas dimensions and effective density

#### Scenario: Invalid cap
- **WHEN** a caller supplies a zero, negative or fractional `maxSize`
- **THEN** the studio rejects the request with a validation error

### Requirement: Density-based quality presets
The built-in quality presets SHALL define `draft` at 8, `preview` at 16 and `final` at 32 texels per world unit. An explicit density or fixed size SHALL override the preset.

#### Scenario: Preset density applies
- **WHEN** a caller bakes with `quality: "final"` and no explicit sizing
- **THEN** the effective density is 32 texels per world unit within packing tolerance

#### Scenario: Explicit size overrides the preset
- **WHEN** a caller supplies `atlas.size` together with a quality preset
- **THEN** the atlas uses the fixed size instead of the preset density
