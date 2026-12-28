import { useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Box,
  Check,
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
  PenTool,
  Save,
  Sprout,
  Square,
  Trash,
  Type,
  X,
} from 'lucide-react';
import PlantPicker from './PlantPicker';
import { useEditorStore } from '../store/useEditorStore';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { DrawingTool } from '../types/garden';

type IconButtonProps = {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  tone?: 'default' | 'save' | 'check' | 'danger';
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
};

function IconButton({
  label,
  children,
  active,
  disabled,
  tone = 'default',
  buttonRef,
  onClick,
}: IconButtonProps) {
  const className = [
    'icon-button',
    active ? 'active' : '',
    tone === 'save' ? 'save-button' : '',
    tone === 'check' ? 'check-button' : '',
    tone === 'danger' ? 'danger' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={buttonRef}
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
  busy: boolean;
  onOpenSavedPlans: (anchor: { left: number; top: number } | null) => void;
  onOpenPlants: () => void;
  onSave: () => void;
  onNew: () => void;
};

const tools: Array<{ id: DrawingTool; label: string; icon: ReactNode }> = [
  { id: 'rectangle', label: 'Rectangle zone', icon: <Square size={18} /> },
  { id: 'polygon', label: 'Polygon zone', icon: <Hexagon size={18} /> },
  { id: 'spline', label: 'Spline zone', icon: <PenTool size={18} /> },
];

function isZoneTool(tool: DrawingTool): boolean {
  return tool === 'rectangle' || tool === 'polygon' || tool === 'spline';
}

export default function Toolbar({
  busy,
  onOpenSavedPlans,
  onOpenPlants,
  onSave,
  onNew,
}: ToolbarProps) {
  const savedPlansAnchorRef = useRef<HTMLSpanElement>(null);
  const plantPickerAnchorRef = useRef<HTMLButtonElement>(null);
  const [showPlantPicker, setShowPlantPicker] = useState(false);
  const [plantPickerAnchor, setPlantPickerAnchor] = useState<{ left: number; top: number } | null>(null);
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
  const setSelectedSpeciesId = useEditorStore((state) => state.setSelectedSpeciesId);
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

  function handleOpenSavedPlans() {
    const rect = savedPlansAnchorRef.current?.getBoundingClientRect();

    if (!rect) {
      onOpenSavedPlans(null);
      return;
    }

    const popoverWidth = Math.min(550, window.innerWidth - 24);

    onOpenSavedPlans({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - popoverWidth - 12)),
      top: rect.bottom + 6,
    });
  }

  function handleOpenPlantPicker() {
    const rect = plantPickerAnchorRef.current?.getBoundingClientRect();

    if (!rect) {
      setPlantPickerAnchor(null);
      setShowPlantPicker(true);
      return;
    }

    const popoverWidth = Math.min(260, window.innerWidth - 24);

    setPlantPickerAnchor({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - popoverWidth - 12)),
      top: rect.bottom + 6,
    });
    setShowPlantPicker(true);
  }

  function handleSelectPlantSpecies(speciesId: string) {
    setSelectedSpeciesId(speciesId);
    setTool('plant');
    setShowPlantPicker(false);
  }

  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Editor toolbar">
      <div className="toolbar-group">
        <IconButton label="New plan" disabled={busy} onClick={onNew}>
          <FilePlus size={18} />
        </IconButton>
        <span ref={savedPlansAnchorRef} className="saved-plans-anchor">
          <IconButton label="Saved plans" disabled={busy} onClick={handleOpenSavedPlans}>
            <Database size={18} />
          </IconButton>
        </span>
        <IconButton label="Save plan to app library" tone="save" disabled={busy} onClick={onSave}>
          <Save size={18} />
        </IconButton>
        <span className="toolbar-separator" />
        <IconButton label="Plant database" disabled={busy} onClick={onOpenPlants}>
          <Leaf size={18} />
        </IconButton>
        <IconButton
          label={selectedSpeciesName ? `Place ${selectedSpeciesName}` : 'Place plant'}
          active={tool === 'plant'}
          buttonRef={plantPickerAnchorRef}
          onClick={handleOpenPlantPicker}
        >
          <Sprout size={18} />
        </IconButton>
      </div>

      <span className="toolbar-separator" />

      <div className="toolbar-group">
        {tools.map((item) => (
          <IconButton
            key={item.id}
            label={item.label}
            active={tool === item.id}
            disabled={isZoneTool(item.id) && !zoneEditingEnabled}
            onClick={() => setTool(item.id)}
          >
            {item.icon}
          </IconButton>
        ))}
      </div>

      <span className="toolbar-separator" />

      <div className="toolbar-group">
        <IconButton label="Finish shape" tone="check" disabled={!hasDraft || !canFinishDraft} onClick={finishDraft}>
          <Check size={20} />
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
        <IconButton label="Toggle visibility of grid" active={showGrid} onClick={() => setShowGrid(!showGrid)}>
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
      </div>

      {showPlantPicker
        ? (
            <PlantPicker
              species={species}
              selectedSpeciesId={selectedSpeciesId}
              position={plantPickerAnchor}
              onClose={() => setShowPlantPicker(false)}
              onSelect={handleSelectPlantSpecies}
            />
          )
        : null}
    </>
  );
}
