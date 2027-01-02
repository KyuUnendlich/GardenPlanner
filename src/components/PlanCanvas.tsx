import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Konva } from 'konva/lib/Global';
import type { KonvaEventObject, Node as KonvaNode } from 'konva/lib/Node';
import type { Stage as KonvaStage } from 'konva/lib/Stage';
import { Circle, Label, Layer, Line, Rect, Stage, Tag, Text } from 'react-konva';
import { approximateCoverageM2, getBloomingPlants, halfMonthLabel } from '../lib/bloom';
import { createId } from '../lib/id';
import { sortZonesByPriority } from '../lib/zonePriority';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantInstance, Point, ZoneKind } from '../types/garden';

Konva.dragButtons = [0];

const zoneColors: Record<ZoneKind, string> = {
  grass: '#aeca8c',
  flowerbed: '#aa7e5c',
  path: '#d4cfc2',
  soil: '#81644f',
  water: '#86b4c9',
  paved: '#b8b7b1',
  inaccessible: '#8f9391',
};

const PLAN_BACKGROUND_COLOR = '#f6f3e8';

function blendHexOverBackground(hex: string, alpha: number, background: string): string {
  const channels = (value: string) => {
    const clean = value.replace('#', '');
    return [0, 2, 4].map((index) => Number.parseInt(clean.slice(index, index + 2), 16));
  };
  const foreground = channels(hex);
  const backdrop = channels(background);
  const mixed = foreground.map((channel, index) =>
    Math.round(channel * alpha + backdrop[index] * (1 - alpha)).toString(16).padStart(2, '0'),
  );
  return `#${mixed.join('')}`;
}

function buildZoneFillMap(alpha: number): Record<ZoneKind, string> {
  return Object.fromEntries(
    (Object.keys(zoneColors) as ZoneKind[]).map((kind) => [
      kind,
      blendHexOverBackground(zoneColors[kind], alpha, PLAN_BACKGROUND_COLOR),
    ]),
  ) as Record<ZoneKind, string>;
}

const zoneSurfaceFills = buildZoneFillMap(0.78);
const selectedZoneSurfaceFills = buildZoneFillMap(0.95);

const zoneKindLabels: Record<ZoneKind, string> = {
  grass: 'Grass / lawn',
  flowerbed: 'Flower bed',
  path: 'Path',
  soil: 'Soil',
  water: 'Water',
  paved: 'Paved',
  inaccessible: 'Inaccessible',
};

type OverlayLabel = {
  id: string;
  x: number;
  y: number;
  text: string;
  active?: boolean;
  alignRight?: boolean;
  tone?: 'green' | 'blue';
};

type InfoRow = {
  label: string;
  value: string;
};

function getPlantLabelColor(color: string): string {
  const raw = color.replace('#', '');
  const hex = raw.length === 3
    ? raw.split('').map((character) => character + character).join('')
    : raw;

  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return '#172717';
  }

  const channels = [0, 2, 4].map((index) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;

  return luminance < 0.35 ? '#ffffff' : '#172717';
}

function darkenHex(color: string, amount: number): string {
  const hex = color.replace('#', '');

  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return color;
  }

  const channels = [0, 2, 4].map((index) => {
    const value = Math.round(Number.parseInt(hex.slice(index, index + 2), 16) * (1 - amount));
    return Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0');
  });

  return `#${channels.join('')}`;
}

function getGridStroke(color: string, opacity: number): string {
  return opacity <= 1 ? color : darkenHex(color, Math.min(0.5, (opacity - 1) * 0.5));
}

function getOverlayGridStroke(color: string, opacity: number): string {
  return darkenHex(color, opacity <= 1 ? 0.25 : 0.25 + Math.min(0.35, (opacity - 1) * 0.7));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatCm(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function formatMeasurementLabel(lengthCm: number): string {
  return lengthCm >= 100
    ? `${(lengthCm / 100).toFixed(2)} m (${formatCm(lengthCm)} cm)`
    : `${formatCm(lengthCm)} cm`;
}

function formatSignedCm(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${formatCm(rounded)} cm`;
}

function segmentLengthCm(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function segmentAngleDeg(a: Point, b: Point): number {
  const deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function polygonAreaM2(points: Point[]): number {
  if (points.length < 3) {
    return 0;
  }

  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }

  return Math.abs(sum) / 20000;
}

function centroid(points: Point[]): Point {
  if (points.length === 0) {
    return { x: 0, y: 0 };
  }

  const sum = points.reduce(
    (acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }),
    { x: 0, y: 0 },
  );

  return { x: sum.x / points.length, y: sum.y / points.length };
}

function isPointInPolygon(point: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i];
    const pj = polygon[j];
    const intersects = pi.y > point.y !== pj.y > point.y
      && point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y) + pi.x;

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return Boolean(
    target instanceof HTMLInputElement
      || target instanceof HTMLSelectElement
      || target instanceof HTMLTextAreaElement
      || (target instanceof HTMLElement && target.isContentEditable)
      || document.querySelector('.modal-backdrop'),
  );
}

type PlanCanvasProps = {
  zoom: number;
  onZoomChange: (value: number) => void;
  onCursorChange?: (point: Point | null) => void;
  fitViewRequest: number;
};

export default function PlanCanvas({
  zoom,
  onZoomChange,
  onCursorChange,
  fitViewRequest,
}: PlanCanvasProps) {
  const plan = useGardenStore((state) => state.plan);
  const addZone = useGardenStore((state) => state.addZone);
  const updateZonePoint = useGardenStore((state) => state.updateZonePoint);
  const moveItems = useGardenStore((state) => state.moveItems);
  const deleteItems = useGardenStore((state) => state.deleteItems);
  const addPlant = useGardenStore((state) => state.addPlant);
  const updatePlant = useGardenStore((state) => state.updatePlant);
  const addMeasurement = useGardenStore((state) => state.addMeasurement);
  const updateMeasurement = useGardenStore((state) => state.updateMeasurement);
  const deleteMeasurement = useGardenStore((state) => state.deleteMeasurement);
  const undo = useGardenStore((state) => state.undo);
  const redo = useGardenStore((state) => state.redo);

  const species = usePlantStore((state) => state.species);

  const tool = useEditorStore((state) => state.tool);
  const zoneKind = useEditorStore((state) => state.zoneKind);
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);
  const gridOpacity = useEditorStore((state) => state.gridOpacity);
  const showGrid = useEditorStore((state) => state.showGrid);
  const snapToGrid = useEditorStore((state) => state.snapToGrid);
  const showPlantNames = useEditorStore((state) => state.showPlantNames);
  const zoneEditingEnabled = useEditorStore((state) => state.zoneEditingEnabled);
  const selectedHalfMonth = useEditorStore((state) => state.selectedHalfMonth);
  const selectedZoneIds = useEditorStore((state) => state.selectedZoneIds);
  const selectedPlantIds = useEditorStore((state) => state.selectedPlantIds);
  const selectedSpeciesId = useEditorStore((state) => state.selectedSpeciesId);
  const draftPoints = useEditorStore((state) => state.draftPoints);
  const addDraftPoint = useEditorStore((state) => state.addDraftPoint);
  const finishDraft = useEditorStore((state) => state.finishDraft);
  const cancelDraft = useEditorStore((state) => state.cancelDraft);
  const selectedMeasurementId = useEditorStore((state) => state.selectedMeasurementId);
  const setSelectedMeasurementId = useEditorStore((state) => state.setSelectedMeasurementId);
  const copySelection = useEditorStore((state) => state.copySelection);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const duplicateSelection = useEditorStore((state) => state.duplicateSelection);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);
  const clearSelection = useEditorStore((state) => state.clearSelection);
  const setSelectedSpeciesId = useEditorStore((state) => state.setSelectedSpeciesId);
  const setTool = useEditorStore((state) => state.setTool);
  const markZoneCreated = useEditorStore((state) => state.markZoneCreated);

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 900, height: 650 });
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);
  const [rectangleStart, setRectangleStart] = useState<Point | null>(null);
  const [measureStart, setMeasureStart] = useState<Point | null>(null);
  const [measurementEndpointDrag, setMeasurementEndpointDrag] = useState<{
    measurementId: string;
    end: 'a' | 'b';
    point: Point;
  } | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panStart, setPanStart] = useState<{
    pointerX: number;
    pointerY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [groupDrag, setGroupDrag] = useState<{ dx: number; dy: number } | null>(null);
  const [plantRadiusPreview, setPlantRadiusPreview] = useState<{
    plantId: string;
    radiusCm: number;
  } | null>(null);
  const [zonePointPreview, setZonePointPreview] = useState<{
    zoneId: string;
    pointIndex: number;
    points: Point[];
  } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const renderZones = useMemo(() => {
    const selectedSet = new Set(zoneEditingEnabled ? selectedZoneIds : []);
    const sorted = sortZonesByPriority(plan.zones);

    return [
      ...sorted.filter((zone) => !selectedSet.has(zone.id)),
      ...sorted.filter((zone) => selectedSet.has(zone.id)),
    ];
  }, [plan.zones, selectedZoneIds, zoneEditingEnabled]);

  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const vertexDragNodeRef = useRef<KonvaNode | null>(null);
  const cancelZonePointDragRef = useRef(false);
  const measurementHandleDragRef = useRef<{
    measurementId: string;
    end: 'a' | 'b';
    node: KonvaNode;
    original: Point;
  } | null>(null);
  const cancelMeasurementHandleDragRef = useRef(false);
  const suppressClickRef = useRef(false);
  const spaceRef = useRef(false);
  const panStartRef = useRef(panStart);
  const marqueeRef = useRef(marquee);
  const lastFitViewRequestRef = useRef(fitViewRequest);

  panStartRef.current = panStart;
  marqueeRef.current = marquee;

  useEffect(() => {
    if (tool !== 'measure') {
      setMeasureStart(null);
    }
  }, [tool]);

  useEffect(() => {
    const element = containerRef.current;

    if (!element) {
      return;
    }

    const updateViewport = () => {
      setViewport({ width: element.clientWidth, height: element.clientHeight });
    };

    updateViewport();

    const observer = new ResizeObserver(updateViewport);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  const fitPxPerCm = Math.max(
    0.001,
    Math.min(
      Math.max(1, viewport.width) / plan.widthCm,
      Math.max(1, viewport.height) / plan.heightCm,
    ),
  );
  const pxPerCm = fitPxPerCm * zoom;
  const widthPx = plan.widthCm * pxPerCm;
  const heightPx = plan.heightCm * pxPerCm;

  function getBaseOrigin(nextZoom: number) {
    const nextPxPerCm = fitPxPerCm * nextZoom;

    return {
      x: (viewport.width - plan.widthCm * nextPxPerCm) / 2,
      y: (viewport.height - plan.heightCm * nextPxPerCm) / 2,
    };
  }

  const baseOrigin = getBaseOrigin(zoom);
  const origin = {
    x: baseOrigin.x + pan.x,
    y: baseOrigin.y + pan.y,
  };

  useEffect(() => {
    if (fitViewRequest === lastFitViewRequestRef.current) {
      return;
    }

    lastFitViewRequestRef.current = fitViewRequest;
    const marginPx = 56;
    const availableWidth = Math.max(80, viewport.width - marginPx * 2);
    const availableHeight = Math.max(80, viewport.height - marginPx * 2);
    const nextZoom = Math.max(
      0.4,
      Math.min(
        3,
        Number(
          Math.min(
            availableWidth / (plan.widthCm * fitPxPerCm),
            availableHeight / (plan.heightCm * fitPxPerCm),
          ).toFixed(2),
        ),
      ),
    );

    setPan({ x: 0, y: 0 });
    onZoomChange(nextZoom);
  }, [fitViewRequest, viewport.width, viewport.height, plan.widthCm, plan.heightCm, fitPxPerCm, onZoomChange]);

  const gridXs = useMemo(() => {
    const values: number[] = [];

    for (let x = 0; x <= plan.widthCm; x += gridSizeCm) {
      values.push(x);
    }

    return values;
  }, [plan.widthCm, gridSizeCm]);

  const gridYs = useMemo(() => {
    const values: number[] = [];

    for (let y = 0; y <= plan.heightCm; y += gridSizeCm) {
      values.push(y);
    }

    return values;
  }, [plan.heightCm, gridSizeCm]);

  function toPixels(points: Point[]): number[] {
    return points.flatMap((point) => [point.x * pxPerCm, point.y * pxPerCm]);
  }

  function snap(point: Point): Point {
    if (!snapToGrid || gridSizeCm <= 0) {
      return point;
    }

    return {
      x: Math.round(point.x / gridSizeCm) * gridSizeCm,
      y: Math.round(point.y / gridSizeCm) * gridSizeCm,
    };
  }

  function clampPoint(point: Point): Point {
    return {
      x: Math.max(0, Math.min(plan.widthCm, point.x)),
      y: Math.max(0, Math.min(plan.heightCm, point.y)),
    };
  }

  function getRawPointerCm(stage: KonvaStage | null, viewOrigin = origin, viewPxPerCm = pxPerCm): Point | null {
    const pointer = stage?.getPointerPosition();

    if (!pointer) {
      return null;
    }

    return {
      x: (pointer.x - viewOrigin.x) / viewPxPerCm,
      y: (pointer.y - viewOrigin.y) / viewPxPerCm,
    };
  }

  function getSnappedPointerCm(
    stage: KonvaStage | null,
    viewOrigin = origin,
    viewPxPerCm = pxPerCm,
  ): Point {
    const raw = getRawPointerCm(stage, viewOrigin, viewPxPerCm) ?? { x: 0, y: 0 };
    return snap(clampPoint(raw));
  }

  function getValidSelectionIds() {
    const state = useEditorStore.getState();
    const zIds = zoneEditingEnabled
      ? state.selectedZoneIds.filter((id) => plan.zones.some((zone) => zone.id === id))
      : [];
    const pIds = state.selectedPlantIds.filter((id) =>
      plan.plants.some((plant) => plant.id === id),
    );

    return { zIds, pIds };
  }

  function computeGroupDeltaCm(
    rawDxCm: number,
    rawDyCm: number,
    zoneIds: string[],
    plantIds: string[],
  ): Point {
    const snapped = snap({ x: rawDxCm, y: rawDyCm });
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const zone of plan.zones) {
      if (!zoneIds.includes(zone.id)) {
        continue;
      }

      for (const point of zone.points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }

    for (const plant of plan.plants) {
      if (!plantIds.includes(plant.id)) {
        continue;
      }

      minX = Math.min(minX, plant.xCm);
      minY = Math.min(minY, plant.yCm);
      maxX = Math.max(maxX, plant.xCm);
      maxY = Math.max(maxY, plant.yCm);
    }

    let dx = snapped.x;
    let dy = snapped.y;

    if (Number.isFinite(minX)) {
      const lowerX = -minX;
      const upperX = plan.widthCm - maxX;
      const lowerY = -minY;
      const upperY = plan.heightCm - maxY;
      dx = lowerX <= upperX ? Math.max(lowerX, Math.min(upperX, dx)) : 0;
      dy = lowerY <= upperY ? Math.max(lowerY, Math.min(upperY, dy)) : 0;
    }

    return { x: round2(dx), y: round2(dy) };
  }

  function applyMarqueeSelection(area: { start: Point; current: Point }, additive: boolean) {
    const currentPlan = useGardenStore.getState().plan;
    const minX = Math.min(area.start.x, area.current.x);
    const maxX = Math.max(area.start.x, area.current.x);
    const minY = Math.min(area.start.y, area.current.y);
    const maxY = Math.max(area.start.y, area.current.y);
    const widthPxMarquee = (maxX - minX) * pxPerCm;
    const heightPxMarquee = (maxY - minY) * pxPerCm;

    if (Math.hypot(widthPxMarquee, heightPxMarquee) <= 4) {
      return;
    }

    const inRect = (point: Point) =>
      point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
    const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    const editor = useEditorStore.getState();

    const hitZoneIds = editor.zoneEditingEnabled
      ? currentPlan.zones
          .filter(
            (zone) =>
              zone.points.some(inRect)
              || inRect(centroid(zone.points))
              || isPointInPolygon(center, zone.points),
          )
          .map((zone) => zone.id)
      : [];
    const hitPlantIds = currentPlan.plants
      .filter((plant) => inRect({ x: plant.xCm, y: plant.yCm }))
      .map((plant) => plant.id);

    if (additive) {
      editor.setSelection(
        Array.from(new Set([...editor.selectedZoneIds, ...hitZoneIds])),
        Array.from(new Set([...editor.selectedPlantIds, ...hitPlantIds])),
      );
    } else {
      editor.setSelection(hitZoneIds, hitPlantIds);
    }
  }

  function handleDeleteSelection() {
    const { zIds, pIds } = getValidSelectionIds();

    if (zIds.length === 0 && pIds.length === 0) {
      return;
    }

    deleteItems(zIds, pIds);
    clearSelection();
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        spaceRef.current = true;
        setSpaceDown(true);
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.code === 'Space') {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    }

    function handleBlur() {
      spaceRef.current = false;
      setSpaceDown(false);
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    function handleWindowMouseUp(event: MouseEvent) {
      if (panStartRef.current) {
        setPanStart(null);
      }

      if (marqueeRef.current) {
        applyMarqueeSelection(marqueeRef.current, event.shiftKey);
        setMarquee(null);
      }
    }

    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  });

  function deleteMeasurementById(id: string) {
    if ((plan.measurements ?? []).some((item) => item.id === id)) {
      deleteMeasurement(id);
    }
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) {
        return;
      }

      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (modifier && key === 'z') {
        event.preventDefault();

        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }

        return;
      }

      if (modifier && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }

      if (modifier && key === 'c') {
        event.preventDefault();
        copySelection();
        return;
      }

      if (modifier && key === 'v') {
        event.preventDefault();
        pasteClipboard();
        return;
      }

      if (modifier && key === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }

      if (event.key === 'Enter') {
        finishDraft();
      }

      if (event.key === 'Escape') {
        if (vertexDragNodeRef.current) {
          const node = vertexDragNodeRef.current;
          vertexDragNodeRef.current = null;
          cancelZonePointDragRef.current = true;
          node.stopDrag();
          cancelZonePointDragRef.current = false;
        }

        if (measurementHandleDragRef.current) {
          const node = measurementHandleDragRef.current.node;
          cancelMeasurementHandleDragRef.current = true;
          node.stopDrag();
          cancelMeasurementHandleDragRef.current = false;
        }

        setMeasurementEndpointDrag(null);
        cancelDraft();
        setRectangleStart(null);
        setMeasureStart(null);
        setSelectedMeasurementId(null);
        setGroupDrag(null);
        setMarquee(null);
        setPanStart(null);
        setPlantRadiusPreview(null);
        setZonePointPreview(null);

        setSelectedSpeciesId(null);
        setTool('select');
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();

        if (selectedMeasurementId) {
          deleteMeasurementById(selectedMeasurementId);
          setSelectedMeasurementId(null);
          return;
        }

        handleDeleteSelection();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    finishDraft,
    cancelDraft,
    copySelection,
    pasteClipboard,
    duplicateSelection,
    undo,
    redo,
    plan,
    zoneEditingEnabled,
    deleteItems,
    selectedPlantIds,
    selectedZoneIds,
    setSelectedSpeciesId,
    setTool,
    clearSelection,
    selectedMeasurementId,
    setSelectedMeasurementId,
    plan.measurements,
    deleteMeasurement,
  ]);

  function handleStageClick(event: KonvaEventObject<MouseEvent>) {
    const suppressed = suppressClickRef.current;
    suppressClickRef.current = false;

    if (event.evt.button !== 0 || suppressed) {
      return;
    }

    if (tool === 'plant') {
      if (selectedSpecies) {
        const point = getSnappedPointerCm(event.target.getStage());
        const plant: PlantInstance = {
          id: createId('plant-instance'),
          speciesId: selectedSpecies.id,
          xCm: point.x,
          yCm: point.y,
          radiusCm: Math.max(5, selectedSpecies.radiusCm),
          heightCm: Math.max(1, selectedSpecies.heightCm),
        };

        addPlant(plant);
        setSelectedPlantId(plant.id);
        setTool('select');
      }

      return;
    }

    if (tool === 'polygon' || tool === 'spline') {
      if (zoneEditingEnabled) {
        addDraftPoint(getSnappedPointerCm(event.target.getStage()));
      }

      return;
    }

    if (tool === 'select' && event.target === event.target.getStage()) {
      if (!event.evt.shiftKey) {
        clearSelection();
      }
    }
  }

  function handleStageMouseDown(event: KonvaEventObject<MouseEvent>) {
    const stage = event.target.getStage();
    const pointer = stage?.getPointerPosition();

    suppressClickRef.current = false;
    if (pointer) {
      pointerDownRef.current = { x: pointer.x, y: pointer.y };
    }

    const wantsPan = event.evt.button === 1
      || (event.evt.button === 0 && (spaceDown || spaceRef.current));

    if (wantsPan) {
      event.evt.preventDefault();
      event.cancelBubble = true;

      if (pointer) {
        setPanStart({
          pointerX: pointer.x,
          pointerY: pointer.y,
          originX: pan.x,
          originY: pan.y,
        });
      }

      return;
    }

    if (event.evt.button !== 0) {
      return;
    }

    if (tool === 'measure') {
      const targetName = event.target.name();

      if (targetName === 'measurement-line' || targetName === 'measurement-handle') {
        return;
      }

      setMeasureStart(getSnappedPointerCm(stage));
      return;
    }

    if (tool === 'rectangle') {
      if (zoneEditingEnabled) {
        setRectangleStart(getSnappedPointerCm(stage));
      }

      return;
    }

    if (tool === 'select' && event.target === stage) {
      const point = getRawPointerCm(stage);

      if (point) {
        setMarquee({ start: point, current: point });
      }
    }
  }

  function handleStageMouseMove(event: KonvaEventObject<MouseEvent>) {
    const stage = event.target.getStage();
    const pointer = stage?.getPointerPosition();

    if (pointer && pointerDownRef.current) {
      const moved = Math.hypot(
        pointer.x - pointerDownRef.current.x,
        pointer.y - pointerDownRef.current.y,
      );

      if (moved > 4) {
        suppressClickRef.current = true;
      }
    }

    if (panStart && pointer) {
      const nextPan = {
        x: panStart.originX + pointer.x - panStart.pointerX,
        y: panStart.originY + pointer.y - panStart.pointerY,
      };

      setPan(nextPan);
      const nextOrigin = { x: baseOrigin.x + nextPan.x, y: baseOrigin.y + nextPan.y };
      const nextPoint = getSnappedPointerCm(stage, nextOrigin);
      setHoverPoint(nextPoint);
      onCursorChange?.(nextPoint);
      return;
    }

    const point = getSnappedPointerCm(stage);
    setHoverPoint(point);
    onCursorChange?.(point);

    if (marquee) {
      const raw = getRawPointerCm(stage);

      if (raw) {
        setMarquee({ ...marquee, current: raw });
      }
    }
  }

  function handleStageMouseUp(event: KonvaEventObject<MouseEvent>) {
    if (event.evt.button !== 0) {
      return;
    }

    if (measureStart && tool === 'measure') {
      const end = getSnappedPointerCm(event.target.getStage());

      if (end && segmentLengthCm(measureStart, end) >= 10) {
        addMeasurement({
          id: createId('measurement'),
          a: measureStart,
          b: end,
        });
      }

      setMeasureStart(null);
      return;
    }

    if (rectangleStart && tool === 'rectangle' && zoneEditingEnabled) {
      const end = getSnappedPointerCm(event.target.getStage());
      const minimumSide = Math.max(10, gridSizeCm);

      if (
        Math.abs(end.x - rectangleStart.x) >= minimumSide
        && Math.abs(end.y - rectangleStart.y) >= minimumSide
      ) {
        const zone = {
          id: createId('zone'),
          kind: zoneKind,
          smooth: false,
          points: [
            { x: rectangleStart.x, y: rectangleStart.y },
            { x: end.x, y: rectangleStart.y },
            { x: end.x, y: end.y },
            { x: rectangleStart.x, y: end.y },
          ],
        };

        addZone(zone);
        markZoneCreated(zone.kind);
        setTool('select');
        setSelectedZoneId(zone.id);
      }

      setRectangleStart(null);
    }
  }

  function handleStageWheel(event: KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault();

    const factor = Math.exp(-event.evt.deltaY * 0.0015);
    const nextZoom = Math.max(0.4, Math.min(3, Number((zoom * factor).toFixed(2))));
    const stage = event.target.getStage();
    const pointer = stage?.getPointerPosition();

    if (pointer) {
      const cm = {
        x: (pointer.x - origin.x) / pxPerCm,
        y: (pointer.y - origin.y) / pxPerCm,
      };
      const nextBaseOrigin = getBaseOrigin(nextZoom);
      const nextPxPerCm = fitPxPerCm * nextZoom;
      const nextPan = {
        x: pointer.x - cm.x * nextPxPerCm - nextBaseOrigin.x,
        y: pointer.y - cm.y * nextPxPerCm - nextBaseOrigin.y,
      };

      setPan(nextPan);

      const nextOrigin = {
        x: nextBaseOrigin.x + nextPan.x,
        y: nextBaseOrigin.y + nextPan.y,
      };
      const nextPoint = getSnappedPointerCm(stage, nextOrigin, nextPxPerCm);
      setHoverPoint(nextPoint);
      onCursorChange?.(nextPoint);
    }

    onZoomChange(nextZoom);
  }

  function handleZoneDragStart(zoneId: string, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    if (!zoneEditingEnabled || spaceRef.current) {
      event.target.stopDrag();
      return;
    }

    const state = useEditorStore.getState();
    if (!state.selectedZoneIds.includes(zoneId)) {
      state.setSelectedZoneId(zoneId);
    }

    setGroupDrag({ dx: 0, dy: 0 });
  }

  function handleZoneDragMove(event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    if (!zoneEditingEnabled) {
      return;
    }

    const { zIds, pIds } = getValidSelectionIds();
    const delta = computeGroupDeltaCm(
      event.target.x() / pxPerCm,
      event.target.y() / pxPerCm,
      zIds,
      pIds,
    );

    event.target.position({ x: delta.x * pxPerCm, y: delta.y * pxPerCm });
    setGroupDrag({ dx: delta.x * pxPerCm, dy: delta.y * pxPerCm });
  }

  function handleZoneDragEnd(event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    const { zIds, pIds } = getValidSelectionIds();
    const delta = computeGroupDeltaCm(
      event.target.x() / pxPerCm,
      event.target.y() / pxPerCm,
      zIds,
      pIds,
    );

    event.target.position({ x: 0, y: 0 });
    setGroupDrag(null);

    if (zoneEditingEnabled && (delta.x !== 0 || delta.y !== 0)) {
      moveItems(zIds, pIds, delta.x, delta.y);
    }
  }

  function handlePlantDragStart(plantId: string, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    if (spaceRef.current) {
      event.target.stopDrag();
      return;
    }

    const state = useEditorStore.getState();
    if (!state.selectedPlantIds.includes(plantId)) {
      state.setSelectedPlantId(plantId);
    }

    setGroupDrag({ dx: 0, dy: 0 });
  }

  function handlePlantDragMove(plant: PlantInstance, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    const { zIds, pIds } = getValidSelectionIds();
    const delta = computeGroupDeltaCm(
      (event.target.x() - plant.xCm * pxPerCm) / pxPerCm,
      (event.target.y() - plant.yCm * pxPerCm) / pxPerCm,
      zIds,
      pIds,
    );

    event.target.position({
      x: (plant.xCm + delta.x) * pxPerCm,
      y: (plant.yCm + delta.y) * pxPerCm,
    });
    setGroupDrag({ dx: delta.x * pxPerCm, dy: delta.y * pxPerCm });
  }

  function handlePlantDragEnd(plant: PlantInstance, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;

    const { zIds, pIds } = getValidSelectionIds();
    const delta = computeGroupDeltaCm(
      (event.target.x() - plant.xCm * pxPerCm) / pxPerCm,
      (event.target.y() - plant.yCm * pxPerCm) / pxPerCm,
      zIds,
      pIds,
    );

    event.target.position({
      x: (plant.xCm + delta.x) * pxPerCm,
      y: (plant.yCm + delta.y) * pxPerCm,
    });
    setGroupDrag(null);

    if (delta.x !== 0 || delta.y !== 0) {
      moveItems(zIds, pIds, delta.x, delta.y);
    }
  }

  function recordPointerDown(stage: KonvaStage | null) {
    const pointer = stage?.getPointerPosition();
    pointerDownRef.current = pointer ? { x: pointer.x, y: pointer.y } : null;
  }

  function isDragGestureClick(stage: KonvaStage | null): boolean {
    const down = pointerDownRef.current;
    const pointer = stage?.getPointerPosition();

    if (!down || !pointer) {
      return false;
    }

    return Math.hypot(pointer.x - down.x, pointer.y - down.y) > 4;
  }

  const speciesById = useMemo(
    () => new Map(species.map((record) => [record.id, record])),
    [species],
  );
  const bloomingPlants = useMemo(
    () => getBloomingPlants(plan, species, selectedHalfMonth),
    [plan.plants, species, selectedHalfMonth],
  );
  const bloomingSpeciesIds = useMemo(
    () => new Set(bloomingPlants.map((plant) => plant.speciesId)),
    [bloomingPlants],
  );
  const bloomCoverage = useMemo(() => approximateCoverageM2(bloomingPlants), [bloomingPlants]);
  const gridOverlayOpacity = Math.max(0, Math.min(0.85, gridOpacity * 0.5));
  const selectedSpecies = selectedSpeciesId ? speciesById.get(selectedSpeciesId) ?? null : null;
  const placementPreviewColor = selectedSpecies
    ? selectedHalfMonth !== null && !selectedSpecies.bloomHalfMonths.includes(selectedHalfMonth)
      ? '#aeb7ae'
      : selectedSpecies.color
    : '#d95f55';
  const selectedZones = zoneEditingEnabled
    ? plan.zones.filter((zone) => selectedZoneIds.includes(zone.id))
    : [];
  const selectedPlants = plan.plants.filter((plant) => selectedPlantIds.includes(plant.id));
  const selectedZone = selectedZones.length === 1 && selectedPlants.length === 0
    ? selectedZones[0]
    : null;
  const selectedPlant = selectedPlants.length === 1 && selectedZones.length === 0
    ? selectedPlants[0]
    : null;
  const activePlantRadius = selectedPlant && plantRadiusPreview?.plantId === selectedPlant.id
    ? Math.max(5, plantRadiusPreview.radiusCm)
    : selectedPlant?.radiusCm ?? 0;
  const selectedPlantX = selectedPlant
    ? selectedPlant.xCm * pxPerCm + (groupDrag?.dx ?? 0)
    : 0;
  const selectedPlantY = selectedPlant
    ? selectedPlant.yCm * pxPerCm + (groupDrag?.dy ?? 0)
    : 0;
  const selectedPlantRadiusPx = selectedPlant ? Math.max(3, activePlantRadius * pxPerCm) : 0;
  const draftPreviewPoints = hoverPoint ? [...draftPoints, hoverPoint] : draftPoints;
  const rectanglePreviewPoints = rectangleStart && hoverPoint
    ? [
        rectangleStart,
        { x: hoverPoint.x, y: rectangleStart.y },
        hoverPoint,
        { x: rectangleStart.x, y: hoverPoint.y },
      ]
    : [];

  const measurementLines = (plan.measurements ?? []).map((item) =>
    measurementEndpointDrag?.measurementId === item.id
      ? { ...item, [measurementEndpointDrag.end]: measurementEndpointDrag.point }
      : item,
  );
  const activeMeasurement = measureStart && hoverPoint
    ? { a: measureStart, b: hoverPoint }
    : null;

  const overlayLabels: OverlayLabel[] = [];
  const pushSegmentLabel = (
    id: string,
    a: Point,
    b: Point,
    text: string,
    active: boolean,
    offsetPx = 18,
    minLengthPx = 18,
    tone: 'green' | 'blue' = 'green',
  ) => {
    const ax = a.x * pxPerCm + origin.x;
    const ay = a.y * pxPerCm + origin.y;
    const bx = b.x * pxPerCm + origin.x;
    const by = b.y * pxPerCm + origin.y;
    const lengthPx = Math.hypot(bx - ax, by - ay);

    if (lengthPx < minLengthPx) {
      return;
    }

    const nx = -(by - ay) / lengthPx;
    const ny = (bx - ax) / lengthPx;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;

    overlayLabels.push({
      id,
      x: mx + nx * offsetPx,
      y: my + ny * offsetPx,
      text,
      active,
      tone,
    });
  };

  for (const item of measurementLines) {
    pushSegmentLabel(
      `measure-${item.id}`,
      item.a,
      item.b,
      formatMeasurementLabel(segmentLengthCm(item.a, item.b)),
      false,
      18,
      2,
      'blue',
    );
  }

  if (activeMeasurement) {
    pushSegmentLabel(
      'measure-active',
      activeMeasurement.a,
      activeMeasurement.b,
      formatMeasurementLabel(segmentLengthCm(activeMeasurement.a, activeMeasurement.b)),
      true,
      18,
      2,
      'blue',
    );
  }

  for (let index = 0; index < draftPoints.length - 1; index += 1) {
    const a = draftPoints[index];
    const b = draftPoints[index + 1];
    pushSegmentLabel(
      `draft-segment-${index}`,
      a,
      b,
      `${Math.round(segmentLengthCm(a, b))} cm`,
      false,
    );
  }

    if (selectedZone && !selectedZone.smooth && zonePointPreview?.zoneId === selectedZone.id) {
      const points = zonePointPreview.points;
      const count = points.length;
      const index = zonePointPreview.pointIndex;
      const prevIndex = (index - 1 + count) % count;
      const nextIndex = (index + 1) % count;

      if (count >= 2) {
        pushSegmentLabel(
          `zone-vertex-prev-${index}`,
          points[prevIndex],
          points[index],
          `${Math.round(segmentLengthCm(points[prevIndex], points[index]))} cm`,
          true,
        );
        pushSegmentLabel(
          `zone-vertex-next-${index}`,
          points[index],
          points[nextIndex],
          `${Math.round(segmentLengthCm(points[index], points[nextIndex]))} cm`,
          true,
        );
      }
    }

    if (draftPoints.length > 0 && hoverPoint) {
    const last = draftPoints[draftPoints.length - 1];
    const length = segmentLengthCm(last, hoverPoint);
    const angle = segmentAngleDeg(last, hoverPoint);
    pushSegmentLabel(
      'draft-active',
      last,
      hoverPoint,
      `${Math.round(length)} cm · ${Math.round(angle)}°`,
      true,
      20,
    );
  }

  if (rectangleStart && hoverPoint && tool === 'rectangle') {
    const widthCm = Math.abs(hoverPoint.x - rectangleStart.x);
    const heightCm = Math.abs(hoverPoint.y - rectangleStart.y);

    if (widthCm * pxPerCm >= 14) {
      overlayLabels.push({
        id: 'rect-width',
        x: ((rectangleStart.x + hoverPoint.x) / 2) * pxPerCm + origin.x,
        y: Math.min(rectangleStart.y, hoverPoint.y) * pxPerCm + origin.y - 18,
        text: `${Math.round(widthCm)} cm`,
        active: true,
      });
    }

    if (heightCm * pxPerCm >= 14) {
      overlayLabels.push({
        id: 'rect-height',
        x: Math.min(rectangleStart.x, hoverPoint.x) * pxPerCm + origin.x - 10,
        y: ((rectangleStart.y + hoverPoint.y) / 2) * pxPerCm + origin.y,
        text: `${Math.round(heightCm)} cm`,
        active: true,
        alignRight: true,
      });
    }
  }

  const infoBox = ((): { title: string; rows: InfoRow[]; hint?: string } => {
    if (panStart) {
      return {
        title: 'Pan view',
        rows: [
          { label: 'Offset X', value: `${Math.round(pan.x)} px` },
          { label: 'Offset Y', value: `${Math.round(pan.y)} px` },
          { label: 'Zoom', value: `${Math.round(zoom * 100)}%` },
        ],
        hint: 'Release to stop panning',
      };
    }

    if (tool === 'measure') {
      return {
        title: 'Measure distance',
        rows: [
          {
            label: 'Length',
            value: activeMeasurement
              ? formatMeasurementLabel(segmentLengthCm(activeMeasurement.a, activeMeasurement.b))
              : 'Drag to draw',
          },
          { label: 'Lines', value: String((plan.measurements ?? []).length) },
        ],
        hint: 'Drag to add a line · click a line to select · Delete removes it · Ctrl+Z/Y undo/redo · save plan to keep lines',
      };
    }

    if (groupDrag) {
      const count = selectedZones.length + selectedPlants.length;
      return {
        title: count === 1 ? 'Move object' : 'Move selection',
        rows: [
          { label: 'Objects', value: String(count) },
          { label: 'Delta X', value: formatSignedCm(groupDrag.dx / pxPerCm) },
          { label: 'Delta Y', value: formatSignedCm(groupDrag.dy / pxPerCm) },
        ],
        hint: snapToGrid ? `Snap ${gridSizeCm} cm grid` : 'Snap off',
      };
    }

    if (plantRadiusPreview) {
      const plant = plan.plants.find((entry) => entry.id === plantRadiusPreview.plantId);

      if (plant) {
        const radiusCm = Math.max(5, plantRadiusPreview.radiusCm);
        const name = speciesById.get(plant.speciesId)?.name ?? 'Plant';

        return {
          title: 'Resize plant',
          rows: [
            { label: 'Plant', value: name },
            { label: 'Diameter', value: `${formatCm(radiusCm * 2)} cm` },
            { label: 'Height', value: `${formatCm(plant.heightCm)} cm` },
            { label: 'Area', value: `${((Math.PI * radiusCm * radiusCm) / 10000).toFixed(2)} m²` },
          ],
          hint: 'Drag handle to resize',
        };
      }
    }

    if (marquee) {
      return {
        title: 'Select area',
        rows: [
          { label: 'Width (X)', value: `${formatCm(Math.abs(marquee.current.x - marquee.start.x))} cm` },
          { label: 'Height (Y)', value: `${formatCm(Math.abs(marquee.current.y - marquee.start.y))} cm` },
        ],
        hint: 'Shift adds to selection',
      };
    }

    if (rectangleStart && tool === 'rectangle') {
      const end = hoverPoint ?? rectangleStart;
      const length = Math.abs(end.x - rectangleStart.x);
      const width = Math.abs(end.y - rectangleStart.y);

      return {
        title: 'Draw rectangle',
        rows: [
          { label: 'Length (X)', value: `${formatCm(length)} cm` },
          { label: 'Width (Y)', value: `${formatCm(width)} cm` },
          { label: 'Area', value: `${((length * width) / 10000).toFixed(2)} m²` },
        ],
        hint: 'Release to create zone',
      };
    }

    if (tool === 'polygon' || tool === 'spline') {
      const rows: InfoRow[] = [];
      const title = tool === 'spline' ? 'Draw spline zone' : 'Draw polygon zone';

      if (draftPoints.length === 0) {
        rows.push(
          { label: 'Start X', value: hoverPoint ? `${Math.round(hoverPoint.x)} cm` : '—' },
          { label: 'Start Y', value: hoverPoint ? `${Math.round(hoverPoint.y)} cm` : '—' },
        );

        return { title, rows, hint: 'Click to place first point · MMB pan' };
      }

      const last = draftPoints[draftPoints.length - 1];

      if (hoverPoint) {
        const angle = segmentAngleDeg(last, hoverPoint);
        rows.push(
          { label: 'Edge length', value: `${formatCm(segmentLengthCm(last, hoverPoint))} cm` },
          { label: 'Angle', value: `${formatCm(angle)}°` },
        );

        if (draftPoints.length >= 2) {
          const prev = draftPoints[draftPoints.length - 2];
          const prevAngle = segmentAngleDeg(prev, last);
          const turn = ((angle - prevAngle + 540) % 360) - 180;
          rows.push({
            label: 'Turn angle',
            value: `${turn > 0 ? '+' : ''}${formatCm(turn)}°`,
          });
        }
      }

      let perimeter = 0;
      for (let index = 0; index < draftPoints.length - 1; index += 1) {
        perimeter += segmentLengthCm(draftPoints[index], draftPoints[index + 1]);
      }
      rows.push({ label: 'Points', value: String(draftPoints.length) });
      rows.push({ label: 'Length drawn', value: `${formatCm(perimeter)} cm` });

      return { title, rows, hint: 'Enter finish · Esc cancel · MMB pan' };
    }

    if (selectedPlant) {
      const name = speciesById.get(selectedPlant.speciesId)?.name ?? 'Plant';

      return {
        title: name,
        rows: [
          { label: 'X / Y', value: `${Math.round(selectedPlant.xCm)} / ${Math.round(selectedPlant.yCm)} cm` },
          { label: 'Diameter', value: `${formatCm(selectedPlant.radiusCm * 2)} cm` },
          { label: 'Height', value: `${formatCm(selectedPlant.heightCm)} cm` },
        ],
        hint: 'Drag handle to resize',
      };
    }

    if (selectedZone) {
      const isVertexDragging = zonePointPreview?.zoneId === selectedZone.id;
      const displayedPoints = isVertexDragging
        ? zonePointPreview.points
        : selectedZone.points;
      const rows: InfoRow[] = [
        { label: 'Type', value: zoneKindLabels[selectedZone.kind] },
        { label: 'Shape', value: selectedZone.smooth ? 'Spline' : 'Polygon' },
        { label: 'Points', value: String(displayedPoints.length) },
        { label: 'Area', value: `${polygonAreaM2(displayedPoints).toFixed(1)} m²` },
      ];

      if (isVertexDragging) {
        const moved = displayedPoints[zonePointPreview.pointIndex];
        if (moved) {
          rows.push({
            label: 'Point X / Y',
            value: `${Math.round(moved.x)} / ${Math.round(moved.y)} cm`,
          });
        }
      }

      return {
        title: isVertexDragging ? 'Move zone corner' : 'Selected zone',
        rows,
        hint: isVertexDragging ? 'Release to apply · Esc cancel' : undefined,
      };
    }

    if (selectedZones.length + selectedPlants.length > 1) {
      const total = selectedZones.length + selectedPlants.length;

      return {
        title: 'Group selection',
        rows: [
          { label: 'Selected', value: `${total} objects` },
          { label: 'Zones', value: String(selectedZones.length) },
          { label: 'Plants', value: String(selectedPlants.length) },
        ],
        hint: 'Drag to move · Ctrl+D duplicate · Del delete',
      };
    }

    return {
      title: 'Cursor',
      rows: [
        { label: 'X', value: hoverPoint ? `${Math.round(hoverPoint.x)} cm` : '—' },
        { label: 'Y', value: hoverPoint ? `${Math.round(hoverPoint.y)} cm` : '—' },
        { label: 'Zoom', value: `${Math.round(zoom * 100)}%` },
      ],
      hint: 'MMB / Space+drag pan · Wheel zoom',
    };
  })();

  return (
    <div
      className="canvas-scroll"
      ref={containerRef}
      style={{
        cursor: panStart
          ? 'grabbing'
          : spaceDown && tool === 'select'
            ? 'grab'
            : tool === 'select'
              ? 'default'
              : tool === 'plant'
                ? 'copy'
                : 'crosshair',
      }}
    >
      <Stage
        width={viewport.width}
        height={viewport.height}
        onClick={handleStageClick}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
        onWheel={handleStageWheel}
        onMouseLeave={() => {
          setHoverPoint(null);
          onCursorChange?.(null);
        }}
      >
        <Layer x={origin.x} y={origin.y}>
          <Rect
            width={widthPx}
            height={heightPx}
            fill={PLAN_BACKGROUND_COLOR}
            stroke="#315b35"
            strokeWidth={2}
            listening={false}
          />

          {showGrid
            ? gridXs.map((x, index) => {
                const major = index % 5 === 0;
                return (
                  <Line
                    key={`grid-x-${x}`}
                    points={[x * pxPerCm, 0, x * pxPerCm, heightPx]}
                    stroke={getGridStroke(major ? '#97ab8d' : '#e2e8dd', gridOpacity)}
                    strokeWidth={major ? 2.25 : 0.75}
                    opacity={Math.min(1, major ? gridOpacity * 1.1 : gridOpacity)}
                    listening={false}
                  />
                );
              })
            : null}
          {showGrid
            ? gridYs.map((y, index) => {
                const major = index % 5 === 0;
                return (
                  <Line
                    key={`grid-y-${y}`}
                    points={[0, y * pxPerCm, widthPx, y * pxPerCm]}
                    stroke={getGridStroke(major ? '#97ab8d' : '#e2e8dd', gridOpacity)}
                    strokeWidth={major ? 2.25 : 0.75}
                    opacity={Math.min(1, major ? gridOpacity * 1.1 : gridOpacity)}
                    listening={false}
                  />
                );
              })
            : null}

          {renderZones.map((zone) => {
            const isSelected = zoneEditingEnabled && selectedZoneIds.includes(zone.id);
            const isInteractive = zoneEditingEnabled && tool === 'select' && !spaceDown;
            const previewPoints = zonePointPreview?.zoneId === zone.id
              ? zonePointPreview.points
              : zone.points;

            return (
              <Line
                key={zone.id}
                x={isSelected && groupDrag ? groupDrag.dx : 0}
                y={isSelected && groupDrag ? groupDrag.dy : 0}
                points={toPixels(previewPoints)}
                closed
                bezier={zone.smooth}
                tension={zone.smooth ? 0.45 : 0}
                fill={isSelected ? selectedZoneSurfaceFills[zone.kind] : zoneSurfaceFills[zone.kind]}
                stroke={isSelected ? '#174c1c' : '#315b35'}
                strokeWidth={isSelected ? 3 : 1}
                draggable={isInteractive}
                listening={zoneEditingEnabled && tool === 'select'}
                onMouseDown={(event) => {
                  recordPointerDown(event.target.getStage());
                  suppressClickRef.current = false;

                  if (event.evt.button !== 0 || !zoneEditingEnabled || spaceDown || spaceRef.current) {
                    return;
                  }

                  event.cancelBubble = true;
                  const state = useEditorStore.getState();

                  if (event.evt.shiftKey) {
                    state.toggleZoneSelection(zone.id);
                    return;
                  }

                  if (!state.selectedZoneIds.includes(zone.id)) {
                    state.setSelectedZoneId(zone.id);
                  }
                }}
                onClick={(event) => {
                  if (event.evt.button !== 0 || event.evt.shiftKey || !zoneEditingEnabled) {
                    return;
                  }

                  event.cancelBubble = true;

                  if (!isDragGestureClick(event.target.getStage())) {
                    setSelectedZoneId(zone.id);
                  }
                }}
                onDragStart={(event) => handleZoneDragStart(zone.id, event)}
                onDragMove={handleZoneDragMove}
                onDragEnd={handleZoneDragEnd}
              />
            );
          })}

          {plan.plants.map((plant) => {
            const plantSpecies = speciesById.get(plant.speciesId);
            const isSelected = selectedPlantIds.includes(plant.id);
            const radiusCm = plantRadiusPreview?.plantId === plant.id
              ? Math.max(5, plantRadiusPreview.radiusCm)
              : plant.radiusCm;
            const isBloomView = selectedHalfMonth !== null;
            const isBlooming = isBloomView && bloomingSpeciesIds.has(plant.speciesId);
            const plantColor = plantSpecies?.color ?? '#d95f55';
            const fillColor = isBloomView ? (isBlooming ? plantColor : '#aeb7ae') : plantColor;
            const strokeColor = isSelected
              ? '#174c1c'
              : isBloomView && !isBlooming
                ? '#7f897f'
                : '#7a2f2a';
            const plantOpacity = isBloomView ? (isBlooming ? 1 : 0.28) : (isSelected ? 1 : 0.9);

            const centerX = plant.xCm * pxPerCm + (isSelected && groupDrag ? groupDrag.dx : 0);
            const centerY = plant.yCm * pxPerCm + (isSelected && groupDrag ? groupDrag.dy : 0);
            const radiusPx = Math.max(3, radiusCm * pxPerCm);
            const fontSize = Math.max(8, Math.min(14, radiusPx * 0.28));
            const labelHeight = fontSize * 1.4;
            const baseLabelColor = plantSpecies ? getPlantLabelColor(plantSpecies.color) : '#172717';
            const labelColor = isBloomView && !isBlooming ? '#59645a' : baseLabelColor;
            const labelOpacity = isBloomView && !isBlooming ? 0.6 : 1;
            const labelShadowColor = labelColor === '#ffffff' ? 'rgba(0, 0, 0, 0.55)' : '#ffffff';

            return (
              <Fragment key={plant.id}>
                {isBloomView && isBlooming
                  ? (
                      <Circle
                        x={centerX}
                        y={centerY}
                        radius={radiusPx + 4}
                        fill={plantColor}
                        opacity={0.18}
                        stroke={plantColor}
                        strokeWidth={1}
                        listening={false}
                      />
                    )
                  : null}
                <Circle
                  x={centerX}
                  y={centerY}
                  radius={radiusPx}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3 : 1}
                  opacity={plantOpacity}
                  draggable={tool === 'select' && !spaceDown}
                  listening={tool === 'select'}
                  onMouseDown={(event) => {
                    recordPointerDown(event.target.getStage());
                    suppressClickRef.current = false;

                    if (event.evt.button !== 0 || spaceDown || spaceRef.current) {
                      return;
                    }

                    event.cancelBubble = true;
                    const state = useEditorStore.getState();

                    if (event.evt.shiftKey) {
                      state.togglePlantSelection(plant.id);
                      return;
                    }

                    if (!state.selectedPlantIds.includes(plant.id)) {
                      state.setSelectedPlantId(plant.id);
                    }
                  }}
                  onClick={(event) => {
                    if (event.evt.button !== 0 || event.evt.shiftKey) {
                      return;
                    }

                    event.cancelBubble = true;

                    if (!isDragGestureClick(event.target.getStage())) {
                      setSelectedPlantId(plant.id);
                    }
                  }}
                  onDragStart={(event) => handlePlantDragStart(plant.id, event)}
                  onDragMove={(event) => handlePlantDragMove(plant, event)}
                  onDragEnd={(event) => handlePlantDragEnd(plant, event)}
                />
                {showPlantNames && plantSpecies
                  ? (
                      <Text
                        text={plantSpecies.name}
                        x={centerX - radiusPx}
                        y={centerY - labelHeight / 2}
                        width={radiusPx * 2}
                        height={labelHeight}
                        align="center"
                        verticalAlign="middle"
                        ellipsis
                        wrap="none"
                        fontFamily="Segoe UI, sans-serif"
                        fontSize={fontSize}
                        fontStyle="bold"
                        fill={labelColor}
                        shadowColor={labelShadowColor}
                        shadowBlur={3}
                        shadowOpacity={0.9}
                        opacity={labelOpacity}
                        listening={false}
                      />
                    )
                  : null}
              </Fragment>
            );
          })}

          {showGrid && gridOverlayOpacity > 0
            ? gridXs.map((x, index) => {
                const major = index % 5 === 0;
                return (
                  <Line
                    key={`grid-overlay-x-${x}`}
                    points={[x * pxPerCm, 0, x * pxPerCm, heightPx]}
                    stroke={getOverlayGridStroke(major ? '#97ab8d' : '#e2e8dd', gridOpacity)}
                    strokeWidth={major ? 2.25 : 0.75}
                    opacity={Math.min(1, major ? gridOverlayOpacity * 1.1 : gridOverlayOpacity)}
                    listening={false}
                  />
                );
              })
            : null}
          {showGrid && gridOverlayOpacity > 0
            ? gridYs.map((y, index) => {
                const major = index % 5 === 0;
                return (
                  <Line
                    key={`grid-overlay-y-${y}`}
                    points={[0, y * pxPerCm, widthPx, y * pxPerCm]}
                    stroke={getOverlayGridStroke(major ? '#97ab8d' : '#e2e8dd', gridOpacity)}
                    strokeWidth={major ? 2.25 : 0.75}
                    opacity={Math.min(1, major ? gridOverlayOpacity * 1.1 : gridOverlayOpacity)}
                    listening={false}
                  />
                );
              })
            : null}

          {measurementLines.map((item) => {
            const ax = item.a.x * pxPerCm;
            const ay = item.a.y * pxPerCm;
            const bx = item.b.x * pxPerCm;
            const by = item.b.y * pxPerCm;
            const lengthPx = Math.hypot(bx - ax, by - ay);

            if (lengthPx < 2) {
              return null;
            }

            const nx = -(by - ay) / lengthPx;
            const ny = (bx - ax) / lengthPx;
            const tick = 5;
            const stroke = '#2ba8c9';

            return (
              <Fragment key={`measure-${item.id}`}>
                <Line
                  name="measurement-line"
                  points={[ax, ay, bx, by]}
                  stroke={stroke}
                  strokeWidth={2}
                  hitStrokeWidth={14}
                  listening={tool === 'measure' || tool === 'select'}
                  onClick={(event) => {
                    if (event.evt.button !== 0) {
                      return;
                    }
                    event.cancelBubble = true;
                    setSelectedMeasurementId(item.id);
                  }}
                />
                <Line
                  points={[ax - nx * tick, ay - ny * tick, ax + nx * tick, ay + ny * tick]}
                  stroke={stroke}
                  strokeWidth={2}
                  listening={false}
                />
                <Line
                  points={[bx - nx * tick, by - ny * tick, bx + nx * tick, by + ny * tick]}
                  stroke={stroke}
                  strokeWidth={2}
                  listening={false}
                />
              </Fragment>
            );
          })}

          {(tool === 'measure' || tool === 'select')
            ? measurementLines.map((item) =>
                (['a', 'b'] as const).map((end) => {
                  const point = item[end];

                  return (
                    <Circle
                      key={`measure-handle-${item.id}-${end}`}
                      name="measurement-handle"
                      x={point.x * pxPerCm}
                      y={point.y * pxPerCm}
                      radius={5}
                      fill="#b8ebf7"
                      stroke="#0d7c9e"
                      strokeWidth={2}
                      draggable
                      onClick={(event) => {
                        event.cancelBubble = true;
                        setSelectedMeasurementId(item.id);
                      }}
                      onDragStart={(event) => {
                        event.cancelBubble = true;
                        measurementHandleDragRef.current = {
                          measurementId: item.id,
                          end,
                          node: event.target,
                          original: { ...point },
                        };
                        setMeasurementEndpointDrag({
                          measurementId: item.id,
                          end,
                          point: { ...point },
                        });
                      }}
                      onDragMove={(event) => {
                        event.cancelBubble = true;
                        const next = snap(
                          clampPoint({
                            x: event.target.x() / pxPerCm,
                            y: event.target.y() / pxPerCm,
                          }),
                        );
                        event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });
                        setMeasurementEndpointDrag({
                          measurementId: item.id,
                          end,
                          point: next,
                        });
                      }}
                      onDragEnd={(event) => {
                        event.cancelBubble = true;
                        const drag = measurementHandleDragRef.current;
                        const cancelled = cancelMeasurementHandleDragRef.current;
                        cancelMeasurementHandleDragRef.current = false;
                        measurementHandleDragRef.current = null;
                        const next = snap(
                          clampPoint({
                            x: event.target.x() / pxPerCm,
                            y: event.target.y() / pxPerCm,
                          }),
                        );
                        setMeasurementEndpointDrag(null);

                        if (cancelled) {
                          const original = drag?.original ?? next;
                          event.target.position({
                            x: original.x * pxPerCm,
                            y: original.y * pxPerCm,
                          });
                          return;
                        }

                        event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });
                        updateMeasurement(item.id, { [end]: next });
                      }}
                    />
                  );
                })
              )
            : null}

          {activeMeasurement
            ? (
                <Line
                  points={toPixels([activeMeasurement.a, activeMeasurement.b])}
                  stroke="#2ba8c9"
                  strokeWidth={2}
                  dash={[7, 4]}
                  listening={false}
                />
              )
            : null}

          {tool === 'plant' && selectedSpecies && hoverPoint
            ? (
                <Circle
                  x={hoverPoint.x * pxPerCm}
                  y={hoverPoint.y * pxPerCm}
                  radius={Math.max(3, selectedSpecies.radiusCm * pxPerCm)}
                  fill={placementPreviewColor}
                  stroke="#ffffff"
                  strokeWidth={2}
                  dash={[6, 4]}
                  opacity={0.45}
                  listening={false}
                />
              )
            : null}

          {selectedZone && tool === 'select'
            ? (zonePointPreview?.zoneId === selectedZone.id
              ? zonePointPreview.points
              : selectedZone.points
            ).map((point, index) => (
                <Circle
                  key={`handle-${selectedZone.id}-${index}`}
                  x={point.x * pxPerCm + (groupDrag?.dx ?? 0)}
                  y={point.y * pxPerCm + (groupDrag?.dy ?? 0)}
                  radius={6}
                  fill="#ffffff"
                  stroke="#174c1c"
                  strokeWidth={2}
                  draggable
                  onMouseDown={(event) => {
                    if (event.evt.button === 0) {
                      event.cancelBubble = true;
                    }
                  }}
                  onClick={(event) => {
                    event.cancelBubble = true;
                  }}
                  onDragStart={(event) => {
                    event.cancelBubble = true;
                    vertexDragNodeRef.current = event.target;
                  }}
                  onDragMove={(event) => {
                    event.cancelBubble = true;
                    const next = snap(
                      clampPoint({
                        x: event.target.x() / pxPerCm,
                        y: event.target.y() / pxPerCm,
                      }),
                    );
                    event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });
                    setZonePointPreview({
                      zoneId: selectedZone.id,
                      pointIndex: index,
                      points: selectedZone.points.map((entry, entryIndex) =>
                        entryIndex === index ? next : entry,
                      ),
                    });
                  }}
                  onDragEnd={(event) => {
                    event.cancelBubble = true;
                    const cancelled = cancelZonePointDragRef.current;
                    cancelZonePointDragRef.current = false;
                    vertexDragNodeRef.current = null;
                    const next = snap(
                      clampPoint({
                        x: event.target.x() / pxPerCm,
                        y: event.target.y() / pxPerCm,
                      }),
                    );
                    setZonePointPreview(null);

                    if (cancelled) {
                      const original = selectedZone.points[index] ?? next;
                      event.target.position({
                        x: original.x * pxPerCm,
                        y: original.y * pxPerCm,
                      });
                      return;
                    }

                    event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });
                    updateZonePoint(selectedZone.id, index, next);
                  }}
                />
              ))
            : null}

          {selectedPlant && tool === 'select'
            ? (
                <Circle
                  x={selectedPlantX + selectedPlantRadiusPx}
                  y={selectedPlantY}
                  radius={7}
                  fill="#ffffff"
                  stroke="#174c1c"
                  strokeWidth={2}
                  draggable
                  onMouseDown={(event) => {
                    if (event.evt.button === 0) {
                      event.cancelBubble = true;
                    }
                  }}
                  onClick={(event) => {
                    event.cancelBubble = true;
                  }}
                  onDragStart={(event) => {
                    event.cancelBubble = true;
                  }}
                  onDragMove={(event) => {
                    const radiusCm = Math.max(5, (event.target.x() - selectedPlantX) / pxPerCm);
                    setPlantRadiusPreview({ plantId: selectedPlant.id, radiusCm });
                  }}
                  onDragEnd={(event) => {
                    event.cancelBubble = true;

                    const rawRadius = Math.max(5, (event.target.x() - selectedPlantX) / pxPerCm);
                    const nextRadius = Math.max(5, snap({ x: rawRadius, y: 0 }).x);
                    event.target.position({
                      x: selectedPlantX + nextRadius * pxPerCm,
                      y: selectedPlantY,
                    });
                    updatePlant(selectedPlant.id, { radiusCm: nextRadius });
                    setPlantRadiusPreview(null);
                  }}
                />
              )
            : null}

          {draftPoints.length > 0
            ? (
                <>
                  <Line
                    points={toPixels(draftPreviewPoints)}
                    closed={draftPoints.length >= 3}
                    bezier={tool === 'spline'}
                    tension={tool === 'spline' ? 0.45 : 0}
                    fill={zoneColors[zoneKind]}
                    opacity={0.35}
                    stroke="#174c1c"
                    strokeWidth={2}
                    dash={[7, 5]}
                    listening={false}
                  />
                  {draftPoints.map((point, index) => (
                    <Circle
                      key={`draft-${index}`}
                      x={point.x * pxPerCm}
                      y={point.y * pxPerCm}
                      radius={4}
                      fill="#174c1c"
                      listening={false}
                    />
                  ))}
                </>
              )
            : null}

          {rectanglePreviewPoints.length > 0
            ? (
                <Line
                  points={toPixels(rectanglePreviewPoints)}
                  closed
                  fill={zoneColors[zoneKind]}
                  opacity={0.35}
                  stroke="#174c1c"
                  strokeWidth={2}
                  dash={[7, 5]}
                  listening={false}
                />
              )
            : null}
        </Layer>

        <Layer listening={false}>
          <Text
            text={
              selectedHalfMonth === null
                ? (showGrid ? `Grid ${gridSizeCm} cm · ${snapToGrid ? 'snap on' : 'snap off'}` : 'Grid hidden')
                : `Bloom ${halfMonthLabel(selectedHalfMonth)} · ${bloomingPlants.length} blooming · ~${bloomCoverage.toFixed(1)} m²`
            }
            x={Math.max(12, viewport.width - 460)}
            y={viewport.height - 24}
            width={448}
            align="right"
            fill="#315b35"
            fontSize={12}
            listening={false}
          />

          {marquee
            ? (
                <Rect
                  x={Math.min(marquee.start.x, marquee.current.x) * pxPerCm + origin.x}
                  y={Math.min(marquee.start.y, marquee.current.y) * pxPerCm + origin.y}
                  width={Math.abs(marquee.current.x - marquee.start.x) * pxPerCm}
                  height={Math.abs(marquee.current.y - marquee.start.y) * pxPerCm}
                  fill="rgba(61, 125, 80, 0.14)"
                  stroke="#3d7d50"
                  strokeWidth={1}
                  dash={[5, 4]}
                  listening={false}
                />
              )
            : null}

          {overlayLabels.map((label) => {
            const estimatedWidth = label.text.length * 6.3 + 8;
            const isBlue = label.tone === 'blue';

            return (
              <Label
                key={label.id}
                x={label.x}
                y={label.y}
                offsetX={label.alignRight ? estimatedWidth : estimatedWidth / 2}
                offsetY={10}
                listening={false}
              >
                <Tag
                  fill={isBlue
                    ? (label.active ? '#e2f7fb' : '#f4fdff')
                    : (label.active ? '#ffffff' : '#f4f8f2')}
                  opacity={label.active ? 0.96 : 0.86}
                  cornerRadius={4}
                  stroke={isBlue
                    ? (label.active ? '#4cbcd6' : '#93d6e5')
                    : (label.active ? '#5f9270' : '#b7cbb8')}
                  strokeWidth={1}
                />
                <Text
                  text={label.text}
                  fontSize={11}
                  fontStyle={label.active ? 'bold' : 'normal'}
                  padding={4}
                  fill={isBlue
                    ? '#000000'
                    : (label.active ? '#1d4c2a' : '#3c5f44')}
                  fontFamily="Segoe UI, sans-serif"
                />
              </Label>
            );
          })}
        </Layer>
      </Stage>

      <div className="canvas-info-box" aria-live="off">
        <div className="canvas-info-title">{infoBox.title}</div>
        <div className="canvas-info-rows">
          {infoBox.rows.map((row) => (
            <div key={row.label} className="canvas-info-row">
              <span className="canvas-info-label">{row.label}</span>
              <span className="canvas-info-value">{row.value}</span>
            </div>
          ))}
        </div>
        {infoBox.hint ? <div className="canvas-info-hint">{infoBox.hint}</div> : null}
      </div>
    </div>
  );
}
