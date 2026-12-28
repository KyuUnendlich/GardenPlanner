import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Leaf, Trash, X } from 'lucide-react';
import { halfMonthCount, halfMonthLabel } from '../lib/bloom';
import {
  isBackgroundModelAvailable,
  onBackgroundProgress,
  removeImageBackgroundFromDataUrl,
} from '../lib/backgroundRemoval';
import ManualCutoutEditor from './ManualCutoutEditor';
import type { BackgroundModel } from '../lib/backgroundRemoval';
import { createId } from '../lib/id';
import { preparePlantImage } from '../lib/plantImage';
import { deleteSpecies, saveSpecies } from '../lib/plantRepository';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantSpecies } from '../types/garden';

const QUALITY_OPTIONS: { id: BackgroundModel | 'manual'; label: string; download: string }[] = [
  { id: 'manual', label: 'Manual', download: '' },
  { id: 'isnet', label: 'Balanced', download: '~178 MB' },
  { id: 'birefnet', label: 'High', download: '~214 MB' },
  { id: 'birefnet-general', label: 'Max', download: '~973 MB' },
];

type PlantDraft = Omit<PlantSpecies, 'radiusCm' | 'heightCm'> & {
  diameterCm: string;
  heightCm: string;
};

function formatDiameter(radiusCm: number): string {
  return String(Math.round(radiusCm * 20) / 10);
}

function emptyDraft(): PlantDraft {
  return {
    id: '',
    name: '',
    color: '#6fae5a',
    imageData: '',
    originalImageData: '',
    bloomHalfMonths: [],
    diameterCm: '80',
    heightCm: '60',
  };
}

function toDraft(record: PlantSpecies): PlantDraft {
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    imageData: record.imageData,
    originalImageData: record.originalImageData,
    bloomHalfMonths: [...record.bloomHalfMonths],
    diameterCm: formatDiameter(record.radiusCm),
    heightCm: String(record.heightCm),
  };
}

function formatBlooms(values: number[]): string {
  if (values.length === 0) {
    return 'None';
  }

  const labels = [...values].sort((a, b) => a - b).map(halfMonthLabel);
  return labels.length > 4 ? `${labels.slice(0, 4).join(', ')} +${labels.length - 4}` : labels.join(', ');
}

type PlantDatabaseProps = {
  onClose: () => void;
  onPlace: (speciesId: string) => void;
};

export default function PlantDatabase({ onClose, onPlace }: PlantDatabaseProps) {
  const species = usePlantStore((state) => state.species);
  const loadSpecies = usePlantStore((state) => state.loadSpecies);
  const [draft, setDraft] = useState<PlantDraft>(emptyDraft);
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);
  const [quality, setQuality] = useState<BackgroundModel | 'manual'>('manual');
  const [showManualCutout, setShowManualCutout] = useState(false);

  useEffect(() => {
    void refreshSpecies();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !showManualCutout) {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, showManualCutout]);

  async function refreshSpecies() {
    await loadSpecies();
  }

  function toggleHalfMonth(index: number) {
    const selected = draft.bloomHalfMonths.includes(index)
      ? draft.bloomHalfMonths.filter((value) => value !== index)
      : [...draft.bloomHalfMonths, index].sort((a, b) => a - b);

    setDraft({ ...draft, bloomHalfMonths: selected });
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
      setStatus('Image ready');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveBackground() {
    const sourceImageData = draft.originalImageData || draft.imageData;
    if (!sourceImageData) {
      setStatus('Choose an image first');
      return;
    }

    if (quality === 'manual') {
      setShowManualCutout(true);
      setStatus('Manual cutout: draw a line around the area to keep or remove.');
      return;
    }

    const option = QUALITY_OPTIONS.find((entry) => entry.id === quality) ?? QUALITY_OPTIONS[0];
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
        model: quality,
        refine: quality !== 'u2netp',
        allowDownload: true,
      });
      setDraft((current) => ({ ...current, imageData }));
      setStatus(`${option.label} background removal done`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      unlisten();
      setBusy(false);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!draft.name.trim()) {
      setStatus('Enter a plant name');
      return;
    }

    if (!draft.imageData) {
      setStatus('Choose an image for the plant');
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

    setBusy(true);
    setStatus('Saving…');

    try {
      const record: PlantSpecies = {
        id: draft.id || createId('plant'),
        name: draft.name.trim(),
        color: draft.color,
        imageData: draft.imageData,
        originalImageData: draft.originalImageData,
        bloomHalfMonths: draft.bloomHalfMonths,
        radiusCm: diameterValue / 2,
        heightCm: heightValue,
      };

      await saveSpecies(record);
      await refreshSpecies();
      setDraft(emptyDraft());
      setStatus(`Saved “${record.name}”`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(record: PlantSpecies) {
    if (!window.confirm(`Delete “${record.name}” from the plant database?`)) {
      return;
    }

    setBusy(true);
    setStatus('Deleting…');

    try {
      await deleteSpecies(record.id);

      if (draft.id === record.id) {
        setDraft(emptyDraft());
      }

      await refreshSpecies();
      setStatus(`Deleted “${record.name}”`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section className="plant-database" role="dialog" aria-modal="true" aria-label="Plant database">
        <header className="modal-header">
          <div className="modal-title">
            <Leaf size={18} />
            <h2>Plant database</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="plant-database-body">
          <form className="plant-form" onSubmit={(event) => void handleSave(event)}>
            <h3>{draft.id ? 'Edit plant' : 'Add plant'}</h3>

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

            <label className="field">
              <span>Image</span>
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(event) => void handleImageChange(event)}
              />
            </label>

            <div className="plant-image-preview">
              {draft.imageData
                ? <img src={draft.imageData} alt={draft.name ? `${draft.name} preview` : 'Plant preview'} />
                : <span>No image selected</span>}
            </div>
            <p className="hint">Transparent PNG images work best in the 3D view.</p>

            <div className="field">
              <span>Background removal quality</span>
              <div className="quality-toggle" role="group" aria-label="Background removal quality">
                {QUALITY_OPTIONS.map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    className={quality === option.id ? 'active' : ''}
                    disabled={busy}
                    onClick={() => setQuality(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="remove-background-button"
              disabled={busy || !draft.imageData}
              onClick={() => void handleRemoveBackground()}
            >
              {quality === 'manual' ? 'Open manual cutout' : 'Remove background'}
            </button>
            <p className="hint">
              Manual lets you draw a cut line. Balanced/High/Max use AI and download a model on first use (Max is best for fine spines but slow, ~1 GB).
            </p>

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

            <fieldset className="bloom-fieldset">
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

            <div className="form-actions">
              <button type="submit" className="primary-button" disabled={busy || !draft.name.trim()}>
                Save plant
              </button>
              {draft.id ? (
                <button type="button" onClick={() => setDraft(emptyDraft())} disabled={busy}>
                  Cancel
                </button>
              ) : null}
            </div>

            <p className="form-status" role="status">{status}</p>
          </form>

          <div className="plant-list">
            <div className="plant-list-heading">
              <h3>Stored plants</h3>
              <span>{species.length} species</span>
            </div>

            {species.length === 0
              ? <p className="hint">No plants yet. Add one on the left.</p>
              : (
                  <div className="plant-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Plant</th>
                          <th>Blooms</th>
                          <th>Diameter</th>
                          <th>Height</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {species.map((record) => (
                          <tr key={record.id}>
                            <td>
                              <span className="plant-name">
                                {record.imageData
                                  ? <img className="plant-thumb" src={record.imageData} alt="" />
                                  : <span className="plant-swatch" style={{ backgroundColor: record.color }} />}
                                {record.name}
                              </span>
                            </td>
                            <td>{formatBlooms(record.bloomHalfMonths)}</td>
                            <td>{formatDiameter(record.radiusCm)} cm</td>
                            <td>{record.heightCm} cm</td>
                            <td className="plant-row-actions">
                              <button
                                type="button"
                                className="place-button"
                                title={`Place ${record.name} on the plan`}
                                disabled={busy}
                                onClick={() => onPlace(record.id)}
                              >
                                Place
                              </button>
                              <button type="button" onClick={() => setDraft(toDraft(record))} disabled={busy}>
                                Edit
                              </button>
                              <button
                                type="button"
                                className="danger-button"
                                title={`Delete ${record.name}`}
                                aria-label={`Delete ${record.name}`}
                                disabled={busy}
                                onClick={() => void handleDelete(record)}
                              >
                                <Trash size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
          </div>
        </div>
      </section>
      {showManualCutout && (draft.originalImageData || draft.imageData) ? (
        <ManualCutoutEditor
          imageDataUrl={draft.originalImageData || draft.imageData}
          onApply={(imageData) => {
            setDraft((current) => ({ ...current, imageData }));
            setStatus('Manual cutout applied');
          }}
          onClose={() => {
            setShowManualCutout(false);
            setStatus('Manual cutout finished');
          }}
        />
      ) : null}
    </div>
  );
}
