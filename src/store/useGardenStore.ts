import { create } from 'zustand';
import type { GardenPlan } from '../types/garden';

const initialPlan: GardenPlan = {
  id: 'default-plan',
  name: 'My Garden',
  widthCm: 1200,
  heightCm: 800,
  zones: [
    {
      id: 'lawn',
      kind: 'grass',
      points: [
        { x: 0, y: 0 },
        { x: 1200, y: 0 },
        { x: 1200, y: 360 },
        { x: 0, y: 360 },
      ],
    },
    {
      id: 'flowerbed',
      kind: 'flowerbed',
      points: [
        { x: 80, y: 460 },
        { x: 640, y: 460 },
        { x: 640, y: 740 },
        { x: 80, y: 740 },
      ],
    },
  ],
  plants: [
    {
      id: 'plant-1',
      speciesId: 'rose',
      xCm: 200,
      yCm: 600,
      radiusCm: 65,
      heightCm: 120,
    },
  ],
};

type GardenState = {
  plan: GardenPlan;
  setPlan: (plan: GardenPlan) => void;
  setGardenSize: (widthCm: number, heightCm: number) => void;
};

export const useGardenStore = create<GardenState>((set) => ({
  plan: initialPlan,
  setPlan: (plan) => set({ plan }),
  setGardenSize: (widthCm, heightCm) =>
    set((state) => ({
      plan: {
        ...state.plan,
        widthCm,
        heightCm,
      },
    })),
}));
