import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { create } from 'zustand';
import { useEditorStore } from './useEditorStore';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'up-to-date'
  | 'error';

type UpdateStore = {
  status: UpdateStatus;
  dialogOpen: boolean;
  currentVersion: string;
  version: string;
  notes: string;
  progressPercent: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  errorMessage: string | null;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  startDownloadAndInstall: () => Promise<void>;
  closeDialog: () => void;
};

let pendingUpdate: Update | null = null;
let checkSequence = 0;
let currentVersionCache: string | null = null;

async function resolveCurrentVersion(): Promise<string> {
  if (currentVersionCache !== null) {
    return currentVersionCache;
  }

  try {
    currentVersionCache = await getVersion();
  } catch {
    currentVersionCache = '';
  }

  return currentVersionCache;
}

function describeUpdateError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);

  if (raw.includes('Could not fetch a valid release JSON')) {
    return 'No published release with update metadata (latest.json) was found on GitHub yet. Draft and prerelease releases are not used for auto-updates.';
  }

  if (/network|dns|connect|timeout|timed out/i.test(raw)) {
    return `Could not reach GitHub to check for updates. Check your internet connection and try again.`;
  }

  return raw || 'An unknown error occurred while updating.';
}

function releasePendingUpdate() {
  const handle = pendingUpdate;
  pendingUpdate = null;

  if (handle) {
    void handle.close().catch(() => {});
  }
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  status: 'idle',
  dialogOpen: false,
  currentVersion: '',
  version: '',
  notes: '',
  progressPercent: null,
  downloadedBytes: 0,
  totalBytes: null,
  errorMessage: null,

  checkForUpdates: async (manual = false) => {
    const currentStatus = get().status;

    if (
      currentStatus === 'checking'
      || currentStatus === 'downloading'
      || currentStatus === 'installing'
    ) {
      return;
    }

    if (!isTauri()) {
      if (manual) {
        set({
          status: 'error',
          dialogOpen: true,
          errorMessage: 'Updates are only available in the installed desktop app.',
        });
      }
      return;
    }

    const sequence = ++checkSequence;
    releasePendingUpdate();

    set({
      status: 'checking',
      dialogOpen: manual,
      errorMessage: null,
      version: '',
      notes: '',
      progressPercent: null,
      downloadedBytes: 0,
      totalBytes: null,
    });

    try {
      const [currentVersion, update] = await Promise.all([
        resolveCurrentVersion(),
        check({ timeout: 15000 }),
      ]);

      if (sequence !== checkSequence) {
        if (update) {
          void update.close().catch(() => {});
        }
        return;
      }

      if (!update) {
        set({
          status: manual ? 'up-to-date' : 'idle',
          dialogOpen: manual,
          currentVersion,
          version: '',
          notes: '',
          errorMessage: null,
        });
        return;
      }

      pendingUpdate = update;
      set({
        status: 'available',
        dialogOpen: true,
        currentVersion: update.currentVersion || currentVersion,
        version: update.version,
        notes: update.body?.trim() ?? '',
        errorMessage: null,
      });
    } catch (error) {
      if (sequence !== checkSequence) {
        return;
      }

      if (manual) {
        set({
          status: 'error',
          dialogOpen: true,
          errorMessage: describeUpdateError(error),
        });
      } else {
        set({
          status: 'idle',
          dialogOpen: false,
          errorMessage: null,
        });
      }
    }
  },

  startDownloadAndInstall: async () => {
    const update = pendingUpdate;

    if (!update || get().status !== 'available') {
      return;
    }

    let downloaded = 0;
    let total: number | null = null;

    set({
      status: 'downloading',
      dialogOpen: true,
      progressPercent: 0,
      downloadedBytes: 0,
      totalBytes: null,
      errorMessage: null,
    });

    try {
      await update.download(
        (event) => {
          if (event.event === 'Started') {
            total = event.data.contentLength ?? null;
            downloaded = 0;
            set({
              totalBytes: total,
              downloadedBytes: 0,
              progressPercent: total ? 0 : null,
            });
            return;
          }

          if (event.event === 'Progress') {
            downloaded += event.data.chunkLength;
            set({
              downloadedBytes: downloaded,
              progressPercent:
                total && total > 0
                  ? Math.min(100, Math.floor((downloaded / total) * 100))
                  : null,
            });
            return;
          }

          set({
            progressPercent: 100,
            downloadedBytes: total ?? downloaded,
          });
        },
        { timeout: 600000 },
      );

      set({ status: 'installing', progressPercent: 100 });
      useEditorStore.getState().setActionMessage('Installing update — the app will restart automatically.');
      await nextPaint();

      await update.install({ restartAfterInstall: true });
      pendingUpdate = null;

      try {
        await relaunch();
      } catch {
      }

      set({ status: 'idle', dialogOpen: false });
    } catch (error) {
      set({
        status: 'error',
        dialogOpen: true,
        progressPercent: null,
        errorMessage: describeUpdateError(error),
      });
    }
  },

  closeDialog: () => {
    const status = get().status;

    if (status === 'downloading' || status === 'installing') {
      return;
    }

    checkSequence += 1;
    releasePendingUpdate();
    set({
      status: 'idle',
      dialogOpen: false,
      errorMessage: null,
      progressPercent: null,
    });
  },
}));
