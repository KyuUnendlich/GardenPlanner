import { useEffect, useRef } from 'react';
import { approximateCoverageM2, getBloomingPlants, halfMonthCount, halfMonthLabel } from '../lib/bloom';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { ZoneKind } from '../types/garden';

const zoneKinds: ZoneKind[] = ['grass', 'flowerbed', 'path', 'soil', 'water', 'paved', 'inaccessible'];

const zoneLabels: Record<ZoneKind, string> = {
  grass: 'Grass / lawn',
  flowerbed: 'Flower bed',
  path: 'Path',
  soil: 'Soil',
  water: 'Water',
  paved: 'Paved',
  inaccessible: 'Inaccessible',
};

type PlanSidebarProps = {
  zoom: number;
  onZoomChange: (value: number) => void;
};

function clampDimension(value: number): number {
  if (!Number.isFinite(value)) {
    return 100;
  }

  return Math.max(100, Math.min(20000, Math.round(value)));
}

export default function PlanSidebar({ zoom, onZoomChange }: PlanSidebarProps) {
  const plan = useGardenStore((state) => state.plan);
  const setPlanName = useGardenStore((state) => state.setPlanName);
  const setGardenSize = useGardenStore((state) => state.setGardenSize);
  const updateZone = useGardenStore((state) => state.updateZone);
  const deleteZone = useGardenStore((state) => state.deleteZone);
  const updatePlant = useGardenStore((state) => state.updatePlant);
  const deletePlant = useGardenStore((state) => state.deletePlant);
  const species = usePlantStore((state) => state.species);

  const zoneKind = useEditorStore((state) => state.zoneKind);
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);
  const showGrid = useEditorStore((state) => state.showGrid);
  const snapToGrid = useEditorStore((state) => state.snapToGrid);
  const showPlantNames = useEditorStore((state) => state.showPlantNames);
  const selectedHalfMonth = useEditorStore((state) => state.selectedHalfMonth);
  const selectedZoneId = useEditorStore((state) => state.selectedZoneId);
  const selectedPlantId = useEditorStore((state) => state.selectedPlantId);
  const setZoneKind = useEditorStore((state) => state.setZoneKind);
  const setGridSizeCm = useEditorStore((state) => state.setGridSizeCm);
  const setShowGrid = useEditorStore((state) => state.setShowGrid);
  const setSnapToGrid = useEditorStore((state) => state.setSnapToGrid);
  const setShowPlantNames = useEditorStore((state) => state.setShowPlantNames);
  const setSelectedHalfMonth = useEditorStore((state) => state.setSelectedHalfMonth);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);

  const bloomSelectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const element = bloomSelectRef.current;

    if (!element) {
      return;
    }

    function handleWheel(event: WheelEvent) {
      if (event.deltaY === 0) {
        return;
      }

      event.preventDefault();

      const direction = event.deltaY > 0 ? 1 : -1;
      const current = selectedHalfMonth ?? (direction > 0 ? -1 : halfMonthCount);
      setSelectedHalfMonth((current + direction + halfMonthCount) % halfMonthCount);
    }

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [selectedHalfMonth, setSelectedHalfMonth]);

  const bloomingPlants = getBloomingPlants(plan, species, selectedHalfMonth);
  const bloomCoverage = approximateCoverageM2(bloomingPlants);
  const selectedZone = plan.zones.find((zone) => zone.id === selectedZoneId) ?? null;
  const selectedPlant = plan.plants.find((plant) => plant.id === selectedPlantId) ?? null;
  const selectedSpecies = selectedPlant
    ? species.find((record) => record.id === selectedPlant.speciesId) ?? null
    : null;

  function handleDeleteZone() {
    if (!selectedZone) {
      return;
    }

    deleteZone(selectedZone.id);
    setSelectedZoneId(null);
  }

  function handleDeletePlant() {
    if (!selectedPlant) {
      return;
    }

    deletePlant(selectedPlant.id);
    setSelectedPlantId(null);
  }

  return (
    <aside className="inspector" aria-label="Properties panel">
      <section className="inspector-section">
        <h2>Plan</h2>
        <label className="field">
          <span>Name</span>
          <input value={plan.name} onChange={(event) => setPlanName(event.target.value)} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Width (cm)</span>
            <input
              type="number"
              min={100}
              max={20000}
              step={50}
              value={plan.widthCm}
              onChange={(event) => setGardenSize(clampDimension(Number(event.target.value)), plan.heightCm)}
            />
          </label>
          <label className="field">
            <span>Height (cm)</span>
            <input
              type="number"
              min={100}
              max={20000}
              step={50}
              value={plan.heightCm}
              onChange={(event) => setGardenSize(plan.widthCm, clampDimension(Number(event.target.value)))}
            />
          </label>
        </div>
      </section>

      <section className="inspector-section">
        <h2>View</h2>
        <label className="field">
          <span>Zoom · {Math.round(zoom * 100)}%</span>
          <input
            type="range"
            min={0.4}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(event) => onZoomChange(Number(event.target.value))}
          />
        </label>
        <label className="field">
          <span>Grid (cm)</span>
          <input
            type="number"
            min={10}
            max={500}
            step={10}
            value={gridSizeCm}
            onChange={(event) => setGridSizeCm(Math.max(10, Math.min(500, Number(event.target.value) || 10)))}
          />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.target.checked)} />
          <span>Show grid</span>
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={snapToGrid}
            onChange={(event) => setSnapToGrid(event.target.checked)}
          />
          <span>Snap points to grid</span>
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={showPlantNames}
            onChange={(event) => setShowPlantNames(event.target.checked)}
          />
          <span>Show plant names</span>
        </label>
      </section>

      <section className="inspector-section">
        <h2>Bloom view</h2>
        <label className="field">
          <span>Half-month</span>
          <select
            ref={bloomSelectRef}
            value={selectedHalfMonth ?? ''}
            onChange={(event) =>
              setSelectedHalfMonth(event.target.value === '' ? null : Number(event.target.value))
            }
          >
            <option value="">Off · normal colors</option>
            {Array.from({ length: halfMonthCount }, (_, index) => (
              <option key={index} value={index}>
                {halfMonthLabel(index)}
              </option>
            ))}
          </select>
        </label>
        {selectedHalfMonth === null
          ? <p className="hint">Choose a half-month to highlight blooming plants.</p>
          : (
              <>
                <p className="hint">
                  {bloomingPlants.length} blooming · approx. {bloomCoverage.toFixed(1)} m² coverage
                </p>
                <p className="hint">Blooming plants keep their colors; others are dimmed.</p>
              </>
            )}
      </section>

      <section className="inspector-section">
        <h2>New zone</h2>
        <label className="field">
          <span>Zone type</span>
          <select value={zoneKind} onChange={(event) => setZoneKind(event.target.value as ZoneKind)}>
            {zoneKinds.map((kind) => (
              <option key={kind} value={kind}>
                {zoneLabels[kind]}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          Use the toolbar tools. Rectangle: drag. Polygon/spline: click points, then Enter or the check icon.
        </p>
      </section>

      <section className="inspector-section">
        <h2>Selected zone</h2>
        {selectedZone
          ? (
              <>
                <label className="field">
                  <span>Type</span>
                  <select
                    value={selectedZone.kind}
                    onChange={(event) => updateZone(selectedZone.id, { kind: event.target.value as ZoneKind })}
                  >
                    {zoneKinds.map((kind) => (
                      <option key={kind} value={kind}>
                        {zoneLabels[kind]}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="hint">
                  {selectedZone.smooth ? 'Spline' : 'Polygon'} · {selectedZone.points.length} points
                </p>
                <button type="button" className="text-danger" onClick={handleDeleteZone}>
                  Delete zone
                </button>
              </>
            )
          : <p className="hint">Click a zone on the canvas to edit it.</p>}
      </section>

      <section className="inspector-section">
        <h2>Selected plant</h2>
        {selectedPlant
          ? (
              <>
                <p className="hint">
                  {selectedSpecies?.name ?? 'Unknown plant'} · X {Math.round(selectedPlant.xCm)} cm · Y {Math.round(selectedPlant.yCm)} cm
                </p>
                <label className="field">
                  <span>Radius (cm)</span>
                  <input
                    type="number"
                    min={5}
                    value={selectedPlant.radiusCm}
                    onChange={(event) =>
                      updatePlant(selectedPlant.id, {
                        radiusCm: Math.max(5, Number(event.target.value) || 5),
                      })
                    }
                  />
                </label>
                <p className="hint">Height {selectedPlant.heightCm} cm · drag the side handle to resize.</p>
                <button type="button" className="text-danger" onClick={handleDeletePlant}>
                  Delete plant
                </button>
              </>
            )
          : <p className="hint">Click a plant on the canvas to edit it.</p>}
      </section>
    </aside>
  );
}
