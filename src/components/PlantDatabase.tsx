import { useEffect, useRef, useState } from 'react';
import { Leaf, Plus, Trash, Upload, X } from 'lucide-react';
import { halfMonthLabel } from '../lib/bloom';
import { createId } from '../lib/id';
import { formatDiameter } from '../lib/plantDraft';
import { isDuplicateImportedPlant, parsePlantImportFile } from '../lib/plantImport';
import { deleteSpecies, saveSpecies } from '../lib/plantRepository';
import { useEditorStore } from '../store/useEditorStore';
import { usePlantStore } from '../store/usePlantStore';
import type { PlantSpecies } from '../types/garden';
import PlantEditorModal from './PlantEditorModal';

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
  const setActionMessage = useEditorStore((state) => state.setActionMessage);
  const [editing, setEditing] = useState<{ species: PlantSpecies | null; key: string } | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadSpecies();
  }, [loadSpecies]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || editing) {
        return;
      }

      if (event.target instanceof HTMLInputElement) {
        event.target.blur();
        return;
      }

      onClose();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editing, onClose]);

  function openEditor(record: PlantSpecies | null) {
    setEditing({ species: record, key: createId('plant-editor') });
  }

  async function handleDelete(record: PlantSpecies) {
    if (!window.confirm(`Delete "${record.name}" from the plant database?`)) {
      return;
    }

    setBusy(true);
    setStatus('Deleting...');

    try {
      await deleteSpecies(record.id);
      await loadSpecies();
      setStatus(`Deleted "${record.name}"`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(file: File) {
    setBusy(true);
    setStatus('Reading import file...');

    try {
      const imported = await parsePlantImportFile(file);
      if (imported.length === 0) {
        setStatus('No plants found in file');
        return;
      }

      const existing = usePlantStore.getState().species;
      const duplicates = imported.filter(
        (plant, index) =>
          existing.some((entry) => isDuplicateImportedPlant(plant, entry)) ||
          imported.slice(0, index).some((entry) => isDuplicateImportedPlant(plant, entry)),
      );
      let toImport = imported;
      let skipped = 0;

      if (duplicates.length > 0) {
        const addDuplicates = window.confirm(
          `Found ${duplicates.length} duplicate ${duplicates.length === 1 ? 'entry' : 'entries'} (same name and color already in database or repeated in file).\n\nOK = add duplicates too\nCancel = skip duplicates (other plants are still imported)`,
        );
        if (!addDuplicates) {
          const seen: { name: string; color: string }[] = [...existing];
          toImport = [];
          for (const plant of imported) {
            if (seen.some((entry) => isDuplicateImportedPlant(plant, entry))) {
              skipped += 1;
              continue;
            }
            toImport.push(plant);
            seen.push({ name: plant.name, color: plant.color });
          }
        }
      }

      if (toImport.length === 0) {
        setStatus(`No plants imported (${skipped} duplicates skipped)`);
        return;
      }

      setStatus('Importing plants...');
      let created = 0;
      for (const plant of toImport) {
        const record: PlantSpecies = {
          id: createId('plant'),
          name: plant.name,
          color: plant.color,
          imageData: '',
          originalImageData: '',
          bloomHalfMonths: plant.bloomHalfMonths,
          radiusCm: plant.diameterCm / 2,
          heightCm: plant.heightCm,
        };
        await saveSpecies(record);
        created += 1;
      }

      await loadSpecies();
      const skippedNote = skipped > 0 ? `, skipped ${skipped} duplicates` : '';
      setStatus(`Imported ${created} ${created === 1 ? 'plant' : 'plants'} from "${file.name}"${skippedNote}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  async function handleSaved(record: PlantSpecies, updatedPlacedCount: number) {
    try {
      await loadSpecies();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }

    setEditing(null);
    const plantWord = updatedPlacedCount === 1 ? 'plant' : 'plants';
    const summary =
      updatedPlacedCount > 0
        ? `Saved "${record.name}" - updated ${updatedPlacedCount} placed ${plantWord}`
        : `Saved "${record.name}"`;
    setStatus(summary);

    if (updatedPlacedCount > 0) {
      setActionMessage(
        `Updated size of ${updatedPlacedCount} placed ${plantWord} in the open plan (Ctrl+Z to undo)`,
      );
    }
  }
  const normalizedQuery = query.trim().toLowerCase();
  const filteredSpecies = normalizedQuery
    ? species.filter((record) => record.name.toLowerCase().includes(normalizedQuery))
    : species;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !editing) {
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
          <div className="plant-dictionary-toolbar">
            <div className="plant-list-heading">
              <h3>Stored plants</h3>
              <span>{species.length} species</span>
            </div>
            <div className="plant-dictionary-actions">
              <input
                type="text"
                className="plant-filter-input"
                value={query}
                placeholder="Filter plants..."
                aria-label="Filter plants"
                disabled={species.length === 0}
                onChange={(event) => setQuery(event.target.value)}
              />
              <input
                ref={importInputRef}
                type="file"
                accept=".csv,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void handleImportFile(file);
                }}
              />
              <button
                type="button"
                className="add-plant-button"
                disabled={busy}
                onClick={() => importInputRef.current?.click()}
                title="Import plants from .xlsx or .csv (columns: Name, Blühmonate, Farbe_Hex, Höhe_cm)"
              >
                <Upload size={14} />
                Import table
              </button>
              <button
                type="button"
                className="add-plant-button"
                disabled={busy}
                onClick={() => openEditor(null)}
              >
                <Plus size={14} />
                Add plant
              </button>
            </div>
          </div>

          <div className="plant-list">
            {species.length === 0 ? (
              <p className="hint">No plants yet. Click Add plant to open the plant editor, or use Import table.</p>
            ) : filteredSpecies.length === 0 ? (
              <p className="hint">No plants match "{query.trim()}".</p>            ) : (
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
                    {filteredSpecies.map((record) => (
                      <tr
                        key={record.id}
                        title="Double-click to edit"
                        onDoubleClick={() => openEditor(record)}
                      >
                        <td>
                          <span className="plant-name">
                            {record.imageData ? (
                              <img className="plant-thumb" src={record.imageData} alt="" />
                            ) : (
                              <span className="plant-swatch" style={{ backgroundColor: record.color }} />
                            )}
                            {record.name}
                          </span>
                        </td>
                        <td>{formatBlooms(record.bloomHalfMonths)}</td>
                        <td>{formatDiameter(record.radiusCm)} cm</td>
                        <td>{record.heightCm} cm</td>
                        <td className="plant-row-actions" onDoubleClick={(event) => event.stopPropagation()}>
                          <button
                            type="button"
                            className="place-button"
                            title={`Place ${record.name} on the plan`}
                            disabled={busy}
                            onClick={() => onPlace(record.id)}
                          >
                            Place
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditor(record)}
                          >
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

          <p className="form-status" role="status">{status}</p>
        </div>
      </section>

      {editing ? (
        <PlantEditorModal
          key={editing.key}
          initialSpecies={editing.species}
          onClose={() => setEditing(null)}
          onSaved={(record, updatedPlacedCount) => void handleSaved(record, updatedPlacedCount)}
        />
      ) : null}
    </div>
  );
}




