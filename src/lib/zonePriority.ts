import type { Zone, ZoneKind } from '../types/garden';

export const ZONE_PRIORITY: Record<ZoneKind, number> = {
  grass: 0,
  water: 1,
  soil: 2,
  flowerbed: 2,
  paved: 3,
  path: 4,
  inaccessible: 5,
};

export const ZONE_PRIORITY_HINT = 'low to high: grass → water → soil / flower bed → paved → path → inaccessible';

export const ZONE_BASE_Y_M = 0.004;
export const ZONE_STEP_Y_M = 0.0005;

export function sortZonesByPriority(zones: Zone[]): Zone[] {
  return zones
    .map((zone, index) => ({ zone, index }))
    .sort((a, b) => {
      const priorityDiff = (ZONE_PRIORITY[a.zone.kind] ?? 0) - (ZONE_PRIORITY[b.zone.kind] ?? 0);
      return priorityDiff !== 0 ? priorityDiff : a.index - b.index;
    })
    .map((entry) => entry.zone);
}
