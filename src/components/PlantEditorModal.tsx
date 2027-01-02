import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Leaf, X } from 'lucide-react';
import { halfMonthCount, halfMonthLabel } from '../lib/bloom';
import {
  isBackgroundModelAvailable,
  onBackgroundProgress,
  removeImageBackgroundFromDataUrl,
} from '../lib/backgroundRemoval';
import type { BackgroundModel } from '../lib/backgroundRemoval';
import { createId } from '../lib/id';
import { QUALITY_OPTIONS, emptyDraft, formatDiameter, toDraft } from '../lib/plantDraft';
import type { CutoutQuality, PlantDraft } from '../lib/plantDraft';
import { preparePlantImage } from '../lib/plantImage';
import { saveSpecies } from '../lib/plantRepository';
import { useGardenStore } from '../store/useGardenStore';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantSpecies } from '../types/garden';
import ManualCutoutEditor from './ManualCutoutEditor';

type AiCutoutEntry = {
  data: string;
  editedManually: boolean;
};

type PendingSizeSave = {
  record: PlantSpecies;
  prevRadiusCm: number;
  prevHeightCm: number;
  matchingCount: number;
  totalCount: number;
};

const CUTOUT_MODE_HINTS: Partial<Record<CutoutQuality, string>> = {
  manual: 'Manual starts from the original image; cutouts never overwrite it.',
  isnet: 'Balanced AI cutout from the original image (good all-round quality). Shows its session cutout if already run.',
  birefnet: 'High AI cutout from the original image (sharper detail, slower). Shows its session cutout if already run.',
  'birefnet-general':
    'Max AI cutout from the original image (finest detail, ~973 MB download, slowest). Shows its session cutout if already run.',
};

type PlantEditorModalProps = {
  initialSpecies: PlantSpecies | null;
  onClose: () => void;
  onSaved: (record: PlantSpecies, updatedPlacedCount: number) => void;
};

export default function PlantEditorModal({
  initialSpecies,
  onClose,
  onSaved,
}: PlantEditorModalProps) {
  const updatePlantsForSpecies = useGardenStore((state) => state.updatePlantsForSpecies);
  const [draft, setDraft] = useState<PlantDraft>(() =>
    initialSpecies ? toDraft(initialSpecies) : emptyDraft(),
  );
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);
  const [quality, setQuality] = useState<CutoutQuality>('manual');
  const [aiCutouts, setAiCutouts] = useState<Partial<Record<BackgroundModel, AiCutoutEntry>>>({});
  const [previewSource, setPreviewSource] = useState(
    initialSpecies ? 'Saved plant image' : 'Original image',
  );
  const [manualEditorSource, setManualEditorSource] = useState<string | null>(null);
  const [pendingSizeSave, setPendingSizeSave] = useState<PendingSizeSave | null>(null);
  const [sizeUpdateScope, setSizeUpdateScope] = useState<'matching' | 'all'>('matching');

  const activeOption = QUALITY_OPTIONS.find((option) => option.id === quality) ?? QUALITY_OPTIONS[0];
  const originalImage = draft.originalImageData || draft.imageData;
  const pendingTargetCount = pendingSizeSave
    ? sizeUpdateScope === 'all'
      ? pendingSizeSave.totalCount
      : pendingSizeSave.matchingCount
    : 0;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return;
      }

      if (manualEditorSource !== null) {
        return;
      }

      if (pendingSizeSave !== null) {
        event.preventDefault();
        if (!busy) {
          setPendingSizeSave(null);
          setStatus('Save cancelled');
        }
        return;
      }

      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        event.target.blur();
        return;
      }

      onClose();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [manualEditorSource, pendingSizeSave, busy, onClose]);

  function toggleHalfMonth(index: number) {
    const selected = draft.bloomHalfMonths.includes(index)
      ? draft.bloomHalfMonths.filter((value) => value !== index)
      : [...draft.bloomHalfMonths, index].sort((a, b) => a - b);

    setDraft({ ...draft, bloomHalfMonths: selected });
  }

  function handleQualityChange(nextQuality: CutoutQuality) {
    setQuality(nextQuality);

    if (nextQuality === 'manual') {
      setDraft((current) => ({
        ...current,
        imageData: current.originalImageData || current.imageData,
      }));
      setPreviewSource('Original image (manual mode source)');
      return;
    }

    const cached = aiCutouts[nextQuality];
    const option = QUALITY_OPTIONS.find((entry) => entry.id === nextQuality) ?? QUALITY_OPTIONS[0];

    if (cached) {
      setDraft((current) => ({ ...current, imageData: cached.data }));
      setPreviewSource(
        cached.editedManually
          ? `${option.label} cutout with manual edits`
          : `${option.label} AI cutout`,
      );
    } else {
      setDraft((current) => ({
        ...current,
        imageData: current.originalImageData || current.imageData,
      }));
      setPreviewSource('Original image (no cutout for this model yet)');
    }
  }

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    setBusy(true);
    setStatus('Reading image…');

    try {
      const imageData = await preparePlantImage(file);
      setDraft((current) => ({ ...current, imageData, originalImageData: imageData }));
      setAiCutouts({});
      setPreviewSource('Original image');
      setStatus('Image ready');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function handleOpenManualCutoutFromOriginal() {
    if (!originalImage) {
      setStatus('Choose an image first');
      return;
    }

    setManualEditorSource(originalImage);
    setStatus('Manual cutout opened from original image');
  }

  function handleOpenManualEdit() {
    const source = draft.imageData || originalImage;
    if (!source) {
      setStatus('Choose an image first');
      return;
    }

    setManualEditorSource(source);
    setStatus(`Manual edit opened on: ${previewSource}`);
  }

  async function handleRemoveBackground() {
    const selectedQuality = quality;
    const sourceImageData = originalImage;

    if (!sourceImageData) {
      setStatus('Choose an image first');
      return;
    }

    if (selectedQuality === 'manual') {
      handleOpenManualCutoutFromOriginal();
      return;
    }

    const option =
      QUALITY_OPTIONS.find((entry) => entry.id === selectedQuality) ?? QUALITY_OPTIONS[0];
    const needsDownload =
      option.id !== 'manual' &&
      option.download !== '' &&
      !(await isBackgroundModelAvailable(option.id));

    if (
      needsDownload &&
      !window.confirm(
        `The ${option.label} model is downloaded on first use (${option.download}). Continue?`,
      )
    ) {
      return;
    }

    setBusy(true);
    setStatus('Preparing background removal…');

    const unlisten = await onBackgroundProgress((progress) => {
      if (progress.kind === 'download') {
        const percent = progress.total
          ? ` ${Math.round((progress.downloaded / progress.total) * 100)}%`
          : '';
        setStatus(`Downloading ${progress.model} model…${percent}`);
      } else {
        setStatus('Removing background…');
      }
    });

    try {
      const imageData = await removeImageBackgroundFromDataUrl({
        imageDataUrl: sourceImageData,
        model: selectedQuality,
        refine: selectedQuality !== 'u2netp',
        allowDownload: true,
      });
      setAiCutouts((current) => ({
        ...current,
        [selectedQuality]: { data: imageData, editedManually: false },
      }));
      setDraft((current) => ({ ...current, imageData }));
      setPreviewSource(`${option.label} AI cutout`);
      setStatus(`${option.label} background removal done (original preserved)`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      unlisten();
      setBusy(false);
    }
  }

  function handleManualCutoutApply(imageData: string) {
    setDraft((current) => ({ ...current, imageData }));

    if (quality !== 'manual') {
      setAiCutouts((current) => ({
        ...current,
        [quality]: { data: imageData, editedManually: true },
      }));
      setPreviewSource(`${activeOption.label} cutout with manual edits`);
      setStatus('Manual edit applied to current cutout (original preserved)');
      return;
    }

    setPreviewSource('Manual cutout (from original)');
    setStatus('Manual cutout applied (original preserved)');
  }

  async function commitSave(
    record: PlantSpecies,
    scope: 'none' | 'matching' | 'all',
    info?: PendingSizeSave,
  ) {
    setBusy(true);
    setStatus('Saving…');

    try {
      await saveSpecies(record);

      let updatedCount = 0;
      if (scope !== 'none' && info) {
        updatedCount = updatePlantsForSpecies(
          record.id,
          { radiusCm: record.radiusCm, heightCm: record.heightCm },
          scope === 'matching'
            ? { radiusCm: info.prevRadiusCm, heightCm: info.prevHeightCm }
            : undefined,
        );
      }

      setPendingSizeSave(null);
      onSaved(record, updatedCount);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      setPendingSizeSave(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!draft.name.trim()) {
      setStatus('Enter a plant name');
      return;
    }

    const diameterValue = Number(draft.diameterCm.trim());
    const heightValue = Number(draft.heightCm.trim());

    if (draft.diameterCm.trim() === '' || !Number.isFinite(diameterValue) || diameterValue < 10) {
      setStatus('Enter a diameter of at least 10 cm');
      return;
    }

    if (draft.heightCm.trim() === '' || !Number.isFinite(heightValue) || heightValue < 1) {
      setStatus('Enter a height of at least 1 cm');
      return;
    }

    const record: PlantSpecies = {
      id: draft.id || createId('plant'),
      name: draft.name.trim(),
      color: draft.color,
      imageData: draft.imageData,
      originalImageData: draft.originalImageData || draft.imageData,
      bloomHalfMonths: draft.bloomHalfMonths,
      radiusCm: diameterValue / 2,
      heightCm: heightValue,
    };

    const previous =
      usePlantStore.getState().species.find((entry) => entry.id === record.id) ?? initialSpecies;

    if (previous) {
      const sizeChanged =
        Math.abs(record.radiusCm - previous.radiusCm) > 1e-6 ||
        Math.abs(record.heightCm - previous.heightCm) > 1e-6;

      if (sizeChanged) {
        const placed = useGardenStore
          .getState()
          .plan.plants.filter((plant) => plant.speciesId === record.id);

        if (placed.length > 0) {
          const matchingCount = placed.filter(
            (plant) =>
              Math.abs(plant.radiusCm - previous.radiusCm) < 1e-6 &&
              Math.abs(plant.heightCm - previous.heightCm) < 1e-6,
          ).length;

          setSizeUpdateScope(matchingCount > 0 ? 'matching' : 'all');
          setPendingSizeSave({
            record,
            prevRadiusCm: previous.radiusCm,
            prevHeightCm: previous.heightCm,
            matchingCount,
            totalCount: placed.length,
          });
          return;
        }
      }
    }

    await commitSave(record, 'none');
  }

  return (
    <>
      <div
        className="modal-backdrop plant-editor-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) {
            onClose();
          }
        }}
      >
        <section
          className="plant-database plant-editor-modal"
          role="dialog"
          aria-modal="true"
          aria-label={draft.id ? 'Edit plant' : 'Add plant'}
        >
          <header className="modal-header">
            <div className="modal-title">
              <Leaf size={18} />
              <h2>{draft.id ? 'Edit plant' : 'Add plant'}</h2>
            </div>
            <button
              type="button"
              className="icon-button"
              title="Close"
              aria-label="Close"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </header>

          <form
            className="plant-editor-body"
            onSubmit={(event) => void handleSave(event)}
          >
            <div className="plant-editor-col">
              <label className="field">
                <span>Name</span>
                <input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  placeholder="Lavender"
                />
              </label>

              <label className="field">
                <span>Color</span>
                <input
                  type="color"
                  value={draft.color}
                  onChange={(event) => setDraft({ ...draft, color: event.target.value })}
                />
              </label>

              <div className="field-row">
                <label className="field">
                  <span>Diameter (cm)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.diameterCm}
                    onChange={(event) => setDraft({ ...draft, diameterCm: event.target.value })}
                    onFocus={(event) => event.currentTarget.select()}
                    placeholder="80"
                  />
                </label>
                <label className="field">
                  <span>Height (cm)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.heightCm}
                    onChange={(event) => setDraft({ ...draft, heightCm: event.target.value })}
                    onFocus={(event) => event.currentTarget.select()}
                    placeholder="60"
                  />
                </label>
              </div>

              <fieldset className="bloom-fieldset plant-bloom-fieldset">
                <legend>Bloom half-months</legend>
                <div className="half-month-grid">
                  {Array.from({ length: halfMonthCount }, (_, index) => (
                    <button
                      type="button"
                      key={index}
                      className={draft.bloomHalfMonths.includes(index) ? 'active' : ''}
                      onClick={() => toggleHalfMonth(index)}
                    >
                      {halfMonthLabel(index)}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="plant-editor-col">
              <label className="field plant-image-field">
                <span>
                  Choose image (optional){' '}
                  <span className="hint-inline">(transparent PNGs work best in 3D)</span>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy}
                  onChange={(event) => void handleImageChange(event)}
                />
              </label>

              <div className="plant-image-preview plant-editor-preview">
                {draft.imageData ? (
                  <img
                    src={draft.imageData}
                    alt={draft.name ? `${draft.name} preview` : 'Plant preview'}
                  />
                ) : (
                  <span>No image (optional) - color/shape fallback will be used</span>
                )}
              </div>
              <p className="hint image-source-hint">
                Showing: <strong>{previewSource}</strong>
              </p>

              <div className="field cutout-mode-field">
                <span>Cutout mode</span>
                <div className="quality-toggle" role="group" aria-label="Cutout mode">
                  {QUALITY_OPTIONS.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={quality === option.id ? 'active' : ''}
                      title={
                        option.download
                          ? `${option.label} AI model (${option.download} download on first use)`
                          : 'Manual cutout starting from the original image'
                      }
                      disabled={busy}
                      onClick={() => handleQualityChange(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="remove-background-button"
                disabled={busy || !originalImage}
                onClick={() => void handleRemoveBackground()}
              >
                {quality === 'manual' ? 'Open manual cutout' : 'Remove background'}
              </button>

              <p className="hint cutout-hint">
                {CUTOUT_MODE_HINTS[quality] ?? CUTOUT_MODE_HINTS.manual}
              </p>

              <div className="cutout-secondary-row">
                {quality !== 'manual' ? (
                  <button
                    type="button"
                    className="remove-background-button secondary"
                    disabled={busy || !draft.imageData}
                    onClick={handleOpenManualEdit}
                    title="Open manual cutout editor on the image currently shown (AI cutout if available, otherwise original)"
                  >
                    Open manual edit
                  </button>
                ) : null}
                {originalImage && draft.imageData !== originalImage ? (
                  <button
                    type="button"
                    className="remove-background-button secondary"
                    disabled={busy}
                    onClick={() => {
                      setDraft((current) => ({ ...current, imageData: current.originalImageData }));
                      setPreviewSource('Original image (selected for save)');
                      setStatus('Original image selected as plant image');
                    }}
                  >
                    Use original image
                  </button>
                ) : null}
                {draft.imageData ? (
                  <button
                    type="button"
                    className="remove-background-button secondary"
                    disabled={busy}
                    onClick={() => {
                      setDraft((current) => ({ ...current, imageData: '', originalImageData: '' }));
                      setAiCutouts({});
                      setPreviewSource('No image');
                      setStatus('Image cleared (plant will use color fallback)');
                    }}
                  >
                    Clear image
                  </button>
                ) : null}
              </div>
            </div>

            <div className="form-actions plant-editor-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={busy || !draft.name.trim()}
              >
                Save plant
              </button>
              <button type="button" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            </div>
            <p className="form-status plant-editor-status" role="status">
              {status}
            </p>
          </form>
        </section>
      </div>

      {manualEditorSource !== null ? (
        <ManualCutoutEditor
          imageDataUrl={manualEditorSource}
          onApply={handleManualCutoutApply}
          onClose={() => setManualEditorSource(null)}
        />
      ) : null}

      {pendingSizeSave !== null ? (
        <div className="modal-backdrop size-prompt-backdrop">
          <section
            className="plant-database size-prompt-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Update placed plants"
          >
            <header className="modal-header">
              <div className="modal-title">
                <h2>Update already placed plants too?</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                title="Close"
                aria-label="Close"
                disabled={busy}
                onClick={() => {
                  setPendingSizeSave(null);
                  setStatus('Save cancelled');
                }}
              >
                <X size={18} />
              </button>
            </header>

            <div className="size-prompt-body">
              <p>
                Size of <strong>{pendingSizeSave.record.name}</strong> changed from Ø{' '}
                {formatDiameter(pendingSizeSave.prevRadiusCm)} cm · height{' '}
                {pendingSizeSave.prevHeightCm} cm to Ø{' '}
                {formatDiameter(pendingSizeSave.record.radiusCm)} cm · height{' '}
                {pendingSizeSave.record.heightCm} cm.
              </p>
              <p>
                The current plan has {pendingSizeSave.totalCount} placed{' '}
                {pendingSizeSave.totalCount === 1 ? 'plant' : 'plants'} of this species (
                {pendingSizeSave.matchingCount} at the previous default size).
              </p>

              <div className="size-prompt-options" role="radiogroup" aria-label="Update scope">
                <label className="size-prompt-option">
                  <input
                    type="radio"
                    name="plant-size-update-scope"
                    checked={sizeUpdateScope === 'matching'}
                    disabled={busy || pendingSizeSave.matchingCount === 0}
                    onChange={() => setSizeUpdateScope('matching')}
                  />
                  <span>
                    Only plants at the previous size ({pendingSizeSave.matchingCount} of{' '}
                    {pendingSizeSave.totalCount}) — keep individually resized plants unchanged
                  </span>
                </label>
                <label className="size-prompt-option">
                  <input
                    type="radio"
                    name="plant-size-update-scope"
                    checked={sizeUpdateScope === 'all'}
                    disabled={busy}
                    onChange={() => setSizeUpdateScope('all')}
                  />
                  <span>
                    All {pendingSizeSave.totalCount} placed plants — also resize individually
                    adjusted plants
                  </span>
                </label>
              </div>

              <p className="hint">
                Updating placed plants applies to the open plan as one undoable step (Ctrl+Z). Save
                the plan afterwards to store the changes on disk.
              </p>

              <div className="form-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy || pendingTargetCount === 0}
                  onClick={() => void commitSave(pendingSizeSave.record, sizeUpdateScope, pendingSizeSave)}
                >
                  Update placed &amp; save
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void commitSave(pendingSizeSave.record, 'none', pendingSizeSave)}
                >
                  Save species only
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPendingSizeSave(null);
                    setStatus('Save cancelled');
                  }}
                >
                  Cancel
                </button>
              </div>
              <p className="form-status" role="status">
                {status}
              </p>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
