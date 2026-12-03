import { useEffect } from 'react';
import { Sprout, X } from 'lucide-react';
import type { PlantSpecies } from '../types/garden';

type PlantPickerProps = {
  species: PlantSpecies[];
  selectedSpeciesId: string | null;
  position: { left: number; top: number } | null;
  onClose: () => void;
  onSelect: (speciesId: string) => void;
};

export default function PlantPicker({
  species,
  selectedSpeciesId,
  position,
  onClose,
  onSelect,
}: PlantPickerProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="plant-picker-scrim" onMouseDown={onClose} />
      <section
        className="plant-picker-popover"
        style={{ left: position?.left ?? 12, top: position?.top ?? 58 }}
        role="dialog"
        aria-label="Place plant"
      >
        <header className="modal-header">
          <div className="modal-title">
            <Sprout size={18} />
            <h2>Place plant</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="plant-picker-body">
          {species.length === 0
            ? <p className="hint">No plants yet. Add one in the plant database.</p>
            : (
                <ul className="plant-picker-list">
                  {species.map((record) => (
                    <li key={record.id}>
                      <button
                        type="button"
                        className={`plant-picker-option ${record.id === selectedSpeciesId ? 'selected' : ''}`}
                        onClick={() => onSelect(record.id)}
                      >
                        {record.imageData
                          ? <img className="plant-picker-image" src={record.imageData} alt="" />
                          : (
                              <span
                                className="plant-picker-image plant-picker-placeholder"
                                style={{ background: record.color }}
                              />
                            )}
                        <span className="plant-picker-name">{record.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </div>
      </section>
    </>
  );
}
