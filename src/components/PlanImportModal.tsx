import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, X } from 'lucide-react';
import { Circle, Layer, Line, Rect, Stage } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { loadPlan } from '../lib/planRepository';
import type { PlanSummary } from '../lib/planRepository';
import { sortZonesByPriority } from '../lib/zonePriority';
import { usePlantStore } from '../store/usePlantStore';
import type { GardenPlan, PlantSpecies, ZoneKind } from '../types/garden';

const zoneColors: Record<ZoneKind, string> = {
  grass: '#aeca8c',
  flowerbed: '#aa7e5c',
  path: '#d4cfc2',
  soil: '#81644f',
  water: '#86b4c9',
  paved: '#b8b7b1',
  inaccessible: '#8f9391',
};

type ImportKind = 'both' | 'zones' | 'plants';

type PlanImportModalProps = {
  plans: PlanSummary[];
  currentPlanId: string;
  onClose: () => void;
  onImport: (sourcePlan: GardenPlan, zoneIds: string[], plantIds: string[]) => Promise<void>;
};

type Marquee = { x1: number; y1: number; x2: number; y2: number };

type ViewTransform = { scale: number; x: number; y: number };

type PanState = { startX: number; startY: number; originX: number; originY: number };

function getPreviewSize() {
  return {
    width: Math.min(1100, Math.max(480, window.innerWidth - 180)),
    height: Math.min(540, Math.max(200, window.innerHeight - 460)),
  };
}

function fitView(plan: GardenPlan | null, size: { width: number; height: number }): ViewTransform {
  if (!plan) {
    return { scale: 1, x: 0, y: 0 };
  }

  const scale = Math.min(
    (size.width - 32) / Math.max(100, plan.widthCm),
    (size.height - 32) / Math.max(100, plan.heightCm),
  );

  return {
    scale,
    x: (size.width - plan.widthCm * scale) / 2,
    y: (size.height - plan.heightCm * scale) / 2,
  };
}

type DragState = {
  startX: number;
  startY: number;
  shift: boolean;
  zoneId: string | null;
  plantId: string | null;
  moved: boolean;
};

export default function PlanImportModal({
  plans,
  currentPlanId,
  onClose,
  onImport,
}: PlanImportModalProps) {
  const species = usePlantStore((state) => state.species);
  const availablePlans = plans.filter((entry) => entry.id !== currentPlanId);
  const [sourceId, setSourceId] = useState(availablePlans[0]?.id ?? '');
  const [sourcePlan, setSourcePlan] = useState<GardenPlan | null>(null);
  const [importKind, setImportKind] = useState<ImportKind>('both');
  const [selectedZoneIds, setSelectedZoneIds] = useState<string[]>([]);
  const [selectedPlantIds, setSelectedPlantIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Choose a source plan');
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const [previewSize, setPreviewSize] = useState(getPreviewSize);
  const [view, setView] = useState<ViewTransform>(() => fitView(null, getPreviewSize()));
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const marqueeRef = useRef<Marquee | null>(null);
  const panRef = useRef<PanState | null>(null);
  const spaceHeldRef = useRef(false);
  marqueeRef.current = marquee;

  const includeZones = importKind === 'both' || importKind === 'zones';
  const includePlants = importKind === 'both' || importKind === 'plants';

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
      if (event.code === 'Space' && !event.repeat) {
        const target = event.target;
        if (!(target instanceof HTMLElement && target.closest('button, input, select'))) {
          event.preventDefault();
        }
        spaceHeldRef.current = true;
        setSpaceHeld(true);
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.code === 'Space') {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    }

    function handleBlur() {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [busy, onClose]);

  useEffect(() => {
    function handleResize() {
      setPreviewSize(getPreviewSize());
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!sourceId) {
      setSourcePlan(null);
      return;
    }

    let cancelled = false;
    setBusy(true);
    setStatus('Loading source plan...');

    void (async () => {
      try {
        const loaded = await loadPlan(sourceId);
        if (cancelled) {
          return;
        }
        setSourcePlan(loaded);
        setSelectedZoneIds([]);
        setSelectedPlantIds([]);
        setMarquee(null);
        dragRef.current = null;
        setStatus(loaded ? `Select parts of "${loaded.name}" to import` : 'Plan not found');
      } catch (error) {
        if (!cancelled) {
          setStatus(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) {
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  useEffect(() => {
    setView(fitView(sourcePlan, previewSize));
  }, [sourcePlan, previewSize]);

  const speciesById = useMemo(
    () => new Map(species.map((record) => [record.id, record])),
    [species],
  );
  const sortedZones = useMemo(
    () => (sourcePlan ? sortZonesByPriority(sourcePlan.zones) : []),
    [sourcePlan],
  );
  const scale = view.scale;
  const offsetX = view.x;
  const offsetY = view.y;
  const baseScale = sourcePlan ? fitView(sourcePlan, previewSize).scale : 1;
  const minScale = baseScale * 0.5;
  const maxScale = baseScale * 12;
  const zoomPercent = Math.round((scale / baseScale) * 100);

  function handleImportKindChange(next: ImportKind) {
    setImportKind(next);
    if (next === 'plants') {
      setSelectedZoneIds([]);
    } else if (next === 'zones') {
      setSelectedPlantIds([]);
    }
  }

  function toggleZone(zoneId: string, additive: boolean) {
    if (!includeZones) {
      return;
    }

    setSelectedZoneIds((current) => {
      if (current.includes(zoneId)) {
        return additive ? current.filter((id) => id !== zoneId) : [];
      }
      return additive ? [...current, zoneId] : [zoneId];
    });
    if (!additive) {
      setSelectedPlantIds([]);
    }
  }

  function togglePlant(plantId: string, additive: boolean) {
    if (!includePlants) {
      return;
    }

    setSelectedPlantIds((current) => {
      if (current.includes(plantId)) {
        return additive ? current.filter((id) => id !== plantId) : [];
      }
      return additive ? [...current, plantId] : [plantId];
    });
    if (!additive) {
      setSelectedZoneIds([]);
    }
  }

  function applyMarqueeSelection(rect: Marquee, additive: boolean) {
    if (!sourcePlan) {
      return;
    }

    const left = Math.min(rect.x1, rect.x2);
    const right = Math.max(rect.x1, rect.x2);
    const top = Math.min(rect.y1, rect.y2);
    const bottom = Math.max(rect.y1, rect.y2);
    const zoneIds: string[] = [];
    const plantIds: string[] = [];

    if (includeZones) {
      for (const zone of sourcePlan.zones) {
        if (zone.points.length === 0) {
          continue;
        }
        const screenPoints = zone.points.map((point) => ({
          x: offsetX + point.x * scale,
          y: offsetY + point.y * scale,
        }));
        const minX = Math.min(...screenPoints.map((point) => point.x));
        const maxX = Math.max(...screenPoints.map((point) => point.x));
        const minY = Math.min(...screenPoints.map((point) => point.y));
        const maxY = Math.max(...screenPoints.map((point) => point.y));

        if (minX <= right && maxX >= left && minY <= bottom && maxY >= top) {
          zoneIds.push(zone.id);
        }
      }
    }

    if (includePlants) {
      for (const plant of sourcePlan.plants) {
        const cx = offsetX + plant.xCm * scale;
        const cy = offsetY + plant.yCm * scale;
        const radius = Math.max(5, plant.radiusCm) * scale;
        const closestX = Math.max(left, Math.min(cx, right));
        const closestY = Math.max(top, Math.min(cy, bottom));

        if (Math.hypot(cx - closestX, cy - closestY) <= radius) {
          plantIds.push(plant.id);
        }
      }
    }

    setSelectedZoneIds((current) =>
      additive ? Array.from(new Set([...current, ...zoneIds])) : zoneIds,
    );
    setSelectedPlantIds((current) =>
      additive ? Array.from(new Set([...current, ...plantIds])) : plantIds,
    );
  }

  useEffect(() => {
    function handleWindowMouseUp() {
      if (panRef.current) {
        panRef.current = null;
        setPanning(false);
      }

      const drag = dragRef.current;
      if (!drag) {
        return;
      }
      dragRef.current = null;

      const rect = marqueeRef.current;
      if (drag.moved && rect) {
        applyMarqueeSelection(rect, drag.shift);
        setMarquee(null);
        return;
      }

      if (drag.zoneId) {
        toggleZone(drag.zoneId, drag.shift);
      } else if (drag.plantId) {
        togglePlant(drag.plantId, drag.shift);
      }
      setMarquee(null);
    }

    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  });

  function zoomAt(factor: number, pivot: { x: number; y: number }) {
    if (!sourcePlan) {
      return;
    }

    setView((current) => {
      const nextScale = Math.min(maxScale, Math.max(minScale, current.scale * factor));
      const ratio = nextScale / current.scale;
      return {
        scale: nextScale,
        x: pivot.x - (pivot.x - current.x) * ratio,
        y: pivot.y - (pivot.y - current.y) * ratio,
      };
    });
  }

  function handleStageWheel(event: KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault();
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) {
      return;
    }

    zoomAt(event.evt.deltaY < 0 ? 1.15 : 1 / 1.15, pointer);
  }

  function handleStageMouseDown(event: KonvaEventObject<MouseEvent>) {
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) {
      return;
    }

    if (event.evt.button !== 0 || spaceHeldRef.current) {
      event.evt.preventDefault();
      panRef.current = {
        startX: pointer.x,
        startY: pointer.y,
        originX: view.x,
        originY: view.y,
      };
      setPanning(true);
      return;
    }

    event.evt.preventDefault();
    const targetName = event.target.name();
    const targetId = event.target.id();
    dragRef.current = {
      startX: pointer.x,
      startY: pointer.y,
      shift: event.evt.shiftKey,
      zoneId: targetName.includes('import-zone') ? targetId : null,
      plantId: targetName.includes('import-plant') ? targetId : null,
      moved: false,
    };
    setMarquee(null);
  }

  function handleStageMouseMove(event: KonvaEventObject<MouseEvent>) {
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) {
      return;
    }

    const pan = panRef.current;
    if (pan) {
      setView((current) => ({
        ...current,
        x: pan.originX + pointer.x - pan.startX,
        y: pan.originY + pointer.y - pan.startY,
      }));
      return;
    }

    const drag = dragRef.current;
    if (!drag) {
      return;
    }

    if (Math.hypot(pointer.x - drag.startX, pointer.y - drag.startY) > 3) {
      drag.moved = true;
      setMarquee({ x1: drag.startX, y1: drag.startY, x2: pointer.x, y2: pointer.y });
    }
  }

  async function handleImport() {
    if (!sourcePlan || selectedZoneIds.length + selectedPlantIds.length === 0) {
      return;
    }

    setBusy(true);
    setStatus('Importing...');

    try {
      await onImport(sourcePlan, selectedZoneIds, selectedPlantIds);
      onClose();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  const activeSelectionCount = selectedZoneIds.length + selectedPlantIds.length;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <section
        className="plant-database plan-import-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Import parts from another plan"
      >
        <header className="modal-header">
          <div className="modal-title">
            <ArrowDownToLine size={18} />
            <h2>Import parts from another plan</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="plant-database-body">
          {availablePlans.length === 0
            ? <p className="hint">Save at least one other plan first, then you can import parts from it.</p>
            : (
                <>
                  <label className="field">
                    <span>Source plan</span>
                    <select
                      value={sourceId}
                      disabled={busy}
                      onChange={(event) => setSourceId(event.target.value)}
                    >
                      {availablePlans.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="field import-kind-field">
                    <span>Import</span>
                    <div className="import-kind-toggle" role="group" aria-label="What to import">
                      {(
                        [
                          { id: 'both', label: 'Zones & plants' },
                          { id: 'zones', label: 'Zones only' },
                          { id: 'plants', label: 'Plants only' },
                        ] as const
                      ).map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          className={importKind === option.id ? 'active' : ''}
                          disabled={busy}
                          onClick={() => handleImportKindChange(option.id)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`plan-import-preview${spaceHeld ? ' is-pan-ready' : ''}${panning ? ' is-panning' : ''}`}
                  >
                    {sourcePlan
                      ? (
                          <Stage
                            width={previewSize.width}
                            height={previewSize.height}
                            onMouseDown={handleStageMouseDown}
                            onMouseMove={handleStageMouseMove}
                            onWheel={handleStageWheel}
                            onContextMenu={(event) => event.evt.preventDefault()}
                          >
                            <Layer x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
                              <Rect
                                width={sourcePlan.widthCm}
                                height={sourcePlan.heightCm}
                                fill="#f6f3e8"
                                stroke="#315b35"
                                strokeWidth={2 / scale}
                                listening={false}
                              />
                              {sortedZones.map((zone) => {
                                const isSelected = selectedZoneIds.includes(zone.id);
                                return (
                                  <Line
                                    key={zone.id}
                                    id={zone.id}
                                    name="import-zone"
                                    points={zone.points.flatMap((point) => [point.x, point.y])}
                                    closed
                                    bezier={zone.smooth}
                                    tension={zone.smooth ? 0.45 : 0}
                                    fill={zoneColors[zone.kind]}
                                    stroke={isSelected ? '#174c1c' : '#315b35'}
                                    strokeWidth={(isSelected ? 3 : 1) / scale}
                                    opacity={isSelected ? 0.95 : (includeZones ? 0.78 : 0.12)}
                                    listening={includeZones && !busy}
                                  />
                                );
                              })}
                              {sourcePlan.plants.map((plant) => {
                                const isSelected = selectedPlantIds.includes(plant.id);
                                const record: PlantSpecies | undefined = speciesById.get(plant.speciesId);
                                return (
                                  <Circle
                                    key={plant.id}
                                    id={plant.id}
                                    name="import-plant"
                                    x={plant.xCm}
                                    y={plant.yCm}
                                    radius={Math.max(5, plant.radiusCm)}
                                    fill={record?.color ?? '#d95f55'}
                                    stroke={isSelected ? '#174c1c' : '#7a2f2a'}
                                    strokeWidth={(isSelected ? 3 : 1) / scale}
                                    opacity={isSelected ? 1 : (includePlants ? 0.9 : 0.12)}
                                    listening={includePlants && !busy}
                                  />
                                );
                              })}
                            </Layer>
                            {marquee
                              ? (
                                  <Layer listening={false}>
                                    <Rect
                                      x={Math.min(marquee.x1, marquee.x2)}
                                      y={Math.min(marquee.y1, marquee.y2)}
                                      width={Math.abs(marquee.x2 - marquee.x1)}
                                      height={Math.abs(marquee.y2 - marquee.y1)}
                                      fill="rgba(23, 76, 28, 0.18)"
                                      stroke="#174c1c"
                                      strokeWidth={1.5}
                                      dash={[5, 3]}
                                    />
                                  </Layer>
                                )
                              : null}
                          </Stage>
                        )
                      : <p className="hint">Loading preview...</p>}
                    {sourcePlan
                      ? (
                          <div className="plan-import-zoom-controls">
                            <button
                              type="button"
                              title="Zoom out"
                              aria-label="Zoom out"
                              disabled={busy || scale <= minScale + 0.0001}
                              onClick={() => zoomAt(1 / 1.25, {
                                x: previewSize.width / 2,
                                y: previewSize.height / 2,
                              })}
                            >
                              −
                            </button>
                            <span>{zoomPercent}%</span>
                            <button
                              type="button"
                              title="Zoom in"
                              aria-label="Zoom in"
                              disabled={busy || scale >= maxScale - 0.0001}
                              onClick={() => zoomAt(1.25, {
                                x: previewSize.width / 2,
                                y: previewSize.height / 2,
                              })}
                            >
                              +
                            </button>
                            <button
                              type="button"
                              title="Fit plan to window"
                              disabled={busy}
                              onClick={() => setView(fitView(sourcePlan, previewSize))}
                            >
                              Fit
                            </button>
                          </div>
                        )
                      : null}
                  </div>

                  <p className="hint">
                    Scroll to zoom; drag with the right/middle button or Space to pan. Click or
                    drag a rectangle to select. Shift adds to the selection. Imported parts get new
                    IDs and are centered in the current plan.
                  </p>
                  <div className="plant-row-actions plan-import-actions">
                    <button
                      type="button"
                      className="place-button"
                      disabled={busy || !sourcePlan}
                      onClick={() => {
                        setSelectedZoneIds(includeZones
                          ? sourcePlan?.zones.map((zone) => zone.id) ?? []
                          : []);
                        setSelectedPlantIds(includePlants
                          ? sourcePlan?.plants.map((plant) => plant.id) ?? []
                          : []);
                      }}
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      disabled={busy || activeSelectionCount === 0}
                      onClick={() => {
                        setSelectedZoneIds([]);
                        setSelectedPlantIds([]);
                      }}
                    >
                      Clear selection
                    </button>
                    <button
                      type="button"
                      className="import-button"
                      disabled={busy || !sourcePlan || activeSelectionCount === 0}
                      onClick={() => void handleImport()}
                    >
                      Import
                    </button>
                  </div>
                  <p className="form-status" role="status">{status}</p>
                </>
              )}
        </div>
      </section>
    </div>
  );
}
