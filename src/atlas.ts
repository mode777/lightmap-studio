import { StudioError } from "./errors.js";

/** Default cap for both atlas dimensions; 4096 RGBA32F is already ~768 MiB. */
export const DEFAULT_MAX_ATLAS_SIZE = 4096;

/** Density used by `unwrap()` when no size or density is supplied. */
export const DEFAULT_UNWRAP_TEXELS_PER_UNIT = 16;

export interface AtlasSizingInput {
  /** Fixed atlas target in texels. Mutually exclusive with `texelsPerUnit`. */
  size?: number;
  /** Texels per world unit. Mutually exclusive with `size`. */
  texelsPerUnit?: number;
  /** Hard cap for both atlas dimensions. */
  maxSize?: number;
}

export interface ResolvedAtlasSizing {
  /** Fixed target in texels, or null in density mode. */
  size: number | null;
  /** Requested density in texels per world unit, or null in fixed mode. */
  texelsPerUnit: number | null;
  /** Hard cap for both atlas dimensions. */
  maxSize: number;
}

/**
 * Pick exactly one sizing mode. A fixed size takes precedence over the preset
 * only because the preset is a fallback density, not an explicit request; an
 * explicit size and an explicit density together are contradictory.
 */
export function resolveAtlasSizing(
  input: AtlasSizingInput,
  fallbackTexelsPerUnit: number
): ResolvedAtlasSizing {
  const { size, texelsPerUnit } = input;
  if (size !== undefined && texelsPerUnit !== undefined) {
    throw new StudioError(
      "atlas size and texelsPerUnit are mutually exclusive; supply one sizing mode",
      "validation"
    );
  }

  let resolvedSize: number | null = null;
  let resolvedTexelsPerUnit: number | null = null;
  if (size !== undefined) {
    if (!Number.isInteger(size) || size <= 0) {
      throw new StudioError(`atlas size ${size} must be a positive integer`, "validation");
    }
    resolvedSize = size;
  } else {
    const density = texelsPerUnit ?? fallbackTexelsPerUnit;
    if (!Number.isFinite(density) || density <= 0) {
      throw new StudioError(
        `texelsPerUnit ${density} must be finite and positive`,
        "validation"
      );
    }
    resolvedTexelsPerUnit = density;
  }

  const maxSize = input.maxSize ?? DEFAULT_MAX_ATLAS_SIZE;
  if (!Number.isInteger(maxSize) || maxSize <= 0) {
    throw new StudioError(`atlas maxSize ${maxSize} must be a positive integer`, "validation");
  }

  return { size: resolvedSize, texelsPerUnit: resolvedTexelsPerUnit, maxSize };
}
