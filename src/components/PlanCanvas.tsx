import { useEffect, useMemo, useRef, useState } from 'react';
import type { KonvaEventObject } from 'konva/lib/Node';
import { Circle, Layer, Line, Rect, Stage, Text } from 'react-konva';
import { createId } from '../lib/id';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import type { Point, ZoneKind } from '../types/garden';

const zoneColors: Record<ZoneKind, string> = {
  grass: '#a9d07a',
  flowerbed: '#b87a4b',
  path: '#d6cfbd',
  soil: '#8a6244',
  water: '#79b8d6',
  paved: '#b9b7af',
  inaccessible: '#8e9491',
};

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

  const tool = useEditorStore((state) => state.tool);
  const zoneKind = useEditorStore((state) => state.zoneKind);
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);
  const showGrid = useEditorStore((state) => state.showGrid);
  const snapToGrid = useEditorStore((state) => state.snapToGrid);
  const selectedZoneId = useEditorStore((state) => state.selectedZoneId);
  const draftPoints = useEditorStore((state) => state.draftPoints);
  const addDraftPoint = useEditorStore((state) => state.addDraftPoint);
  const finishDraft = useEditorStore((state) => state.finishDraft);
  const cancelDraft = useEditorStore((state) => state.cancelDraft);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setTool = useEditorStore((state) => state.setTool);

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 900, height: 650 });
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);
  const [rectangleStart, setRectangleStart] = useState<Point | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panStart, setPanStart] = useState<{ pointerX: number; pointerY: number; originX: number; originY: number } | null>(null);
  const [zoneDragOffset, setZoneDragOffset] = useState<{ zoneId: string; dx: number; dy: number } | null>(null);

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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
        return;
      }

      if (event.key === 'Enter') {
        finishDraft();
      }

      if (event.key === 'Escape') {
        cancelDraft();
        setRectangleStart(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [finishDraft, cancelDraft]);

  function handleStageClick(event: KonvaEventObject<MouseEvent>) {
    if (tool === 'polygon' || tool === 'spline') {
      addDraftPoint(getPointerCm(event));
      return;
    }

    if (tool === 'select' && event.target === event.target.getStage()) {
      setSelectedZoneId(null);
    }
  }

  function handleStageMouseDown(event: KonvaEventObject<MouseEvent>) {
    if (tool === 'rectangle') {
      setRectangleStart(getPointerCm(event));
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

    if (tool !== 'rectangle' || !rectangleStart) {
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

  const selectedZone = plan.zones.find((zone) => zone.id === selectedZoneId) ?? null;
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
      style={{ cursor: tool === 'select' ? (panStart ? 'grabbing' : 'grab') : 'crosshair' }}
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
                      stroke={index % 5 === 0 ? '#cbd8c3' : '#e2e8dd'}
                      strokeWidth={1}
                      listening={false}
                    />
                  ))
                : null}
              {showGrid
                ? gridYs.map((y, index) => (
                    <Line
                      key={`grid-y-${y}`}
                      points={[0, y * pxPerCm, widthPx, y * pxPerCm]}
                      stroke={index % 5 === 0 ? '#cbd8c3' : '#e2e8dd'}
                      strokeWidth={1}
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
                    draggable={tool === 'select'}
                    listening={tool === 'select'}
                    onMouseDown={(event) => {
                      event.cancelBubble = true;
                      setSelectedZoneId(zone.id);
                    }}
                    onClick={(event) => {
                      event.cancelBubble = true;
                      setSelectedZoneId(zone.id);
                    }}
                    onDragMove={(event) =>
                      setZoneDragOffset({ zoneId: zone.id, dx: event.target.x(), dy: event.target.y() })
                    }
                    onDragEnd={(event) => handleZoneDragEnd(zone.id, event)}
                  />
                );
              })}

              {plan.plants.map((plant) => (
                <Circle
                  key={plant.id}
                  x={plant.xCm * pxPerCm}
                  y={plant.yCm * pxPerCm}
                  radius={Math.max(3, plant.radiusCm * pxPerCm)}
                  fill="#d95f55"
                  stroke="#7a2f2a"
                  strokeWidth={1}
                  opacity={0.9}
                  listening={false}
                />
              ))}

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
                text={showGrid ? `Grid ${gridSizeCm} cm · ${snapToGrid ? 'snap on' : 'snap off'}` : 'Grid hidden'}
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
