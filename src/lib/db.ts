import Database from '@tauri-apps/plugin-sql';

const databasePath = 'sqlite:garden-planner.db';

let databasePromise: ReturnType<typeof Database.load> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getDatabase() {
  if (!isTauriRuntime()) {
    return null;
  }

  databasePromise ??= Database.load(databasePath);
  return databasePromise;
}
