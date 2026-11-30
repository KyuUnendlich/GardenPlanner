import type { ReactNode } from 'react';
import {
  Bookmark,
  Box,
  Check,
  ChevronDown,
  Clipboard,
  Copy,
  Database,
  FilePlus,
  Grid3x3,
  Hexagon,
  Layers,
  Leaf,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  PenTool,
  Save,
  Sprout,
  Square,
  Trash,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PlanSummary } from '../lib/planRepository';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { DrawingTool } from '../types/garden';

type IconButtonProps = {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  tone?: 'default' | 'primary' | 'danger';
  onClick: () => void;
};

function IconButton({ label, children, active, disabled, tone = 'default', onClick }: IconButtonProps) {
  const className = [
    'icon-button',
    active ? 'active' : '',
    tone === 'primary' ? 'primary' : '',
    tone === 'danger' ? 'danger' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={className}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

type ToolbarProps = {
  zoom: number;
  onZoomChange: (value: number) => void;
  busy: boolean;
  savedPlans: PlanSummary[];
  selectedPlanId: string;
  onSelectPlan: (planId: string) => void;
  onDeletePlan: () => void;
  onOpenPlants: () => void;
  onOpenTemplates: () => void;
  onSave: () => void;
  onNew: () => void;
};

const tools: Array<{ id: DrawingTool; label: string; icon: ReactNode }> = [
  { id: 'select', label: 'Select / move', icon: <MousePointer2 size={18} /> },
  { id: 'plant', label: 'Place plant', icon: <Sprout size={18} /> },
  { id: 'rectangle', label: 'Rectangle zone', icon: <Square size={18} /> },
  { id: 'polygon', label: 'Polygon zone', icon: <Hexagon size={18} /> },
  { id: 'spline', label: 'Spline zone', icon: <PenTool size={18} /> },
];

function clampZoom(value: number): number {
  return Math.max(0.4, Math.min(3, Number(value.toFixed(2))));
}

function isZoneTool(tool: DrawingTool): boolean {
  return tool === 'rectangle' || tool === 'polygon' || tool === 'spline';
}

export default function Toolbar({
  zoom,
  onZoomChange,
  busy,
  savedPlans,
  selectedPlanId,
  onSelectPlan,
  onDeletePlan,
  onOpenPlants,
  onOpenTemplates,
  onSave,
  onNew,
}: ToolbarProps) {
  const plan = useGardenStore((state) => state.plan);
  const deleteZone = useGardenStore((state) => state.deleteZone);
  const deletePlant = useGardenStore((state) => state.deletePlant);
  const species = usePlantStore((state) => state.species);

  const viewMode = useEditorStore((state) => state.viewMode);
  const setViewMode = useEditorStore((state) => state.setViewMode);
  const tool = useEditorStore((state) => state.tool);
  const setTool = useEditorStore((state) => state.setTool);
  const snapToGrid = useEditorStore((state) => state.snapToGrid);
  const setSnapToGrid = useEditorStore((state) => state.setSnapToGrid);
  const showGrid = useEditorStore((state) => state.showGrid);
  const setShowGrid = useEditorStore((state) => state.setShowGrid);
  const showPlantNames = useEditorStore((state) => state.showPlantNames);
  const setShowPlantNames = useEditorStore((state) => state.setShowPlantNames);
  const zoneEditingEnabled = useEditorStore((state) => state.zoneEditingEnabled);
  const setZoneEditingEnabled = useEditorStore((state) => state.setZoneEditingEnabled);
  const selectedZoneId = useEditorStore((state) => state.selectedZoneId);
  const setSelectedZoneId = useEditorStore((state) => state.setSelectedZoneId);
  const selectedPlantId = useEditorStore((state) => state.selectedPlantId);
  const setSelectedPlantId = useEditorStore((state) => state.setSelectedPlantId);
  const selectedSpeciesId = useEditorStore((state) => state.selectedSpeciesId);
  const draftPoints = useEditorStore((state) => state.draftPoints);
  const finishDraft = useEditorStore((state) => state.finishDraft);
  const cancelDraft = useEditorStore((state) => state.cancelDraft);
  const clipboard = useEditorStore((state) => state.clipboard);
  const copySelection = useEditorStore((state) => state.copySelection);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const duplicateSelection = useEditorStore((state) => state.duplicateSelection);

  const hasSelectedZone = zoneEditingEnabled && plan.zones.some((zone) => zone.id === selectedZoneId);
  const hasSelectedPlant = plan.plants.some((plant) => plant.id === selectedPlantId);
  const hasDraft = draftPoints.length > 0;
  const selectedPlanName = savedPlans.find((entry) => entry.id === selectedPlanId)?.name ?? '';
  const canFinishDraft = draftPoints.length >= 3;
  const canPaste = Boolean(clipboard) && (clipboard?.kind === 'plant' || zoneEditingEnabled);
  const selectedSpeciesName = species.find((record) => record.id === selectedSpeciesId)?.name ?? '';

  function handleDeleteSelected() {
    if (selectedPlantId && hasSelectedPlant) {
      deletePlant(selectedPlantId);
      setSelectedPlantId(null);
      return;
    }

    if (!zoneEditingEnabled || !selectedZoneId) {
      return;
    }

    deleteZone(selectedZoneId);
    setSelectedZoneId(null);
  }

  return (
    <div className="toolbar" role="toolbar" aria-label="Editor toolbar">
      <div className="toolbar-group">
        <IconButton label="New plan" disabled={busy} onClick={onNew}>
          <FilePlus size={18} />
        </IconButton>
        <div
          className={`toolbar-plan-menu ${busy ? 'disabled' : ''}`}
          title={selectedPlanName ? `Saved plans: ${selectedPlanName}` : 'Saved plans'}
        >
          <Database size={18} />
          <ChevronDown size={12} />
          <select
            aria-label="Saved plans"
            value={selectedPlanId}
            disabled={busy}
            onChange={(event) => onSelectPlan(event.target.value)}
          >
            <option value="">Saved plans</option>
            {savedPlans.map((saved) => (
              <option key={saved.id} value={saved.id}>
                {saved.name}
              </option>
            ))}
          </select>
        </div>
        <IconButton label="Save plan to app library" tone="primary" disabled={busy} onClick={onSave}>
          <Save size={18} />
        </IconButton>
        <IconButton
          label="Delete saved plan"
          tone="danger"
          disabled={busy || !selectedPlanId}
          onClick={onDeletePlan}
        >
          <Trash size={18} />
        </IconButton>
        <IconButton label="Plant database" disabled={busy} onClick={onOpenPlants}>
          <Leaf size={18} />
        </IconButton>
        <IconButton label="Plan templates" disabled={busy} onClick={onOpenTemplates}>
          <Bookmark size={18} />
        </IconButton>
      </div>

      <span className="toolbar-separator" />

      <div className="toolbar-group">
        {tools.map((item) => (
          <IconButton
            key={item.id}
            label={item.id === 'plant' && selectedSpeciesName ? `Place ${selectedSpeciesName}` : item.label}
            active={tool === item.id}
            disabled={
              (item.id === 'plant' && !selectedSpeciesId)
              || (isZoneTool(item.id) && !zoneEditingEnabled)
            }
            onClick={() => setTool(item.id)}
          >
            {item.icon}
          </IconButton>
        ))}
      </div>

      <span className="toolbar-separator" />

      <div className="toolbar-group">
        <IconButton label="Finish shape" tone="primary" disabled={!hasDraft || !canFinishDraft} onClick={finishDraft}>
          <Check size={18} />
        </IconButton>
        <IconButton label="Cancel shape" disabled={!hasDraft} onClick={cancelDraft}>
          <X size={18} />
        </IconButton>
        <IconButton
          label="Copy selected (Ctrl+C)"
          disabled={!hasSelectedZone && !hasSelectedPlant}
          onClick={copySelection}
        >
          <Copy size={18} />
        </IconButton>
        <IconButton label="Paste (Ctrl+V)" disabled={!canPaste} onClick={pasteClipboard}>
          <Clipboard size={18} />
        </IconButton>
        <IconButton
          label="Duplicate selected (Ctrl+D)"
          disabled={!hasSelectedZone && !hasSelectedPlant}
          onClick={duplicateSelection}
        >
          <Layers size={18} />
        </IconButton>
        <IconButton
          label="Delete selected"
          tone="danger"
          disabled={!hasSelectedZone && !hasSelectedPlant}
          onClick={handleDeleteSelected}
        >
          <Trash size={18} />
        </IconButton>
      </div>

      <span className="toolbar-separator" />

      <div className="toolbar-group">
        <IconButton label="Snap to grid" active={snapToGrid} onClick={() => setSnapToGrid(!snapToGrid)}>
          <Magnet size={18} />
        </IconButton>
        <IconButton label="Toggle grid" active={showGrid} onClick={() => setShowGrid(!showGrid)}>
          <Grid3x3 size={18} />
        </IconButton>
        <IconButton
          label="Show plant names"
          active={showPlantNames}
          onClick={() => setShowPlantNames(!showPlantNames)}
        >
          <Type size={18} />
        </IconButton>
        <IconButton
          label={zoneEditingEnabled ? 'Lock zones (plant-only mode)' : 'Unlock zones (allow zone editing)'}
          active={!zoneEditingEnabled}
          onClick={() => setZoneEditingEnabled(!zoneEditingEnabled)}
        >
          <Lock size={18} />
        </IconButton>
      </div>

      <div className="toolbar-spacer" />

      <button
        type="button"
        className="view-mode-button"
        onClick={() => setViewMode(viewMode === '2d' ? '3d' : '2d')}
      >
        <Box size={16} />
        {viewMode === '2d' ? 'Change to 3D View' : 'Change to 2D View'}
      </button>

      <div className="toolbar-group">
        <IconButton label="Zoom out" onClick={() => onZoomChange(clampZoom(zoom - 0.1))}>
          <ZoomOut size={18} />
        </IconButton>
        <IconButton label="Fit to window" onClick={() => onZoomChange(1)}>
          <Maximize2 size={18} />
        </IconButton>
        <IconButton label="Zoom in" onClick={() => onZoomChange(clampZoom(zoom + 0.1))}>
          <ZoomIn size={18} />
        </IconButton>
        <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  );
}
