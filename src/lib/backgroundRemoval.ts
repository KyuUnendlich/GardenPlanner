import { invoke } from '@tauri-apps/api/core';

export type BackgroundModel = 'u2netp' | 'isnet' | 'birefnet';

export interface RemoveBackgroundOptions {
  inputPath: string;
  outputPath: string;
  model?: BackgroundModel;
  feather?: number;
  refine?: boolean;
  threshold?: number;
  choke?: number;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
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
    },
  });

  return result.output_path;
}
