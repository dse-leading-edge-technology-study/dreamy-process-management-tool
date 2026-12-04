import { attributeTarget, type FieldDefinition } from '../../shared/api'

// True when a published attribute would move to the other target, which would
// hide the values already stored on the original target.
export function movesPublishedTarget(
  definition: FieldDefinition,
  definitions: readonly FieldDefinition[],
  published: readonly FieldDefinition[],
): boolean {
  return published.some(
    (original) =>
      original.id === definition.id &&
      attributeTarget(original) !== attributeTarget(definition) &&
      !definitions.some(
        (current) =>
          current.id === original.id &&
          attributeTarget(current) === attributeTarget(original),
      ),
  )
}
