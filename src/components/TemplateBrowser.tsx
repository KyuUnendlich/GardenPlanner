import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Bookmark, Trash, X } from 'lucide-react';
import { createId } from '../lib/id';
import { deleteTemplate, saveTemplate } from '../lib/templateRepository';
import { useGardenStore } from '../store/useGardenStore';
import { useTemplateStore } from '../store/useTemplateStore';
import type { GardenPlan, PlanTemplate } from '../types/garden';

type TemplateBrowserProps = {
  onClose: () => void;
  onApply: (template: PlanTemplate) => void;
  sourcePlan?: GardenPlan | null;
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function TemplateBrowser({ onClose, onApply, sourcePlan }: TemplateBrowserProps) {
  const currentPlan = useGardenStore((state) => state.plan);
  const plan = sourcePlan ?? currentPlan;
  const templates = useTemplateStore((state) => state.templates);
  const loadTemplates = useTemplateStore((state) => state.loadTemplates);
  const [name, setName] = useState(`${plan.name} template`);
  const [status, setStatus] = useState('Ready');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const templateName = name.trim();

    if (!templateName) {
      setStatus('Enter a template name');
      return;
    }

    setBusy(true);
    setStatus('Saving…');

    try {
      const template: PlanTemplate = {
        id: createId('template'),
        name: templateName,
        plan,
        updatedAt: new Date().toISOString(),
      };

      await saveTemplate(template);
      await loadTemplates();
      setStatus(`Saved “${templateName}”`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(template: PlanTemplate) {
    if (!window.confirm(`Delete template “${template.name}”?`)) {
      return;
    }

    setBusy(true);
    setStatus('Deleting…');

    try {
      await deleteTemplate(template.id);
      await loadTemplates();
      setStatus(`Deleted “${template.name}”`);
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
      <section className="plant-database" role="dialog" aria-modal="true" aria-label="Plan templates">
        <header className="modal-header">
          <div className="modal-title">
            <Bookmark size={18} />
            <h2>Plan templates</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="plant-database-body">
          <form className="plant-form" onSubmit={(event) => void handleSave(event)}>
            <h3>{sourcePlan ? `Save “${sourcePlan.name}” as template` : 'Save current plan'}</h3>

            <label className="field">
              <span>Template name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Starter bed"
              />
            </label>

            <p className="hint">Saves garden size, zones, and plants.</p>

            <div className="form-actions">
              <button type="submit" className="primary-button" disabled={busy || !name.trim()}>
                Save as template
              </button>
            </div>

            <p className="form-status" role="status">{status}</p>
          </form>

          <div className="plant-list">
            <div className="plant-list-heading">
              <h3>Stored templates</h3>
              <span>{templates.length} templates</span>
            </div>

            {templates.length === 0
              ? <p className="hint">No templates yet. Save the current plan on the left.</p>
              : (
                  <div className="plant-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Template</th>
                          <th>Size (L × W)</th>
                          <th>Zones</th>
                          <th>Plants</th>
                          <th>Saved</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {templates.map((template) => (
                          <tr key={template.id}>
                            <td>{template.name}</td>
                            <td>{template.plan.widthCm} × {template.plan.heightCm} cm</td>
                            <td>{template.plan.zones.length}</td>
                            <td>{template.plan.plants.length}</td>
                            <td>{formatDate(template.updatedAt)}</td>
                            <td>
                              <div className="plant-row-actions">
                                <button
                                  type="button"
                                  className="place-button"
                                  onClick={() => onApply(template)}
                                >
                                  Apply
                                </button>
                                <button
                                  type="button"
                                  className="danger-button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(template)}
                                >
                                  Delete
                                </button>
                              </div>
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
