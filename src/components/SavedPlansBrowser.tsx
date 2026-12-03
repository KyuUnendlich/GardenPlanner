import { useEffect } from 'react';
import { Bookmark, Database, Trash, X } from 'lucide-react';
import type { PlanSummary } from '../lib/planRepository';

type SavedPlansBrowserProps = {
  plans: PlanSummary[];
  selectedPlanId: string;
  position: { left: number; top: number } | null;
  busy: boolean;
  onClose: () => void;
  onOpen: (planId: string) => void;
  onSaveAsTemplate: (planId: string) => void;
  onDelete: (planId: string) => void;
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function SavedPlansBrowser({
  plans,
  selectedPlanId,
  position,
  busy,
  onClose,
  onOpen,
  onSaveAsTemplate,
  onDelete,
}: SavedPlansBrowserProps) {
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
      <div className="saved-plans-scrim" onMouseDown={onClose} />
      <section
        className="saved-plans-popover"
        style={{ left: position?.left ?? 12, top: position?.top ?? 58 }}
        role="dialog"
        aria-label="Saved plans"
      >
        <header className="modal-header">
          <div className="modal-title">
            <Database size={18} />
            <h2>Saved plans</h2>
          </div>
          <button type="button" className="icon-button" title="Close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="saved-plans-body">
          {plans.length === 0
            ? <p className="hint">No saved plans yet. Save the current plan from the toolbar first.</p>
            : (
                <div className="plant-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Plan</th>
                        <th>Last saved</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {plans.map((plan) => (
                        <tr key={plan.id}>
                          <td>
                            {plan.name}
                            {plan.id === selectedPlanId
                              ? <span className="plan-current-badge">Current</span>
                              : null}
                          </td>
                          <td>{formatDate(plan.updatedAt)}</td>
                          <td>
                            <div className="plant-row-actions">
                              <button
                                type="button"
                                className="place-button"
                                disabled={busy}
                                onClick={() => onOpen(plan.id)}
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                className="template-button"
                                disabled={busy}
                                onClick={() => onSaveAsTemplate(plan.id)}
                              >
                                <Bookmark size={13} />
                                Template
                              </button>
                              <button
                                type="button"
                                className="danger-button"
                                disabled={busy}
                                onClick={() => onDelete(plan.id)}
                              >
                                <Trash size={13} />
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
      </section>
    </>
  );
}
