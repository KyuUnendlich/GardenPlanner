import type { PlanSummary } from '../lib/planRepository';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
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
  savedPlans: PlanSummary[];
  selectedPlanId: string;
  onSelectPlan: (planId: string) => void;
};

function clampDimension(value: number): number {
  if (!Number.isFinite(value)) {
    return 100;
  }

  return Math.max(100, Math.min(20000, Math.round(value)));
}

export default function PlanSidebar({
  zoom,
  onZoomChange,
  savedPlans,
  selectedPlanId,
  onSelectPlan,
}: PlanSidebarProps) {
  const plan = useGardenStore((state) => state.plan);
  const setPlanName = useGardenStore((state) => state.setPlanName);
  const setGardenSize = useGardenStore((state) => state.setGardenSize);
  const updateZone = useGardenStore((state) => state.updateZone);
  const deleteZone = useGardenStore((state) => state.deleteZone);

  const zoneKind = useEditorStore((state) => state.zoneKind);
  const gridSizeCm = useEditorStore((state) => state.gridSizeCm);
  const showGrid = useEditorStore((state) => state.showGrid);
  const snapToGrid = useEditorStore((state) => state.snapToGrid);
  const selectedZoneId = useEditorStore((state) => state.selectedZoneId);
  const setZoneKind = useEditorStore((state) => state.setZoneKind);
  const setGridSizeCm = useEditorStore((state) => state.setGridSizeCm);
  const setShowGrid = useEditorStore((state) => state.setShowGrid);
  const setSnapToGrid = useEditorStore((state) => state.setSnapToGrid);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);

  const selectedZone = plan.zones.find((zone) => zone.id === selectedZoneId) ?? null;

  function handleDeleteZone() {
    if (!selectedZone) {
      return;
    }

    deleteZone(selectedZone.id);
    setSelectedZoneId(null);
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
        <h2>Saved plans</h2>
        <label className="field">
          <span>Plan</span>
          <select value={selectedPlanId} onChange={(event) => onSelectPlan(event.target.value)}>
            {savedPlans.length === 0
              ? <option value="">No saved plans</option>
              : savedPlans.map((saved) => (
                  <option key={saved.id} value={saved.id}>
                    {saved.name}
                  </option>
                ))}
          </select>
        </label>
        <p className="hint">Use the folder icon to load and the disk icon to save.</p>
      </section>
    </aside>
  );
}
