import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useUpdateStore } from '../store/useUpdateStore';

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export default function UpdatePrompt() {
  const status = useUpdateStore((state) => state.status);
  const dialogOpen = useUpdateStore((state) => state.dialogOpen);
  const currentVersion = useUpdateStore((state) => state.currentVersion);
  const version = useUpdateStore((state) => state.version);
  const notes = useUpdateStore((state) => state.notes);
  const progressPercent = useUpdateStore((state) => state.progressPercent);
  const downloadedBytes = useUpdateStore((state) => state.downloadedBytes);
  const totalBytes = useUpdateStore((state) => state.totalBytes);
  const errorMessage = useUpdateStore((state) => state.errorMessage);
  const checkForUpdates = useUpdateStore((state) => state.checkForUpdates);
  const startDownloadAndInstall = useUpdateStore((state) => state.startDownloadAndInstall);
  const closeDialog = useUpdateStore((state) => state.closeDialog);

  const busy = status === 'downloading' || status === 'installing';

  useEffect(() => {
    if (!dialogOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();

        if (!busy) {
          closeDialog();
        }
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.stopImmediatePropagation();
      }
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [busy, closeDialog, dialogOpen]);

  if (!dialogOpen) {
    return null;
  }

  const title =
    status === 'checking'
      ? 'Checking for updates…'
      : status === 'available'
        ? 'Update available'
        : status === 'downloading'
          ? 'Downloading update…'
          : status === 'installing'
            ? 'Installing update…'
            : status === 'up-to-date'
              ? 'You’re up to date'
              : 'Update error';

  return (
    <div
      className="modal-backdrop update-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          closeDialog();
        }
      }}
    >
      <section
        key={status}
        className="plant-database update-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Application update"
      >
        <header className="modal-header">
          <div className="modal-title">
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            title="Close"
            aria-label="Close"
            disabled={busy}
            onClick={closeDialog}
          >
            <X size={18} />
          </button>
        </header>

        <div className="update-body">
          {status === 'checking' ? (
            <>
              <p>Looking for newer GardenPlanner releases on GitHub…</p>
              <div className="update-progress-track">
                <div className="update-progress-fill indeterminate" />
              </div>
              <div className="form-actions">
                <button type="button" onClick={closeDialog}>
                  Cancel
                </button>
              </div>
            </>
          ) : null}

          {status === 'available' ? (
            <>
              <p>
                GardenPlanner <strong>{version}</strong> is available. You are currently running{' '}
                <strong>{currentVersion || 'an earlier version'}</strong>.
              </p>
              <div className="update-notes">{notes || 'No release notes provided.'}</div>
              <p className="update-hint">
                Updating closes and restarts the app. If you have unsaved changes, click Later and save
                your plan with the Save toolbar button before updating.
              </p>
              <div className="form-actions">
                <button type="button" onClick={closeDialog}>
                  Later
                </button>
                <button
                  type="button"
                  className="primary-button"
                  autoFocus
                  onClick={() => void startDownloadAndInstall()}
                >
                  Update now
                </button>
              </div>
            </>
          ) : null}

          {status === 'downloading' ? (
            <>
              <p>Downloading GardenPlanner {version}…</p>
              <div className="update-progress-track">
                <div
                  className={`update-progress-fill${progressPercent === null ? ' indeterminate' : ''}`}
                  style={progressPercent === null ? undefined : { width: `${progressPercent}%` }}
                />
              </div>
              <span className="update-progress-label">
                {progressPercent !== null ? `${progressPercent}% · ` : ''}
                {formatMegabytes(downloadedBytes)} MB
                {totalBytes ? ` of ${formatMegabytes(totalBytes)} MB` : ''}
              </span>
            </>
          ) : null}

          {status === 'installing' ? (
            <>
              <p>Download complete. Installing GardenPlanner {version} now.</p>
              <p>The app will close and reopen automatically once the installer finishes.</p>
            </>
          ) : null}

          {status === 'up-to-date' ? (
            <>
              <p>GardenPlanner {currentVersion || 'installed version'} is up to date.</p>
              <div className="form-actions">
                <button type="button" className="primary-button" autoFocus onClick={closeDialog}>
                  Close
                </button>
              </div>
            </>
          ) : null}

          {status === 'error' ? (
            <>
              <p className="update-error-text">{errorMessage ?? 'An unexpected error occurred.'}</p>
              <div className="form-actions">
                <button
                  type="button"
                  className="primary-button"
                  autoFocus
                  onClick={() => void checkForUpdates(true)}
                >
                  Try again
                </button>
                <button type="button" onClick={closeDialog}>
                  Close
                </button>
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
