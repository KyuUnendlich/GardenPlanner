import { create } from 'zustand';
import { createId } from '../lib/id';
import { combineZonePolygons, zoneCombineStaticError } from '../lib/zoneGeometry';
import type { GardenPlan, Measurement, PlantInstance, Point, Zone } from '../types/garden';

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
  measurements: [],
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
  addItems: (zones: Zone[], plants: PlantInstance[]) => void;
  updateZone: (zoneId: string, patch: Partial<Omit<Zone, 'id'>>) => void;
  updateZones: (zoneIds: string[], patch: Partial<Omit<Zone, 'id'>>) => void;
  updateZonePoint: (zoneId: string, pointIndex: number, point: Point) => void;
  moveZone: (zoneId: string, dxCm: number, dyCm: number) => void;
  moveItems: (zoneIds: string[], plantIds: string[], dxCm: number, dyCm: number) => void;
  deleteZone: (zoneId: string) => void;
  deleteItems: (zoneIds: string[], plantIds: string[]) => void;
  combineZones: (firstId: string, secondId: string) => { ok: true; zoneId: string } | { ok: false; error: string };
  addPlant: (plant: PlantInstance) => void;
  updatePlant: (plantId: string, patch: Partial<Omit<PlantInstance, 'id'>>) => void;
  updatePlantsForSpecies: (
    speciesId: string,
    size: { radiusCm: number; heightCm: number },
    onlyMatchingSize?: { radiusCm: number; heightCm: number },
  ) => number;
  deletePlant: (plantId: string) => void;
  addMeasurement: (measurement: Measurement) => void;
  updateMeasurement: (measurementId: string, patch: Partial<Omit<Measurement, 'id'>>) => void;
  deleteMeasurement: (measurementId: string) => void;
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
    addItems: (zones, plants) =>
      commit((plan) => {
        if (zones.length === 0 && plants.length === 0) {
          return plan;
        }

        return {
          ...plan,
          zones: [...plan.zones, ...zones],
          plants: [...plan.plants, ...plants],
        };
      }),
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
    updateZones: (zoneIds, patch) =>
      commit((plan) => {
        if (zoneIds.length === 0) {
          return plan;
        }

        const ids = new Set(zoneIds);
        return {
          ...plan,
          zones: plan.zones.map((zone) => (ids.has(zone.id) ? { ...zone, ...patch } : zone)),
        };
      }),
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
    moveItems: (zoneIds, plantIds, dxCm, dyCm) =>
      commit((plan) => {
        if ((zoneIds.length === 0 && plantIds.length === 0) || (dxCm === 0 && dyCm === 0)) {
          return plan;
        }

        const zonesToMove = new Set(zoneIds);
        const plantsToMove = new Set(plantIds);

        return {
          ...plan,
          zones: plan.zones.map((zone) =>
            zonesToMove.has(zone.id)
              ? {
                  ...zone,
                  points: zone.points.map((point) => ({ x: point.x + dxCm, y: point.y + dyCm })),
                }
              : zone,
          ),
          plants: plan.plants.map((plant) =>
            plantsToMove.has(plant.id)
              ? { ...plant, xCm: plant.xCm + dxCm, yCm: plant.yCm + dyCm }
              : plant,
          ),
        };
      }),
    deleteZone: (zoneId) =>
      commit((plan) => ({
        ...plan,
        zones: plan.zones.filter((zone) => zone.id !== zoneId),
      })),
    deleteItems: (zoneIds, plantIds) =>
      commit((plan) => {
        if (zoneIds.length === 0 && plantIds.length === 0) {
          return plan;
        }

        const zonesToDelete = new Set(zoneIds);
        const plantsToDelete = new Set(plantIds);

        return {
          ...plan,
          zones: plan.zones.filter((zone) => !zonesToDelete.has(zone.id)),
          plants: plan.plants.filter((plant) => !plantsToDelete.has(plant.id)),
        };
      }),
    combineZones: (firstId, secondId) => {
      if (firstId === secondId) {
        return { ok: false, error: 'Select 2 different zones to combine' };
      }

      const currentZones = get().plan.zones;
      const first = currentZones.find((zone) => zone.id === firstId);
      const second = currentZones.find((zone) => zone.id === secondId);
      const staticError = zoneCombineStaticError(first, second, true);

      if (staticError || !first || !second) {
        return { ok: false, error: staticError ?? 'Zones could not be found' };
      }

      const result = combineZonePolygons(first, second);

      if (!result.ok) {
        return result;
      }

      const mergedZone: Zone = {
        id: createId('zone'),
        kind: first.kind,
        points: result.points,
        smooth: false,
      };

      commit((plan) => ({
        ...plan,
        zones: plan.zones
          .map((zone) => (zone.id === firstId ? mergedZone : zone))
          .filter((zone) => zone.id !== secondId),
      }));

      return { ok: true, zoneId: mergedZone.id };
    },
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
    updatePlantsForSpecies: (speciesId, size, onlyMatchingSize) => {
      const targetIds = new Set(
        get()
          .plan.plants.filter(
            (plant) =>
              plant.speciesId === speciesId &&
              (!onlyMatchingSize ||
                (Math.abs(plant.radiusCm - onlyMatchingSize.radiusCm) < 1e-6 &&
                  Math.abs(plant.heightCm - onlyMatchingSize.heightCm) < 1e-6)),
          )
          .map((plant) => plant.id),
      );

      if (targetIds.size === 0) {
        return 0;
      }

      commit((plan) => ({
        ...plan,
        plants: plan.plants.map((plant) =>
          targetIds.has(plant.id)
            ? { ...plant, radiusCm: size.radiusCm, heightCm: size.heightCm }
            : plant,
        ),
      }));

      return targetIds.size;
    },
    deletePlant: (plantId) =>
      commit((plan) => ({
        ...plan,
        plants: plan.plants.filter((plant) => plant.id !== plantId),
      })),
    addMeasurement: (measurement) =>
      commit((plan) => ({
        ...plan,
        measurements: [...(plan.measurements ?? []), measurement],
      })),
    updateMeasurement: (measurementId, patch) =>
      commit((plan) => {
        const measurements = (plan.measurements ?? []).map((item) => {
          if (item.id !== measurementId) {
            return item;
          }

          const next = { ...item, ...patch };
          if (
            next.a.x === item.a.x
            && next.a.y === item.a.y
            && next.b.x === item.b.x
            && next.b.y === item.b.y
          ) {
            return item;
          }

          return next;
        });

        if (measurements.every((item, index) => item === (plan.measurements ?? [])[index])) {
          return plan;
        }

        return { ...plan, measurements };
      }),
    deleteMeasurement: (measurementId) =>
      commit((plan) => ({
        ...plan,
        measurements: (plan.measurements ?? []).filter((item) => item.id !== measurementId),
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
