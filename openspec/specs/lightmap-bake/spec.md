# lightmap-bake Specification

## Purpose

Define bake-only occluder geometry that blocks ambient light without entering
the unwrap, atlas or result scene.

## Requirements

### Requirement: Bake accepts optional occluder meshes
The studio SHALL accept an optional `occluders` list on `BakeInput`. Each occluder SHALL provide world-space `positions`, matching `normals`, and a triangle `indices` list, and SHALL NOT require UVs or albedo. Omitting the list SHALL preserve existing bake behaviour. A malformed occluder SHALL fail validation before unwrap or lightmapper work starts.

#### Scenario: Occluder without UVs
- **WHEN** a caller supplies an occluder with positions, normals and indices but no UVs
- **THEN** the bake succeeds and the occluder is never unwrapped

#### Scenario: Invalid occluder geometry
- **WHEN** an occluder has mismatched normals, a non-triangle index list, an out-of-range index or a non-finite value
- **THEN** the studio rejects the bake with a validation error naming the occluder

#### Scenario: Occluders cannot replace lit meshes
- **WHEN** a caller supplies occluders but no lit meshes
- **THEN** the studio rejects the bake because there are no lit objects to bake

### Requirement: Occluders are black depth-writing absorbers
The studio SHALL draw every occluder as opaque black, depth-writing geometry in each hemisphere pass. Occluders SHALL block both direct and indirect visibility, SHALL contribute no reflected radiance, and SHALL block light regardless of triangle winding because face culling stays disabled.

#### Scenario: Occluder darkens the bake
- **WHEN** the same lit scene is baked with and without an occluder that covers part of the sky
- **THEN** the occluded bake reports lower mean radiance than the unoccluded bake

#### Scenario: Single-sided ground plane blocks light
- **WHEN** a single-sided occluder triangle lies between the lit surface and the sky
- **THEN** it darkens the bake even when its winding faces away from the lit surface

#### Scenario: Multi-bounce absorption
- **WHEN** a bake uses more than one bounce with an occluder present
- **THEN** the occluder still contributes no radiance and only removes light

### Requirement: Occluders stay out of the atlas and result scene
The studio SHALL NOT unwrap occluders or let them affect atlas dimensions, chart count, utilization, padding or effective texel density. Occluders SHALL be absent from `result.scene.litObjects` and `result.scene.emissiveObjects`, SHALL NOT contribute to `objectCount` or `triangleCount`, and SHALL NOT be echoed in a new result collection.

#### Scenario: Atlas is unchanged by occluders
- **WHEN** the same lit meshes are baked with and without occluders
- **THEN** both results report identical atlas metadata and lightmap dimensions

#### Scenario: Result scene is unchanged by occluders
- **WHEN** a bake includes occluders
- **THEN** its lit objects, emissive objects, `objectCount` and `triangleCount` match the same bake without occluders

### Requirement: Occluder input is additive and backwards compatible
The studio SHALL add occluders only as an optional input. Existing `meshes`, `lighting`, `atlas`, `options` and result fields SHALL keep their current shape, defaults and behaviour when occluders are omitted. Zero-radiance emitters SHALL remain accepted, although occluders become the documented occlusion mechanism.

#### Scenario: Existing bakes are unchanged
- **WHEN** a caller bakes without `occluders`
- **THEN** the result and its counts are the same as before this change

#### Scenario: Existing zero-radiance emitter still runs
- **WHEN** a caller supplies an emissive mesh with `[0, 0, 0]` radiance and no occluders
- **THEN** the bake remains valid and produces the same result as before this change
