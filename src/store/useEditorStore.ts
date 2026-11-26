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
  selectedZoneId: string | null;
  draftPoints: Point[];
  setTool: (tool: DrawingTool) => void;
  setZoneKind: (zoneKind: ZoneKind) => void;
  setGridSizeCm: (gridSizeCm: number) => void;
  setShowGrid: (showGrid: boolean) => void;
  setSnapToGrid: (snapToGrid: boolean) => void;
  setSelectedZoneId: (zoneId: string | null) => void;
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
  selectedZoneId: null,
  draftPoints: [],
  setTool: (tool) => set({ tool, draftPoints: [] }),
  setZoneKind: (zoneKind) => set({ zoneKind }),
  setGridSizeCm: (gridSizeCm) => set({ gridSizeCm }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  setSelectedZoneId: (selectedZoneId) => set({ selectedZoneId }),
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
    });
  },
  cancelDraft: () => set({ draftPoints: [] }),
}));
