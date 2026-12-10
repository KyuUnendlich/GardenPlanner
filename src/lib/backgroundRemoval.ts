import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export type BackgroundModel = 'u2netp' | 'isnet' | 'birefnet' | 'birefnet-general';

export interface BackgroundSettings {
  model?: BackgroundModel;
  feather?: number;
  refine?: boolean;
  threshold?: number;
  choke?: number;
  allowDownload?: boolean;
}

export interface RemoveBackgroundOptions extends BackgroundSettings {
  inputPath: string;
  outputPath: string;
}

export interface RemoveBackgroundDataUrlOptions extends BackgroundSettings {
  imageDataUrl: string;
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
  if (!isTauriRuntime()) {
    return Promise.resolve(() => {});
  }

  return listen<BackgroundProgress>('bg-progress', (event) => handler(event.payload));
}

function requestPayload(options: BackgroundSettings) {
  return {
    model: options.model ?? null,
    feather: options.feather ?? null,
    refine: options.refine ?? null,
    threshold: options.threshold ?? null,
    choke: options.choke ?? null,
    allowDownload: options.allowDownload ?? false,
  };
}

export async function removeImageBackground(options: RemoveBackgroundOptions): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Background removal is only available in the desktop app');
  }

  const result = await invoke<{ output_path: string }>('remove_background', {
    request: {
      inputPath: options.inputPath,
      outputPath: options.outputPath,
      ...requestPayload(options),
    },
  });

  return result.output_path;
}

export async function isBackgroundModelAvailable(model: BackgroundModel): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>('background_model_available', { model });
}

export async function removeImageBackgroundFromDataUrl(
  options: RemoveBackgroundDataUrlOptions,
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Background removal is only available in the desktop app');
  }

  const result = await invoke<{ image_data_url: string }>('remove_background_data_url', {
    request: {
      imageDataUrl: options.imageDataUrl,
      ...requestPayload(options),
    },
  });

  return result.image_data_url;
}
