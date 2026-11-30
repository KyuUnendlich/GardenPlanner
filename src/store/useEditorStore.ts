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

type EditorClipboard =
  | { kind: 'plant'; plant: PlantInstance }
  | { kind: 'zone'; zone: Zone };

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
  selectedZoneId: string | null;
  selectedPlantId: string | null;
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
  selectedZoneId: null,
  selectedPlantId: null,
  selectedSpeciesId: null,
  draftPoints: [],
  clipboard: null,
  pasteCount: 0,
  setViewMode: (viewMode) =>
    set((state) => ({
      viewMode,
      draftPoints: viewMode === '3d' ? [] : state.draftPoints,
      tool: viewMode === '3d' ? 'select' : state.tool,
    })),
  setPlantDisplayMode: (plantDisplayMode) => set({ plantDisplayMode }),
  setTool: (tool) =>
    set((state) => {
      const nextTool = !state.zoneEditingEnabled && isZoneTool(tool) ? state.tool : tool;

      return {
        tool: nextTool,
        draftPoints: [],
        selectedZoneId: nextTool === 'select' ? state.selectedZoneId : null,
        selectedPlantId: nextTool === 'select' ? state.selectedPlantId : null,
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
      selectedZoneId: enabled ? state.selectedZoneId : null,
      tool: enabled ? state.tool : isZoneTool(state.tool) ? 'select' : state.tool,
      draftPoints: enabled ? state.draftPoints : [],
    })),
  setSelectedHalfMonth: (selectedHalfMonth) => set({ selectedHalfMonth }),
  setSelectedZoneId: (selectedZoneId) => {
    if (selectedZoneId && !get().zoneEditingEnabled) {
      return;
    }

    set((state) => ({
      selectedZoneId,
      selectedPlantId: selectedZoneId ? null : state.selectedPlantId,
    }));
  },
  setSelectedPlantId: (selectedPlantId) =>
    set((state) => ({
      selectedPlantId,
      selectedZoneId: selectedPlantId ? null : state.selectedZoneId,
    })),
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
      selectedZoneId: zone.id,
      selectedPlantId: null,
    });
  },
  cancelDraft: () => set({ draftPoints: [] }),
  copySelection: () => {
    const { selectedPlantId, selectedZoneId, zoneEditingEnabled } = get();
    const plan = useGardenStore.getState().plan;
    const plant = plan.plants.find((entry) => entry.id === selectedPlantId);

    if (plant) {
      set({
        clipboard: { kind: 'plant', plant: { ...plant } },
        pasteCount: 0,
      });
      return;
    }

    const zone = zoneEditingEnabled
      ? plan.zones.find((entry) => entry.id === selectedZoneId)
      : null;

    if (zone) {
      set({
        clipboard: {
          kind: 'zone',
          zone: {
            ...zone,
            points: zone.points.map((point) => ({ ...point })),
          },
        },
        pasteCount: 0,
      });
    }
  },
  pasteClipboard: () => {
    const { clipboard, pasteCount, gridSizeCm, zoneEditingEnabled } = get();

    if (!clipboard || (clipboard.kind === 'zone' && !zoneEditingEnabled)) {
      return;
    }

    const offset = (pasteCount + 1) * Math.max(10, gridSizeCm);

    if (clipboard.kind === 'plant') {
      const plant: PlantInstance = {
        ...clipboard.plant,
        id: createId('plant-instance'),
        xCm: clipboard.plant.xCm + offset,
        yCm: clipboard.plant.yCm + offset,
      };

      useGardenStore.getState().addPlant(plant);
      set({
        pasteCount: pasteCount + 1,
        tool: 'select',
        selectedPlantId: plant.id,
        selectedZoneId: null,
      });
      return;
    }

    const zone: Zone = {
      ...clipboard.zone,
      id: createId('zone'),
      points: clipboard.zone.points.map((point) => ({
        x: point.x + offset,
        y: point.y + offset,
      })),
    };

    useGardenStore.getState().addZone(zone);
    set({
      pasteCount: pasteCount + 1,
      tool: 'select',
      selectedZoneId: zone.id,
      selectedPlantId: null,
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
