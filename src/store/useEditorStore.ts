import { create } from 'zustand';
import type { StateCreator } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createId } from '../lib/id';
import type {
  DrawingTool,
  PlantDisplayMode,
  PlantInstance,
  Point,
  ViewMode,
  Zone,
  ZoneKind,
} from '../types/garden';
import { useGardenStore } from './useGardenStore';

type EditorClipboard = {
  plants: PlantInstance[];
  zones: Zone[];
};

function isZoneTool(tool: DrawingTool): boolean {
  return tool === 'rectangle' || tool === 'polygon' || tool === 'spline';
}

type EditorState = {
  viewMode: ViewMode;
  plantDisplayMode: PlantDisplayMode;
  tool: DrawingTool;
  zoneKind: ZoneKind;
  gridSizeCm: number;
  gridOpacity: number;
  showGrid: boolean;
  snapToGrid: boolean;
  showPlantNames: boolean;
  zoneEditingEnabled: boolean;
  selectedHalfMonth: number | null;
  selectedZoneIds: string[];
  selectedPlantIds: string[];
  selectedSpeciesId: string | null;
  draftPoints: Point[];
  clipboard: EditorClipboard | null;
  pasteCount: number;
  setViewMode: (viewMode: ViewMode) => void;
  setPlantDisplayMode: (plantDisplayMode: PlantDisplayMode) => void;
  setTool: (tool: DrawingTool) => void;
  setZoneKind: (zoneKind: ZoneKind) => void;
  setGridSizeCm: (gridSizeCm: number) => void;
  setGridOpacity: (gridOpacity: number) => void;
  setShowGrid: (showGrid: boolean) => void;
  setSnapToGrid: (snapToGrid: boolean) => void;
  setShowPlantNames: (showPlantNames: boolean) => void;
  setZoneEditingEnabled: (enabled: boolean) => void;
  setSelectedHalfMonth: (halfMonth: number | null) => void;
  setSelectedZoneId: (zoneId: string | null) => void;
  setSelectedPlantId: (plantId: string | null) => void;
  setSelectedZoneIds: (zoneIds: string[]) => void;
  setSelectedPlantIds: (plantIds: string[]) => void;
  setSelection: (zoneIds: string[], plantIds: string[]) => void;
  toggleZoneSelection: (zoneId: string) => void;
  togglePlantSelection: (plantId: string) => void;
  clearSelection: () => void;
  setSelectedSpeciesId: (speciesId: string | null) => void;
  addDraftPoint: (point: Point) => void;
  finishDraft: () => void;
  cancelDraft: () => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
};

type EditorPreferences = Pick<
  EditorState,
  | 'viewMode'
  | 'plantDisplayMode'
  | 'gridSizeCm'
  | 'gridOpacity'
  | 'showGrid'
  | 'snapToGrid'
  | 'showPlantNames'
  | 'zoneEditingEnabled'
  | 'selectedHalfMonth'
>;

const createEditorState: StateCreator<EditorState, [], []> = (set, get) => ({
  viewMode: '2d',
  plantDisplayMode: 'shapes',
  tool: 'select',
  zoneKind: 'grass',
  gridSizeCm: 50,
  gridOpacity: 1,
  showGrid: true,
  snapToGrid: true,
  showPlantNames: true,
  zoneEditingEnabled: true,
  selectedHalfMonth: null,
  selectedZoneIds: [],
  selectedPlantIds: [],
  selectedSpeciesId: null,
  draftPoints: [],
  clipboard: null,
  pasteCount: 0,
  setViewMode: (viewMode) =>
    set((state) => ({
      viewMode,
      draftPoints: viewMode === '3d' ? [] : state.draftPoints,
      tool: viewMode === '3d' ? 'select' : state.tool,
      selectedZoneIds: viewMode === '3d' ? [] : state.selectedZoneIds,
      selectedPlantIds: viewMode === '3d' ? [] : state.selectedPlantIds,
    })),
  setPlantDisplayMode: (plantDisplayMode) => set({ plantDisplayMode }),
  setTool: (tool) =>
    set((state) => {
      const nextTool = !state.zoneEditingEnabled && isZoneTool(tool) ? state.tool : tool;

      return {
        tool: nextTool,
        draftPoints: [],
        selectedZoneIds: nextTool === 'select' ? state.selectedZoneIds : [],
        selectedPlantIds: nextTool === 'select' ? state.selectedPlantIds : [],
      };
    }),
  setZoneKind: (zoneKind) => set({ zoneKind }),
  setGridSizeCm: (gridSizeCm) => set({ gridSizeCm }),
  setGridOpacity: (gridOpacity) => set({ gridOpacity: Math.max(0, Math.min(2, gridOpacity)) }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  setShowPlantNames: (showPlantNames) => set({ showPlantNames }),
  setZoneEditingEnabled: (enabled) =>
    set((state) => ({
      zoneEditingEnabled: enabled,
      selectedZoneIds: enabled ? state.selectedZoneIds : [],
      tool: enabled ? state.tool : isZoneTool(state.tool) ? 'select' : state.tool,
      draftPoints: enabled ? state.draftPoints : [],
    })),
  setSelectedHalfMonth: (selectedHalfMonth) => set({ selectedHalfMonth }),
  setSelectedZoneId: (selectedZoneId) => {
    if (selectedZoneId && !get().zoneEditingEnabled) {
      return;
    }

    set((state) => ({
      selectedZoneIds: selectedZoneId ? [selectedZoneId] : [],
      selectedPlantIds: selectedZoneId ? [] : state.selectedPlantIds,
    }));
  },
  setSelectedPlantId: (selectedPlantId) =>
    set((state) => ({
      selectedPlantIds: selectedPlantId ? [selectedPlantId] : [],
      selectedZoneIds: selectedPlantId ? [] : state.selectedZoneIds,
    })),
  setSelectedZoneIds: (selectedZoneIds) => {
    if (!get().zoneEditingEnabled) {
      set({ selectedZoneIds: [] });
      return;
    }

    set((state) => ({
      selectedZoneIds: Array.from(new Set(selectedZoneIds)),
      selectedPlantIds: selectedZoneIds.length === 0 ? [] : state.selectedPlantIds,
    }));
  },
  setSelectedPlantIds: (selectedPlantIds) =>
    set((state) => ({
      selectedPlantIds: Array.from(new Set(selectedPlantIds)),
      selectedZoneIds: selectedPlantIds.length === 0 ? [] : state.selectedZoneIds,
    })),
  setSelection: (zoneIds, plantIds) =>
    set((state) => ({
      selectedZoneIds: state.zoneEditingEnabled ? Array.from(new Set(zoneIds)) : [],
      selectedPlantIds: Array.from(new Set(plantIds)),
    })),
  toggleZoneSelection: (zoneId) => {
    if (!get().zoneEditingEnabled) {
      return;
    }

    set((state) => {
      const exists = state.selectedZoneIds.includes(zoneId);

      return {
        selectedZoneIds: exists
          ? state.selectedZoneIds.filter((id) => id !== zoneId)
          : [...state.selectedZoneIds, zoneId],
      };
    });
  },
  togglePlantSelection: (plantId) =>
    set((state) => {
      const exists = state.selectedPlantIds.includes(plantId);

      return {
        selectedPlantIds: exists
          ? state.selectedPlantIds.filter((id) => id !== plantId)
          : [...state.selectedPlantIds, plantId],
      };
    }),
  clearSelection: () => set({ selectedZoneIds: [], selectedPlantIds: [] }),
  setSelectedSpeciesId: (selectedSpeciesId) => set({ selectedSpeciesId }),
  addDraftPoint: (point) =>
    set((state) => ({
      draftPoints: [...state.draftPoints, point],
    })),
  finishDraft: () => {
    const { draftPoints, tool, zoneKind, zoneEditingEnabled } = get();

    if (!zoneEditingEnabled || draftPoints.length < 3) {
      return;
    }

    const zone: Zone = {
      id: createId('zone'),
      kind: zoneKind,
      points: draftPoints,
      smooth: tool === 'spline',
    };

    useGardenStore.getState().addZone(zone);
    set({
      draftPoints: [],
      tool: 'select',
      selectedZoneIds: [zone.id],
      selectedPlantIds: [],
    });
  },
  cancelDraft: () => set({ draftPoints: [] }),
  copySelection: () => {
    const { selectedPlantIds, selectedZoneIds, zoneEditingEnabled } = get();
    const plan = useGardenStore.getState().plan;
    const plants = plan.plants
      .filter((entry) => selectedPlantIds.includes(entry.id))
      .map((plant) => ({ ...plant }));
    const zones = zoneEditingEnabled
      ? plan.zones
          .filter((entry) => selectedZoneIds.includes(entry.id))
          .map((zone) => ({
            ...zone,
            points: zone.points.map((point) => ({ ...point })),
          }))
      : [];

    if (plants.length === 0 && zones.length === 0) {
      return;
    }

    set({
      clipboard: { plants, zones },
      pasteCount: 0,
    });
  },
  pasteClipboard: () => {
    const { clipboard, pasteCount, gridSizeCm, zoneEditingEnabled } = get();

    if (!clipboard) {
      return;
    }

    const offset = (pasteCount + 1) * Math.max(10, gridSizeCm);
    const zones: Zone[] = zoneEditingEnabled
      ? clipboard.zones.map((zone) => ({
          ...zone,
          id: createId('zone'),
          points: zone.points.map((point) => ({
            x: point.x + offset,
            y: point.y + offset,
          })),
        }))
      : [];
    const plants: PlantInstance[] = clipboard.plants.map((plant) => ({
      ...plant,
      id: createId('plant-instance'),
      xCm: plant.xCm + offset,
      yCm: plant.yCm + offset,
    }));

    if (zones.length === 0 && plants.length === 0) {
      return;
    }

    useGardenStore.getState().addItems(zones, plants);
    set({
      pasteCount: pasteCount + 1,
      tool: 'select',
      selectedZoneIds: zones.map((zone) => zone.id),
      selectedPlantIds: plants.map((plant) => plant.id),
    });
  },
  duplicateSelection: () => {
    get().copySelection();
    get().pasteClipboard();
  },
});

export const useEditorStore = create<EditorState>()(
  persist<EditorState, [], [], EditorPreferences>(createEditorState, {
    name: 'garden-planner.editor-preferences',
    storage: createJSONStorage(() => localStorage),
    partialize: (state) => ({
      viewMode: state.viewMode,
      plantDisplayMode: state.plantDisplayMode,
      gridSizeCm: state.gridSizeCm,
      gridOpacity: state.gridOpacity,
      showGrid: state.showGrid,
      snapToGrid: state.snapToGrid,
      showPlantNames: state.showPlantNames,
      zoneEditingEnabled: state.zoneEditingEnabled,
      selectedHalfMonth: state.selectedHalfMonth,
    }),
  }),
);
