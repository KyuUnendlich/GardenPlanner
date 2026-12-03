import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { KonvaEventObject } from 'konva/lib/Node';
import { Circle, Layer, Line, Rect, Stage, Text } from 'react-konva';
import { approximateCoverageM2, getBloomingPlants, halfMonthLabel } from '../lib/bloom';
import { createId } from '../lib/id';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantInstance, Point, ZoneKind } from '../types/garden';

const zoneColors: Record<ZoneKind, string> = {
  grass: '#a9d07a',
  flowerbed: '#b87a4b',
  path: '#d6cfbd',
  soil: '#8a6244',
  water: '#79b8d6',
  paved: '#b9b7af',
  inaccessible: '#8e9491',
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

type PlanCanvasProps = {
  zoom: number;
  onZoomChange: (value: number) => void;
  onCursorChange: (point: Point | null) => void;
};

export default function PlanCanvas({ zoom, onZoomChange, onCursorChange }: PlanCanvasProps) {
  const plan = useGardenStore((state) => state.plan);
  const addZone = useGardenStore((state) => state.addZone);
  const updateZonePoint = useGardenStore((state) => state.updateZonePoint);
  const moveZone = useGardenStore((state) => state.moveZone);
  const deleteZone = useGardenStore((state) => state.deleteZone);
  const addPlant = useGardenStore((state) => state.addPlant);
  const updatePlant = useGardenStore((state) => state.updatePlant);
  const deletePlant = useGardenStore((state) => state.deletePlant);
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
  const selectedZoneId = useEditorStore((state) => state.selectedZoneId);
  const selectedPlantId = useEditorStore((state) => state.selectedPlantId);
  const selectedSpeciesId = useEditorStore((state) => state.selectedSpeciesId);
  const draftPoints = useEditorStore((state) => state.draftPoints);
  const addDraftPoint = useEditorStore((state) => state.addDraftPoint);
  const finishDraft = useEditorStore((state) => state.finishDraft);
  const cancelDraft = useEditorStore((state) => state.cancelDraft);
  const copySelection = useEditorStore((state) => state.copySelection);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const duplicateSelection = useEditorStore((state) => state.duplicateSelection);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);
  const setSelectedSpeciesId = useEditorStore((state) => state.setSelectedSpeciesId);
  const setTool = useEditorStore((state) => state.setTool);

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 900, height: 650 });
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);
  const [rectangleStart, setRectangleStart] = useState<Point | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panStart, setPanStart] = useState<{ pointerX: number; pointerY: number; originX: number; originY: number } | null>(null);
  const [zoneDragOffset, setZoneDragOffset] = useState<{ zoneId: string; dx: number; dy: number } | null>(null);
  const [plantDragOffset, setPlantDragOffset] = useState<{ plantId: string; dx: number; dy: number } | null>(null);
  const [plantRadiusPreview, setPlantRadiusPreview] = useState<{ plantId: string; radiusCm: number } | null>(null);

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

  function getPointerCm(event: KonvaEventObject<MouseEvent>): Point {
    const pointer = event.target.getStage()?.getPointerPosition();

    if (!pointer) {
      return { x: 0, y: 0 };
    }

    const raw = {
      x: (pointer.x - origin.x) / pxPerCm,
      y: (pointer.y - origin.y) / pxPerCm,
    };

    return snap({
      x: Math.max(0, Math.min(plan.widthCm, raw.x)),
      y: Math.max(0, Math.min(plan.heightCm, raw.y)),
    });
  }

  function handleDeleteSelection() {
    if (selectedPlantId && plan.plants.some((plant) => plant.id === selectedPlantId)) {
      deletePlant(selectedPlantId);
      setSelectedPlantId(null);
      return;
    }

    if (
      zoneEditingEnabled
      && selectedZoneId
      && plan.zones.some((zone) => zone.id === selectedZoneId)
    ) {
      deleteZone(selectedZoneId);
      setSelectedZoneId(null);
    }
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;

      if (
        target instanceof HTMLInputElement
        || target instanceof HTMLSelectElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable)
        || document.querySelector('.modal-backdrop')
      ) {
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
        cancelDraft();
        setRectangleStart(null);
        setPlantDragOffset(null);
        setPlantRadiusPreview(null);

        setSelectedSpeciesId(null);
        setTool('select');
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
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
    deletePlant,
    deleteZone,
    selectedPlantId,
    selectedZoneId,
    selectedSpeciesId,
    tool,
    setSelectedPlantId,
    setSelectedZoneId,
    setSelectedSpeciesId,
    setTool,
  ]);

  function handleStageClick(event: KonvaEventObject<MouseEvent>) {
    if (tool === 'plant') {
      if (selectedSpecies) {
        const point = getPointerCm(event);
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
        addDraftPoint(getPointerCm(event));
      }

      return;
    }

    if (tool === 'select' && event.target === event.target.getStage()) {
      setSelectedZoneId(null);
      setSelectedPlantId(null);
    }
  }

  function handleStageMouseDown(event: KonvaEventObject<MouseEvent>) {
    if (tool === 'rectangle') {
      if (zoneEditingEnabled) {
        setRectangleStart(getPointerCm(event));
      }

      return;
    }

    if (tool === 'select' && event.target === event.target.getStage()) {
      const pointer = event.target.getStage()?.getPointerPosition();

      if (pointer) {
        setPanStart({
          pointerX: pointer.x,
          pointerY: pointer.y,
          originX: pan.x,
          originY: pan.y,
        });
      }
    }
  }

  function handleStageMouseMove(event: KonvaEventObject<MouseEvent>) {
    if (tool === 'select' && panStart) {
      const pointer = event.target.getStage()?.getPointerPosition();

      if (pointer) {
        setPan({
          x: panStart.originX + pointer.x - panStart.pointerX,
          y: panStart.originY + pointer.y - panStart.pointerY,
        });
      }

      return;
    }

    const point = getPointerCm(event);
    setHoverPoint(point);
    onCursorChange(point);
  }

  function handleStageMouseUp(event: KonvaEventObject<MouseEvent>) {
    if (panStart) {
      setPanStart(null);
      return;
    }

    if (!zoneEditingEnabled || tool !== 'rectangle' || !rectangleStart) {
      return;
    }

    const end = getPointerCm(event);
    const minimumSide = Math.max(10, gridSizeCm);

    if (Math.abs(end.x - rectangleStart.x) >= minimumSide && Math.abs(end.y - rectangleStart.y) >= minimumSide) {
      addZone({
        id: createId('zone'),
        kind: zoneKind,
        smooth: false,
        points: [
          { x: rectangleStart.x, y: rectangleStart.y },
          { x: end.x, y: rectangleStart.y },
          { x: end.x, y: end.y },
          { x: rectangleStart.x, y: end.y },
        ],
      });
      setTool('select');
    }

    setRectangleStart(null);
  }

  function handleStageWheel(event: KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault();

    const factor = Math.exp(-event.evt.deltaY * 0.0015);
    const nextZoom = Math.max(0.4, Math.min(3, Number((zoom * factor).toFixed(2))));
    const pointer = event.target.getStage()?.getPointerPosition();

    if (pointer) {
      const cm = {
        x: (pointer.x - origin.x) / pxPerCm,
        y: (pointer.y - origin.y) / pxPerCm,
      };
      const nextBaseOrigin = getBaseOrigin(nextZoom);
      const nextPxPerCm = fitPxPerCm * nextZoom;

      setPan({
        x: pointer.x - cm.x * nextPxPerCm - nextBaseOrigin.x,
        y: pointer.y - cm.y * nextPxPerCm - nextBaseOrigin.y,
      });
    }

    onZoomChange(nextZoom);
  }

  function handleZoneDragEnd(zoneId: string, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;
    setZoneDragOffset(null);

    const rawDx = event.target.x() / pxPerCm;
    const rawDy = event.target.y() / pxPerCm;
    event.target.position({ x: 0, y: 0 });

    if (rawDx === 0 && rawDy === 0) {
      return;
    }

    const delta = snap({ x: rawDx, y: rawDy });
    moveZone(zoneId, delta.x, delta.y);
  }

  function handlePlantDragEnd(plant: PlantInstance, event: KonvaEventObject<DragEvent>) {
    event.cancelBubble = true;
    setPlantDragOffset(null);

    const raw = {
      x: event.target.x() / pxPerCm,
      y: event.target.y() / pxPerCm,
    };
    const next = snap({
      x: Math.max(0, Math.min(plan.widthCm, raw.x)),
      y: Math.max(0, Math.min(plan.heightCm, raw.y)),
    });
    event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });

    if (next.x !== plant.xCm || next.y !== plant.yCm) {
      updatePlant(plant.id, { xCm: next.x, yCm: next.y });
    }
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
  const gridOverlayOpacity = Math.max(0, Math.min(1, gridOpacity - 1));
  const selectedSpecies = selectedSpeciesId ? speciesById.get(selectedSpeciesId) ?? null : null;
  const placementPreviewColor = selectedSpecies
    ? selectedHalfMonth !== null && !selectedSpecies.bloomHalfMonths.includes(selectedHalfMonth)
      ? '#aeb7ae'
      : selectedSpecies.color
    : '#d95f55';
  const selectedZone = zoneEditingEnabled
    ? plan.zones.find((zone) => zone.id === selectedZoneId) ?? null
    : null;
  const selectedPlant = plan.plants.find((plant) => plant.id === selectedPlantId) ?? null;
  const activePlantDrag = selectedPlant && plantDragOffset?.plantId === selectedPlant.id ? plantDragOffset : null;
  const activePlantRadius = selectedPlant && plantRadiusPreview?.plantId === selectedPlant.id
    ? Math.max(5, plantRadiusPreview.radiusCm)
    : selectedPlant?.radiusCm ?? 0;
  const selectedPlantX = selectedPlant ? selectedPlant.xCm * pxPerCm + (activePlantDrag?.dx ?? 0) : 0;
  const selectedPlantY = selectedPlant ? selectedPlant.yCm * pxPerCm + (activePlantDrag?.dy ?? 0) : 0;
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

  return (
    <div
      className="canvas-scroll"
      ref={containerRef}
      style={{
        cursor: tool === 'select'
          ? (panStart ? 'grabbing' : 'grab')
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
          setPanStart(null);
          setHoverPoint(null);
          onCursorChange(null);
        }}
      >
        <Layer x={origin.x} y={origin.y}>
              <Rect
                width={widthPx}
                height={heightPx}
                fill="#f6f3e8"
                stroke="#315b35"
                strokeWidth={2}
                listening={false}
              />

              {showGrid
                ? gridXs.map((x, index) => (
                    <Line
                      key={`grid-x-${x}`}
                      points={[x * pxPerCm, 0, x * pxPerCm, heightPx]}
                      stroke={getGridStroke(index % 5 === 0 ? '#cbd8c3' : '#e2e8dd', gridOpacity)}
                      strokeWidth={1}
                      opacity={Math.min(1, gridOpacity)}
                      listening={false}
                    />
                  ))
                : null}
              {showGrid
                ? gridYs.map((y, index) => (
                    <Line
                      key={`grid-y-${y}`}
                      points={[0, y * pxPerCm, widthPx, y * pxPerCm]}
                      stroke={getGridStroke(index % 5 === 0 ? '#cbd8c3' : '#e2e8dd', gridOpacity)}
                      strokeWidth={1}
                      opacity={Math.min(1, gridOpacity)}
                      listening={false}
                    />
                  ))
                : null}

              {plan.zones.map((zone) => {
                const isSelected = zone.id === selectedZoneId;

                return (
                  <Line
                    key={zone.id}
                    points={toPixels(zone.points)}
                    closed
                    bezier={zone.smooth}
                    tension={zone.smooth ? 0.45 : 0}
                    fill={zoneColors[zone.kind]}
                    opacity={isSelected ? 0.95 : 0.78}
                    stroke={isSelected ? '#174c1c' : '#315b35'}
                    strokeWidth={isSelected ? 3 : 1}
                    draggable={zoneEditingEnabled && tool === 'select'}
                    listening={zoneEditingEnabled && tool === 'select'}
                    onMouseDown={(event) => {
                      if (!zoneEditingEnabled) {
                        return;
                      }

                      event.cancelBubble = true;
                      setSelectedZoneId(zone.id);
                    }}
                    onClick={(event) => {
                      if (!zoneEditingEnabled) {
                        return;
                      }

                      event.cancelBubble = true;
                      setSelectedZoneId(zone.id);
                    }}
                    onDragMove={(event) => {
                      if (zoneEditingEnabled) {
                        setZoneDragOffset({ zoneId: zone.id, dx: event.target.x(), dy: event.target.y() });
                      }
                    }}
                    onDragEnd={(event) => {
                      if (zoneEditingEnabled) {
                        handleZoneDragEnd(zone.id, event);
                      }
                    }}
                  />
                );
              })}

              {showGrid && gridOverlayOpacity > 0
                ? gridXs.map((x, index) => (
                    <Line
                      key={`grid-overlay-x-${x}`}
                      points={[x * pxPerCm, 0, x * pxPerCm, heightPx]}
                      stroke={getGridStroke(index % 5 === 0 ? '#cbd8c3' : '#e2e8dd', gridOpacity)}
                      strokeWidth={1}
                      opacity={gridOverlayOpacity}
                      listening={false}
                    />
                  ))
                : null}
              {showGrid && gridOverlayOpacity > 0
                ? gridYs.map((y, index) => (
                    <Line
                      key={`grid-overlay-y-${y}`}
                      points={[0, y * pxPerCm, widthPx, y * pxPerCm]}
                      stroke={getGridStroke(index % 5 === 0 ? '#cbd8c3' : '#e2e8dd', gridOpacity)}
                      strokeWidth={1}
                      opacity={gridOverlayOpacity}
                      listening={false}
                    />
                  ))
                : null}

              {plan.plants.map((plant) => {
                const plantSpecies = speciesById.get(plant.speciesId);
                const isSelected = plant.id === selectedPlantId;
                const activeDrag = plantDragOffset?.plantId === plant.id ? plantDragOffset : null;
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

                const centerX = plant.xCm * pxPerCm + (activeDrag?.dx ?? 0);
                const centerY = plant.yCm * pxPerCm + (activeDrag?.dy ?? 0);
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
                      draggable={tool === 'select'}
                      listening={tool === 'select'}
                      onMouseDown={(event) => {
                        event.cancelBubble = true;
                        setSelectedPlantId(plant.id);
                      }}
                      onClick={(event) => {
                        event.cancelBubble = true;
                        setSelectedPlantId(plant.id);
                      }}
                      onDragStart={(event) => {
                        event.cancelBubble = true;
                        setSelectedPlantId(plant.id);
                      }}
                      onDragMove={(event) =>
                        setPlantDragOffset({
                          plantId: plant.id,
                          dx: event.target.x() - plant.xCm * pxPerCm,
                          dy: event.target.y() - plant.yCm * pxPerCm,
                        })
                      }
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
                ? selectedZone.points.map((point, index) => {
                    const activeDrag = zoneDragOffset?.zoneId === selectedZone.id ? zoneDragOffset : null;

                    return (
                      <Circle
                        key={`handle-${selectedZone.id}-${index}`}
                        x={point.x * pxPerCm + (activeDrag?.dx ?? 0)}
                        y={point.y * pxPerCm + (activeDrag?.dy ?? 0)}
                        radius={6}
                        fill="#ffffff"
                        stroke="#174c1c"
                        strokeWidth={2}
                        draggable
                        onClick={(event) => {
                          event.cancelBubble = true;
                        }}
                        onDragStart={(event) => {
                          event.cancelBubble = true;
                        }}
                        onDragEnd={(event) => {
                          const next = snap({
                            x: event.target.x() / pxPerCm,
                            y: event.target.y() / pxPerCm,
                          });
                          event.target.position({ x: next.x * pxPerCm, y: next.y * pxPerCm });
                          updateZonePoint(selectedZone.id, index, next);
                        }}
                      />
                    );
                  })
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

              <Text
                text={
                  selectedHalfMonth === null
                    ? (showGrid ? `Grid ${gridSizeCm} cm · ${snapToGrid ? 'snap on' : 'snap off'}` : 'Grid hidden')
                    : `Bloom ${halfMonthLabel(selectedHalfMonth)} · ${bloomingPlants.length} blooming · ~${bloomCoverage.toFixed(1)} m²`
                }
                x={12}
                y={Math.max(12, heightPx - 26)}
                fill="#315b35"
                fontSize={14}
                listening={false}
              />
        </Layer>
      </Stage>
    </div>
  );
}
