import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export type BackgroundModel = 'u2netp' | 'isnet' | 'birefnet';

export interface RemoveBackgroundOptions {
  inputPath: string;
  outputPath: string;
  model?: BackgroundModel;
  feather?: number;
  refine?: boolean;
  threshold?: number;
  choke?: number;
  allowDownload?: boolean;
}

export type BackgroundProgress =
  | { kind: 'download'; model: BackgroundModel; downloaded: number; total: number | null }
  | { kind: 'inference' };

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function onBackgroundProgress(
  handler: (progress: BackgroundProgress) => void,
): Promise<UnlistenFn> {
  return listen<BackgroundProgress>('bg-progress', (event) => handler(event.payload));
}

export async function removeImageBackground(options: RemoveBackgroundOptions): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Background removal is only available in the desktop app');
  }

  const result = await invoke<{ output_path: string }>('remove_background', {
    request: {
      inputPath: options.inputPath,
      outputPath: options.outputPath,
      model: options.model ?? null,
      feather: options.feather ?? null,
      refine: options.refine ?? null,
      threshold: options.threshold ?? null,
      choke: options.choke ?? null,
      allowDownload: options.allowDownload ?? false,
    },
  });

  return result.output_path;
}
