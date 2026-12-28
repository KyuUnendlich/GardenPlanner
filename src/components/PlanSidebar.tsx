import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { approximateCoverageM2, getBloomingPlants, halfMonthCount, halfMonthLabel } from '../lib/bloom';
import { getZoneCombineStaticIssue } from '../lib/zoneGeometry';
import { ZONE_PRIORITY_HINT } from '../lib/zonePriority';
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

type NumberInputProps = {
  value: number;
  min: number;
  max?: number;
  step?: number;
  onCommit: (value: number) => void;
};

function NumberInput({ value, min, max, step, onCommit }: NumberInputProps) {
  function commit(input: HTMLInputElement) {
    const raw = input.value.trim();
    const parsed = Number(raw);
    const next = raw === '' || !Number.isFinite(parsed)
      ? value
      : Math.round(Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min, parsed)) * 100) / 100;

    input.value = String(next);
    if (next !== value) {
      onCommit(next);
    }
  }

  return (
    <input
      key={value}
      type="number"
      min={min}
      max={max}
      step={step}
      defaultValue={value}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => commit(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.stopPropagation();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.stopPropagation();
          event.currentTarget.value = String(value);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

type CollapsibleSectionProps = {
  title: string;
  summary?: string;
  initialOpen?: boolean;
  children: ReactNode;
};

function CollapsibleSection({ title, summary, initialOpen = false, children }: CollapsibleSectionProps) {
  const [open, setOpen] = useState(initialOpen);

  return (
    <section className="inspector-section inspector-collapsible">
      <button
        type="button"
        className="inspector-toggle"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="inspector-toggle-title">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {title}
        </span>
        {summary ? <span className="inspector-summary">{summary}</span> : null}
      </button>
      {open ? <div className="inspector-collapse-body">{children}</div> : null}
    </section>
  );
}

function BloomViewControls() {
  const plan = useGardenStore((state) => state.plan);
  const species = usePlantStore((state) => state.species);
  const selectedHalfMonth = useEditorStore((state) => state.selectedHalfMonth);
  const setSelectedHalfMonth = useEditorStore((state) => state.setSelectedHalfMonth);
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

  return (
    <>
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
        : <p className="hint">{bloomingPlants.length} blooming · approx. {bloomCoverage.toFixed(1)} m²</p>}
    </>
  );
}

type PlanSidebarProps = {
  zoom: number;
  onZoomChange: (value: number) => void;
};

export default function PlanSidebar({ zoom, onZoomChange }: PlanSidebarProps) {
  const plan = useGardenStore((state) => state.plan);
  const setPlanName = useGardenStore((state) => state.setPlanName);
  const setGardenSize = useGardenStore((state) => state.setGardenSize);
  const updateZone = useGardenStore((state) => state.updateZone);
  const updateZones = useGardenStore((state) => state.updateZones);
  const deleteZone = useGardenStore((state) => state.deleteZone);
  const deleteItems = useGardenStore((state) => state.deleteItems);
  const updatePlant = useGardenStore((state) => state.updatePlant);
  const deletePlant = useGardenStore((state) => state.deletePlant);
  const species = usePlantStore((state) => state.species);

  const tool = useEditorStore((state) => state.tool);
  const zoneKind = useEditorStore((state) => state.zoneKind);
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);
  const gridOpacity = useEditorStore((state) => state.gridOpacity);
  const zoneEditingEnabled = useEditorStore((state) => state.zoneEditingEnabled);
  const selectedHalfMonth = useEditorStore((state) => state.selectedHalfMonth);
  const selectedZoneIds = useEditorStore((state) => state.selectedZoneIds);
  const selectedPlantIds = useEditorStore((state) => state.selectedPlantIds);
  const selectedSpeciesId = useEditorStore((state) => state.selectedSpeciesId);
  const setZoneKind = useEditorStore((state) => state.setZoneKind);
  const setGridSizeCm = useEditorStore((state) => state.setGridSizeCm);
  const setGridOpacity = useEditorStore((state) => state.setGridOpacity);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);
  const clearSelection = useEditorStore((state) => state.clearSelection);
  const combineSelectedZones = useEditorStore((state) => state.combineSelectedZones);
  const markZoneCreated = useEditorStore((state) => state.markZoneCreated);

  const selectedZones = zoneEditingEnabled
    ? plan.zones.filter((zone) => selectedZoneIds.includes(zone.id))
    : [];
  const selectedPlants = plan.plants.filter((plant) => selectedPlantIds.includes(plant.id));
  const totalSelected = selectedZones.length + selectedPlants.length;
  const selectedZone = totalSelected === 1 && selectedZones.length === 1 ? selectedZones[0] : null;
  const selectedPlant = totalSelected === 1 && selectedPlants.length === 1 ? selectedPlants[0] : null;
  const selectedSpecies = selectedPlant
    ? species.find((record) => record.id === selectedPlant.speciesId) ?? null
    : null;
  const activePlantSpecies = species.find((record) => record.id === selectedSpeciesId) ?? null;
  const showNewZone = zoneEditingEnabled && selectedZones.length === 0;
  const showPlacePlant = totalSelected === 0 && tool === 'plant';
  const sharedZoneKind = selectedZones.length > 0
    && selectedZones.every((zone) => zone.kind === selectedZones[0].kind)
    ? selectedZones[0].kind
    : '';
  const combineStaticIssue = getZoneCombineStaticIssue(selectedZones, zoneEditingEnabled);

  function handleDeleteZone() {
    if (!zoneEditingEnabled || !selectedZone) {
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

  function handleDeleteMultiple() {
    deleteItems(
      selectedZones.map((zone) => zone.id),
      selectedPlants.map((plant) => plant.id),
    );
    clearSelection();
  }

  return (
    <aside className="inspector" aria-label="Properties panel">
      <CollapsibleSection
        title="Plan"
        summary={`${plan.widthCm} × ${plan.heightCm} cm`}
        initialOpen
      >
        <label className="field">
          <span>Name</span>
          <input value={plan.name} onChange={(event) => setPlanName(event.target.value)} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Length (cm)</span>
            <NumberInput
              min={100}
              max={20000}
              step={50}
              value={plan.widthCm}
              onCommit={(value) => setGardenSize(Math.round(value), plan.heightCm)}
            />
          </label>
          <label className="field">
            <span>Width (cm)</span>
            <NumberInput
              min={100}
              max={20000}
              step={50}
              value={plan.heightCm}
              onCommit={(value) => setGardenSize(plan.widthCm, Math.round(value))}
            />
          </label>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="View & grid"
        summary={`${Math.round(zoom * 100)}% · ${gridSizeCm} cm`}
      >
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
          <NumberInput
            min={10}
            max={500}
            step={10}
            value={gridSizeCm}
            onCommit={setGridSizeCm}
          />
        </label>
        <label className="field">
          <span>Grid opacity · {Math.round(gridOpacity * 100)}%</span>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={gridOpacity}
            onChange={(event) => setGridOpacity(Number(event.target.value))}
          />
        </label>
      </CollapsibleSection>

      <CollapsibleSection
        title="Bloom view"
        summary={selectedHalfMonth === null ? 'Off' : halfMonthLabel(selectedHalfMonth)}
      >
        <BloomViewControls />
      </CollapsibleSection>

      {totalSelected >= 2 ? (
        <section className="inspector-section">
          <h2>Selected objects</h2>
          <p className="hint">
            {totalSelected} objects selected ({selectedZones.length}{' '}
            {selectedZones.length === 1 ? 'zone' : 'zones'},{' '}
            {selectedPlants.length} {selectedPlants.length === 1 ? 'plant' : 'plants'})
          </p>
          {selectedZones.length > 0 && zoneEditingEnabled ? (
            <label className="field">
              <span>Zone type (all zones)</span>
              <select
                value={sharedZoneKind}
                onChange={(event) => {
                  if (event.target.value) {
                    const kind = event.target.value as ZoneKind;
                    updateZones(selectedZones.map((zone) => zone.id), { kind });
                    markZoneCreated(kind);
                  }
                }}
              >
                {sharedZoneKind === '' ? <option value="" disabled>Mixed types</option> : null}
                {zoneKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {zoneLabels[kind]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {selectedZones.length === 2 ? (
            <div className="field">
              <button type="button" className="inspector-action-button" onClick={combineSelectedZones}>
                Combine zones
              </button>
              <p className="hint">
                {combineStaticIssue ?? 'Overlapping or edge-sharing same-type zones merge into one.'}
              </p>
            </div>
          ) : null}
          <button type="button" className="text-danger" onClick={handleDeleteMultiple}>
            Delete selected
          </button>
        </section>
      ) : null}

      {selectedZone ? (
        <section className="inspector-section">
          <h2>Selected zone</h2>
          <label className="field">
            <span>Type</span>
            <select
              value={selectedZone.kind}
              onChange={(event) => {
                const kind = event.target.value as ZoneKind;
                updateZone(selectedZone.id, { kind });
                markZoneCreated(kind);
              }}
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
        </section>
      ) : null}

      {selectedPlant ? (
        <section className="inspector-section">
          <h2>Selected plant</h2>
          <p className="hint">
            {selectedSpecies?.name ?? 'Unknown plant'} · X {Math.round(selectedPlant.xCm)} cm · Y {Math.round(selectedPlant.yCm)} cm
          </p>
          <div className="field-row">
            <label className="field">
              <span>Diameter (cm)</span>
              <NumberInput
                min={10}
                step={5}
                value={Math.round(selectedPlant.radiusCm * 20) / 10}
                onCommit={(value) => updatePlant(selectedPlant.id, { radiusCm: value / 2 })}
              />
            </label>
            <label className="field">
              <span>Height (cm)</span>
              <NumberInput
                min={1}
                step={5}
                value={selectedPlant.heightCm}
                onCommit={(value) => updatePlant(selectedPlant.id, { heightCm: value })}
              />
            </label>
          </div>
          <p className="hint">Drag the side handle to resize.</p>
          <button type="button" className="text-danger" onClick={handleDeletePlant}>
            Delete plant
          </button>
        </section>
      ) : null}

      {showNewZone ? (
        <section className="inspector-section">
          <h2>New zone</h2>
          <label className="field">
            <span>Zone type</span>
            <select
              value={zoneKind}
              onChange={(event) => setZoneKind(event.target.value as ZoneKind)}
            >
              {zoneKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {zoneLabels[kind]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            Rectangle: drag. Polygon/spline: click points, then Enter or the check icon.
          </p>
          <p className="hint">Zone priority ({ZONE_PRIORITY_HINT}).</p>
        </section>
      ) : null}

      {showPlacePlant ? (
        <section className="inspector-section">
          <h2>Place plant</h2>
          <p className="hint">
            {activePlantSpecies
              ? `Click the plan to place ${activePlantSpecies.name}.`
              : 'Click the plan to place the selected plant.'}
          </p>
        </section>
      ) : null}

    </aside>
  );
}
