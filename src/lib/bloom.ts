import type { GardenPlan, PlantInstance, PlantSpecies } from '../types/garden';

export const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const halfMonthCount = monthLabels.length * 2;

export function halfMonthLabel(index: number): string {
  if (index < 0 || index >= halfMonthCount) {
    return '';
  }

  return `${monthLabels[Math.floor(index / 2)]} ${index % 2 === 0 ? 'A' : 'B'}`;
}

export function getBloomingPlants(
  plan: GardenPlan,
  species: PlantSpecies[],
  halfMonth: number | null,
): PlantInstance[] {
  if (halfMonth === null) {
    return [];
  }

  const bloomingSpeciesIds = new Set(
    species
      .filter((record) => record.bloomHalfMonths.includes(halfMonth))
      .map((record) => record.id),
  );

  return plan.plants.filter((plant) => bloomingSpeciesIds.has(plant.speciesId));
}

export function approximateCoverageM2(plants: PlantInstance[]): number {
  return plants.reduce((total, plant) => total + Math.PI * (plant.radiusCm / 100) ** 2, 0);
}
