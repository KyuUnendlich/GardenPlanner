import { create } from 'zustand';
import { listSpecies } from '../lib/plantRepository';
import type { PlantSpecies } from '../types/garden';

type PlantState = {
  species: PlantSpecies[];
  setSpecies: (species: PlantSpecies[]) => void;
  loadSpecies: () => Promise<void>;
};

export const usePlantStore = create<PlantState>((set) => ({
  species: [],
  setSpecies: (species) => set({ species }),
  loadSpecies: async () => {
    const species = await listSpecies();
    set({ species });
  },
}));
