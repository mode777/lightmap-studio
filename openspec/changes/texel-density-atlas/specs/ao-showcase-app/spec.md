# Spec Delta

## MODIFIED Requirements

### Requirement: Ambient occlusion bake
The application SHALL bake ambient occlusion for the active document through the lightmap-studio studio API, using a uniform white sky environment, zero ambient, and a single bounce. It SHALL expose texel density (8, 16, 32 or 64 texels per world unit), quality preset, chart padding and bounces in a right-hand bake panel, with a Bake AO action in the upper-left of the 3D view. Repeated bakes of the same document and settings SHALL produce the same result (determinism provided by the library).

#### Scenario: Bake completes with progress
- **WHEN** the user activates Bake for a loaded document
- **THEN** the status bar reports bake progress until completion and the baked atlas becomes available for preview and export

#### Scenario: Busy protection
- **WHEN** the user activates Bake while a bake is already running
- **THEN** the application refuses to start a second concurrent bake

#### Scenario: Density controls atlas size
- **WHEN** the user selects 8 texels per world unit instead of 64 for the same document
- **THEN** the resulting atlas is smaller and the bake uses the lower density

### Requirement: Atlas inspector tab
The application SHALL provide a stage tab that displays the baked lightmap atlas with the unwrapped chart outlines and atlas metadata (dimensions, chart count, utilization and effective texel density). The tab SHALL become available after a bake without re-baking, and switching between the 3D and atlas tabs SHALL preserve the active document, bake result and camera state.

#### Scenario: Inspect the unwrapped lightmap
- **WHEN** a bake completes and the user opens the Lightmap Atlas tab
- **THEN** the tab shows the baked atlas at its native resolution with chart outlines that match the lightmap UV islands, plus its size, chart count, utilization and effective texel density

#### Scenario: Return to the 3D view
- **WHEN** the user switches from the atlas tab back to the 3D tab
- **THEN** the viewport shows the same scene and display mode without another bake
