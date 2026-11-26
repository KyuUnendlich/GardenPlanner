import { create } from 'zustand';
import type { GardenPlan, Point, Zone } from '../types/garden';

const initialPlan: GardenPlan = {
  id: 'default-plan',
  name: 'My Garden',
  widthCm: 1200,
  heightCm: 800,
  zones: [
    {
      id: 'lawn',
      kind: 'grass',
      smooth: false,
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
      smooth: false,
      points: [
        { x: 80, y: 460 },
        { x: 640, y: 460 },
        { x: 640, y: 740 },
        { x: 80, y: 740 },
      ],
    },
  ],
  plants: [],
};

type GardenState = {
  plan: GardenPlan;
  setPlan: (plan: GardenPlan) => void;
  setPlanName: (name: string) => void;
  setGardenSize: (widthCm: number, heightCm: number) => void;
  addZone: (zone: Zone) => void;
  updateZone: (zoneId: string, patch: Partial<Omit<Zone, 'id'>>) => void;
  updateZonePoint: (zoneId: string, pointIndex: number, point: Point) => void;
  moveZone: (zoneId: string, dxCm: number, dyCm: number) => void;
  deleteZone: (zoneId: string) => void;
};

export const useGardenStore = create<GardenState>((set) => ({
  plan: initialPlan,
  setPlan: (plan) => set({ plan }),
  setPlanName: (name) =>
    set((state) => ({
      plan: {
        ...state.plan,
        name,
      },
    })),
  setGardenSize: (widthCm, heightCm) =>
    set((state) => ({
      plan: {
        ...state.plan,
        widthCm,
        heightCm,
      },
    })),
  addZone: (zone) =>
    set((state) => ({
      plan: {
        ...state.plan,
        zones: [...state.plan.zones, zone],
      },
    })),
  updateZone: (zoneId, patch) =>
    set((state) => ({
      plan: {
        ...state.plan,
        zones: state.plan.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                ...patch,
              }
            : zone,
        ),
      },
    })),
  updateZonePoint: (zoneId, pointIndex, point) =>
    set((state) => ({
      plan: {
        ...state.plan,
        zones: state.plan.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                points: zone.points.map((existingPoint, index) =>
                  index === pointIndex ? point : existingPoint,
                ),
              }
            : zone,
        ),
      },
    })),
  moveZone: (zoneId, dxCm, dyCm) =>
    set((state) => ({
      plan: {
        ...state.plan,
        zones: state.plan.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                points: zone.points.map((point) => ({
                  x: point.x + dxCm,
                  y: point.y + dyCm,
                })),
              }
            : zone,
        ),
      },
    })),
  deleteZone: (zoneId) =>
    set((state) => ({
      plan: {
        ...state.plan,
        zones: state.plan.zones.filter((zone) => zone.id !== zoneId),
      },
    })),
}));
