import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Leaf, Trash, X } from 'lucide-react';
import { createId } from '../lib/id';
import { deleteSpecies, saveSpecies } from '../lib/plantRepository';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantSpecies } from '../types/garden';

const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const halfMonthCount = monthLabels.length * 2;

function emptyDraft(): PlantSpecies {
  return {
    id: '',
    name: '',
    color: '#6fae5a',
    bloomHalfMonths: [],
    radiusCm: 40,
    heightCm: 60,
  };
}

function halfMonthLabel(index: number): string {
  return `${monthLabels[Math.floor(index / 2)]} ${index % 2 === 0 ? 'A' : 'B'}`;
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
  const [draft, setDraft] = useState<PlantSpecies>(emptyDraft);
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refreshSpecies();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function refreshSpecies() {
    await loadSpecies();
  }

  function toggleHalfMonth(index: number) {
    const selected = draft.bloomHalfMonths.includes(index)
      ? draft.bloomHalfMonths.filter((value) => value !== index)
      : [...draft.bloomHalfMonths, index].sort((a, b) => a - b);

    setDraft({ ...draft, bloomHalfMonths: selected });
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!draft.name.trim()) {
      setStatus('Enter a plant name');
      return;
    }

    setBusy(true);
    setStatus('Saving…');

    try {
      const record = {
        ...draft,
        id: draft.id || createId('plant'),
        name: draft.name.trim(),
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

            <div className="field-row">
              <label className="field">
                <span>Radius (cm)</span>
                <input
                  type="number"
                  min={0}
                  value={draft.radiusCm}
                  onChange={(event) => setDraft({ ...draft, radiusCm: Number(event.target.value) })}
                />
              </label>
              <label className="field">
                <span>Height (cm)</span>
                <input
                  type="number"
                  min={0}
                  value={draft.heightCm}
                  onChange={(event) => setDraft({ ...draft, heightCm: Number(event.target.value) })}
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
                          <th>Radius</th>
                          <th>Height</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {species.map((record) => (
                          <tr key={record.id}>
                            <td>
                              <span className="plant-name">
                                <span className="plant-swatch" style={{ backgroundColor: record.color }} />
                                {record.name}
                              </span>
                            </td>
                            <td>{formatBlooms(record.bloomHalfMonths)}</td>
                            <td>{record.radiusCm} cm</td>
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
                              <button type="button" onClick={() => setDraft({ ...record })} disabled={busy}>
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
    </div>
  );
}
