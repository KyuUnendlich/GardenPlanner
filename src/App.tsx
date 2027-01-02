import { useEffect, useState } from 'react';
import Plan3DView from './components/Plan3DView';
import PlanCanvas from './components/PlanCanvas';
import PlanImportModal from './components/PlanImportModal';
import PlantDatabase from './components/PlantDatabase';
import PlanSidebar from './components/PlanSidebar';
import SavedPlansBrowser from './components/SavedPlansBrowser';
import TemplateBrowser from './components/TemplateBrowser';
import UpdatePrompt from './components/UpdatePrompt';
import Toolbar from './components/Toolbar';
import { createId } from './lib/id';
import { saveSpecies } from './lib/plantRepository';
import {
  deletePlan,
  getLastOpenedPlanId,
  listPlans,
  loadPlan,
  savePlan,
  setLastOpenedPlanId,
} from './lib/planRepository';
import type { PlanSummary } from './lib/planRepository';
import { useEditorStore } from './store/useEditorStore';
import { useGardenStore } from './store/useGardenStore';
import { usePlantStore } from './store/usePlantStore';
import { useUpdateStore } from './store/useUpdateStore';
import { useTemplateStore } from './store/useTemplateStore';
import type { GardenPlan, PlantInstance, PlantSpecies, PlanTemplate, Zone } from './types/garden';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function App() {
  const plan = useGardenStore((state) => state.plan);
  const setPlan = useGardenStore((state) => state.setPlan);

  const species = usePlantStore((state) => state.species);
  const loadSpecies = usePlantStore((state) => state.loadSpecies);
  const loadTemplates = useTemplateStore((state) => state.loadTemplates);
  const viewMode = useEditorStore((state) => state.viewMode);
  const setTool = useEditorStore((state) => state.setTool);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);
  const setSelectedSpeciesId = useEditorStore((state) => state.setSelectedSpeciesId);
  const actionMessage = useEditorStore((state) => state.actionMessage);
  const setActionMessage = useEditorStore((state) => state.setActionMessage);

  const [zoom, setZoom] = useState(1);
  const [fitViewRequest, setFitViewRequest] = useState(0);
  const [savedPlans, setSavedPlans] = useState<PlanSummary[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);
  const [showPlantDatabase, setShowPlantDatabase] = useState(false);
  const [showSavedPlans, setShowSavedPlans] = useState(false);
  const [showPlanImport, setShowPlanImport] = useState(false);
  const [savedPlansAnchor, setSavedPlansAnchor] = useState<{ left: number; top: number } | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateSourcePlan, setTemplateSourcePlan] = useState<GardenPlan | null>(null);

  async function refreshPlans() {
    const plans = await listPlans();
    setSavedPlans(plans);
    return plans;
  }

  useEffect(() => {
    void (async () => {
      void loadSpecies();
      void loadTemplates();
      const plans = await refreshPlans();
      const lastPlanId = getLastOpenedPlanId();

      if (lastPlanId && plans.some((entry) => entry.id === lastPlanId)) {
        await handleSelectPlan(lastPlanId);
      }
    })();
  }, [loadSpecies, loadTemplates]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void useUpdateStore.getState().checkForUpdates(false);
    }, 2000);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!actionMessage) {
      return;
    }

    const timer = window.setTimeout(() => setActionMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [actionMessage, setActionMessage]);

  async function handleSave() {
    setActionMessage(null);
    setBusy(true);
    setStatus('Saving…');

    try {
      await savePlan(plan);
      await refreshPlans();
      setSelectedPlanId(plan.id);
      setLastOpenedPlanId(plan.id);
      setStatus(`Saved “${plan.name}”`);
    } catch (error) {
      setStatus(`Save failed: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectPlan(planId: string) {
    setSelectedPlanId(planId);

    if (!planId) {
      return;
    }

    setBusy(true);
    setActionMessage(null);
    setStatus('Loading…');

    try {
      const loaded = await loadPlan(planId);

      if (!loaded) {
        setStatus('Plan not found');
        return;
      }

      setPlan(loaded);
      setTool('select');
      setSelectedZoneId(null);
      setSelectedPlantId(null);
      setLastOpenedPlanId(planId);
      setStatus('');
    } catch (error) {
      setStatus(`Load failed: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePlan(planId: string) {
    if (!planId) {
      setStatus('No saved plan selected');
      return;
    }

    const planName = savedPlans.find((entry) => entry.id === planId)?.name ?? 'this plan';

    if (!window.confirm(`Delete saved plan “${planName}”? This cannot be undone.`)) {
      return;
    }

    setBusy(true);
    setStatus('Deleting…');

    try {
      await deletePlan(planId);
      await refreshPlans();

      if (selectedPlanId === planId) {
        setSelectedPlanId('');
      }

      if (getLastOpenedPlanId() === planId) {
        setLastOpenedPlanId('');
      }

      setStatus(`Deleted “${planName}”`);
    } catch (error) {
      setStatus(`Delete failed: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  }

  function handleOpenSavedPlans(anchor: { left: number; top: number } | null) {
    setSavedPlansAnchor(anchor);
    setShowSavedPlans(true);
  }

  function handleOpenSavedPlan(planId: string) {
    setShowSavedPlans(false);
    void handleSelectPlan(planId);
  }

  async function handleSavePlanAsTemplate(planId: string) {
    setShowSavedPlans(false);
    setBusy(true);
    setStatus('Loading…');

    try {
      const loaded = await loadPlan(planId);

      if (!loaded) {
        setStatus('Plan not found');
        return;
      }

      setTemplateSourcePlan(loaded);
      setShowTemplates(true);
      setStatus(`Choose a name to save “${loaded.name}” as a template`);
    } catch (error) {
      setStatus(`Load failed: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  }

  function handleNew() {
    const nextPlan: GardenPlan = {
      id: createId('plan'),
      name: 'New Garden',
      widthCm: 1000,
      heightCm: 800,
      zones: [],
      plants: [],
      measurements: [],
    };

    setPlan(nextPlan);
    setTool('select');
    setSelectedZoneId(null);
    setSelectedPlantId(null);
    setSelectedPlanId('');
    setActionMessage(null);
    setStatus('New plan created');
  }

  function handleApplyTemplate(template: PlanTemplate) {
    const appliedPlan: GardenPlan = {
      ...template.plan,
      id: createId('plan'),
      name: template.name,
      zones: template.plan.zones.map((zone) => ({
        ...zone,
        id: createId('zone'),
        points: zone.points.map((point) => ({ ...point })),
      })),
      plants: template.plan.plants.map((plant) => ({
        ...plant,
        id: createId('plant-instance'),
      })),
    };

    setPlan(appliedPlan);
    setTool('select');
    setSelectedZoneId(null);
    setSelectedPlantId(null);
    setSelectedPlanId('');
    setTemplateSourcePlan(null);
    setShowTemplates(false);
    setActionMessage(null);
    setStatus(`Applied template “${template.name}”`);
  }

  function handlePlaceSpecies(speciesId: string) {
    const plant = species.find((record) => record.id === speciesId);
    setSelectedSpeciesId(speciesId);
    setTool('plant');
    setShowPlantDatabase(false);
    setStatus(plant ? `Click the plan to place ${plant.name}` : 'Click the plan to place the plant');
  }

  async function handleImportParts(
    sourcePlan: GardenPlan,
    zoneIds: string[],
    plantIds: string[],
  ) {
    const targetPlan = useGardenStore.getState().plan;
    const chosenZones = sourcePlan.zones.filter((zone) => zoneIds.includes(zone.id));
    const chosenPlants = sourcePlan.plants.filter((plant) => plantIds.includes(plant.id));

    if (chosenZones.length === 0 && chosenPlants.length === 0) {
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const zone of chosenZones) {
      for (const point of zone.points) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      }
    }

    for (const plant of chosenPlants) {
      minX = Math.min(minX, plant.xCm - plant.radiusCm);
      maxX = Math.max(maxX, plant.xCm + plant.radiusCm);
      minY = Math.min(minY, plant.yCm - plant.radiusCm);
      maxY = Math.max(maxY, plant.yCm + plant.radiusCm);
    }

    let dx = targetPlan.widthCm / 2 - (minX + maxX) / 2;
    let dy = targetPlan.heightCm / 2 - (minY + maxY) / 2;
    const spanX = maxX - minX;
    const spanY = maxY - minY;

    if (spanX <= targetPlan.widthCm) {
      const left = minX + dx;
      if (left < 0) {
        dx -= left;
      } else if (left + spanX > targetPlan.widthCm) {
        dx -= left + spanX - targetPlan.widthCm;
      }
    }

    if (spanY <= targetPlan.heightCm) {
      const top = minY + dy;
      if (top < 0) {
        dy -= top;
      } else if (top + spanY > targetPlan.heightCm) {
        dy -= top + spanY - targetPlan.heightCm;
      }
    }

    const currentSpecies = usePlantStore.getState().species;
    const knownIds = new Set(currentSpecies.map((record) => record.id));
    const missingFallbacks: PlantSpecies[] = [];
    const seenMissing = new Set<string>();

    for (const plant of chosenPlants) {
      if (knownIds.has(plant.speciesId) || seenMissing.has(plant.speciesId)) {
        continue;
      }
      seenMissing.add(plant.speciesId);
      missingFallbacks.push({
        id: plant.speciesId,
        name: 'Imported plant',
        color: '#d95f55',
        imageData: '',
        originalImageData: '',
        bloomHalfMonths: [],
        radiusCm: plant.radiusCm,
        heightCm: plant.heightCm,
      });
    }

    for (const record of missingFallbacks) {
      await saveSpecies(record);
    }

    if (missingFallbacks.length > 0) {
      usePlantStore.getState().setSpecies([...currentSpecies, ...missingFallbacks]);
    }

    const newZones: Zone[] = chosenZones.map((zone) => ({
      ...zone,
      id: createId('zone'),
      points: zone.points.map((point) => ({ x: point.x + dx, y: point.y + dy })),
    }));
    const newPlants: PlantInstance[] = chosenPlants.map((plant) => ({
      ...plant,
      id: createId('plant-instance'),
      xCm: plant.xCm + dx,
      yCm: plant.yCm + dy,
    }));

    useGardenStore.getState().addItems(newZones, newPlants);
    setTool('select');
    setSelectedZoneId(null);
    setSelectedPlantId(null);
    setActionMessage(
      `Imported ${newZones.length} ${newZones.length === 1 ? 'zone' : 'zones'} and `
      + `${newPlants.length} ${newPlants.length === 1 ? 'plant' : 'plants'} `
      + `from "${sourcePlan.name}" (Ctrl+Z to undo)`,
    );
    setStatus(`Imported parts from "${sourcePlan.name}"`);
  }

  const statusNotice = actionMessage ?? (status === 'Ready' ? '' : status);

  return (
    <main className="app-shell">
      <header className="app-titlebar">
        <div className="brand">
          <span className="brand-mark">GP</span>
          <div className="brand-copy">
            <strong>Garden Planner</strong>
            <span>{plan.name}</span>
          </div>
        </div>
        <div className="titlebar-meta">
          <span>{plan.widthCm} × {plan.heightCm} cm</span>
          <span>{plan.zones.length} zones</span>
          <span>{plan.plants.length} plants</span>
        </div>
      </header>

      <Toolbar
        busy={busy}
        onOpenSavedPlans={handleOpenSavedPlans}
        onOpenPlanImport={() => setShowPlanImport(true)}
        onOpenPlants={() => setShowPlantDatabase(true)}
        onSave={() => void handleSave()}
        onNew={handleNew}
        onFitView={() => setFitViewRequest((value) => value + 1)}
      />

      <section className="editor-body">
        <div className="canvas-column">
          {viewMode === '3d'
            ? <Plan3DView />
            : (
                <PlanCanvas
                  zoom={zoom}
                  onZoomChange={setZoom}
                  fitViewRequest={fitViewRequest}
                />
              )}
          {statusNotice
            ? <div className="status-toast" role="status">{statusNotice}</div>
            : null}
        </div>
        <PlanSidebar zoom={zoom} onZoomChange={setZoom} />
      </section>

      {showPlantDatabase
        ? (
            <PlantDatabase
              onClose={() => setShowPlantDatabase(false)}
              onPlace={handlePlaceSpecies}
            />
          )
        : null}

      {showSavedPlans
        ? (
            <SavedPlansBrowser
              plans={savedPlans}
              selectedPlanId={selectedPlanId}
              position={savedPlansAnchor}
              busy={busy}
              onClose={() => setShowSavedPlans(false)}
              onOpen={handleOpenSavedPlan}
              onSaveAsTemplate={(planId) => void handleSavePlanAsTemplate(planId)}
              onDelete={(planId) => void handleDeletePlan(planId)}
            />
          )
        : null}

      {showPlanImport
        ? (
            <PlanImportModal
              plans={savedPlans}
              currentPlanId={plan.id}
              onClose={() => setShowPlanImport(false)}
              onImport={handleImportParts}
            />
          )
        : null}

      {showTemplates
        ? (
            <TemplateBrowser
              sourcePlan={templateSourcePlan}
              onClose={() => {
                setShowTemplates(false);
                setTemplateSourcePlan(null);
              }}
              onApply={handleApplyTemplate}
            />
          )
        : null}

      <UpdatePrompt />
    </main>
  );
}
