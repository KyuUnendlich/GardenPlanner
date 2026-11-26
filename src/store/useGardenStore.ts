import { create } from 'zustand';
import type { GardenPlan, PlantInstance, Point, Zone } from '../types/garden';

const HISTORY_LIMIT = 100;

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
  past: GardenPlan[];
  future: GardenPlan[];
  lastHistoryKey: string | null;
  setPlan: (plan: GardenPlan) => void;
  setPlanName: (name: string) => void;
  setGardenSize: (widthCm: number, heightCm: number) => void;
  addZone: (zone: Zone) => void;
  updateZone: (zoneId: string, patch: Partial<Omit<Zone, 'id'>>) => void;
  updateZonePoint: (zoneId: string, pointIndex: number, point: Point) => void;
  moveZone: (zoneId: string, dxCm: number, dyCm: number) => void;
  deleteZone: (zoneId: string) => void;
  addPlant: (plant: PlantInstance) => void;
  updatePlant: (plantId: string, patch: Partial<Omit<PlantInstance, 'id'>>) => void;
  deletePlant: (plantId: string) => void;
  undo: () => void;
  redo: () => void;
};

export const useGardenStore = create<GardenState>((set, get) => {
  const commit = (update: (plan: GardenPlan) => GardenPlan, historyKey?: string) =>
    set((state) => {
      const nextPlan = update(state.plan);

      if (nextPlan === state.plan) {
        return state;
      }

      const canCoalesce = historyKey !== undefined
        && historyKey === state.lastHistoryKey
        && state.past.length > 0;

      return {
        plan: nextPlan,
        past: canCoalesce ? state.past : [...state.past, state.plan].slice(-HISTORY_LIMIT),
        future: [],
        lastHistoryKey: historyKey ?? null,
      };
    });

  return {
    plan: initialPlan,
    past: [],
    future: [],
    lastHistoryKey: null,
    setPlan: (plan) => set({ plan, past: [], future: [], lastHistoryKey: null }),
    setPlanName: (name) =>
      commit((plan) => ({
        ...plan,
        name,
      }), 'plan-name'),
    setGardenSize: (widthCm, heightCm) =>
      commit((plan) => ({
        ...plan,
        widthCm,
        heightCm,
      }), 'garden-size'),
    addZone: (zone) =>
      commit((plan) => ({
        ...plan,
        zones: [...plan.zones, zone],
      })),
    updateZone: (zoneId, patch) =>
      commit((plan) => ({
        ...plan,
        zones: plan.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                ...patch,
              }
            : zone,
        ),
      })),
    updateZonePoint: (zoneId, pointIndex, point) =>
      commit((plan) => ({
        ...plan,
        zones: plan.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                points: zone.points.map((existingPoint, index) =>
                  index === pointIndex ? point : existingPoint,
                ),
              }
            : zone,
        ),
      })),
    moveZone: (zoneId, dxCm, dyCm) =>
      commit((plan) => ({
        ...plan,
        zones: plan.zones.map((zone) =>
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
      })),
    deleteZone: (zoneId) =>
      commit((plan) => ({
        ...plan,
        zones: plan.zones.filter((zone) => zone.id !== zoneId),
      })),
    addPlant: (plant) =>
      commit((plan) => ({
        ...plan,
        plants: [...plan.plants, plant],
      })),
    updatePlant: (plantId, patch) =>
      commit((plan) => ({
        ...plan,
        plants: plan.plants.map((plant) =>
          plant.id === plantId
            ? {
                ...plant,
                ...patch,
              }
            : plant,
        ),
      })),
    deletePlant: (plantId) =>
      commit((plan) => ({
        ...plan,
        plants: plan.plants.filter((plant) => plant.id !== plantId),
      })),
    undo: () => {
      const { plan, past, future } = get();

      if (past.length === 0) {
        return;
      }

      const previousPlan = past[past.length - 1];
      set({
        plan: previousPlan,
        past: past.slice(0, -1),
        future: [plan, ...future].slice(0, HISTORY_LIMIT),
        lastHistoryKey: null,
      });
    },
    redo: () => {
      const { plan, past, future } = get();

      if (future.length === 0) {
        return;
      }

      const [nextPlan, ...remainingFuture] = future;
      set({
        plan: nextPlan,
        past: [...past, plan].slice(-HISTORY_LIMIT),
        future: remainingFuture,
        lastHistoryKey: null,
      });
    },
  };
});
