import { create } from 'zustand';
import { createId } from '../lib/id';
import type { DrawingTool, Point, Zone, ZoneKind } from '../types/garden';
import { useGardenStore } from './useGardenStore';

type EditorState = {
  tool: DrawingTool;
  zoneKind: ZoneKind;
  gridSizeCm: number;
  showGrid: boolean;
  snapToGrid: boolean;
  showPlantNames: boolean;
  selectedHalfMonth: number | null;
  selectedZoneId: string | null;
  selectedPlantId: string | null;
  selectedSpeciesId: string | null;
  draftPoints: Point[];
  setTool: (tool: DrawingTool) => void;
  setZoneKind: (zoneKind: ZoneKind) => void;
  setGridSizeCm: (gridSizeCm: number) => void;
  setShowGrid: (showGrid: boolean) => void;
  setSnapToGrid: (snapToGrid: boolean) => void;
  setShowPlantNames: (showPlantNames: boolean) => void;
  setSelectedHalfMonth: (halfMonth: number | null) => void;
  setSelectedZoneId: (zoneId: string | null) => void;
  setSelectedPlantId: (plantId: string | null) => void;
  setSelectedSpeciesId: (speciesId: string | null) => void;
  addDraftPoint: (point: Point) => void;
  finishDraft: () => void;
  cancelDraft: () => void;
};

export const useEditorStore = create<EditorState>((set, get) => ({
  tool: 'select',
  zoneKind: 'grass',
  gridSizeCm: 50,
  showGrid: true,
  snapToGrid: true,
  showPlantNames: true,
  selectedHalfMonth: null,
  selectedZoneId: null,
  selectedPlantId: null,
  selectedSpeciesId: null,
  draftPoints: [],
  setTool: (tool) =>
    set((state) => ({
      tool,
      draftPoints: [],
      selectedZoneId: tool === 'select' ? state.selectedZoneId : null,
      selectedPlantId: tool === 'select' ? state.selectedPlantId : null,
    })),
  setZoneKind: (zoneKind) => set({ zoneKind }),
  setGridSizeCm: (gridSizeCm) => set({ gridSizeCm }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  setShowPlantNames: (showPlantNames) => set({ showPlantNames }),
  setSelectedHalfMonth: (selectedHalfMonth) => set({ selectedHalfMonth }),
  setSelectedZoneId: (selectedZoneId) =>
    set((state) => ({
      selectedZoneId,
      selectedPlantId: selectedZoneId ? null : state.selectedPlantId,
    })),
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
    const { draftPoints, tool, zoneKind } = get();

    if (draftPoints.length < 3) {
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
}));
