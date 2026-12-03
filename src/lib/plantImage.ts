const MAX_IMAGE_DIMENSION = 1024;
const WEBP_QUALITY = 0.85;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the image'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open the image'));
    image.src = source;
  });
}

function hasTransparentPixels(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  const { data } = context.getImageData(0, 0, width, height);

  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 255) {
      return true;
    }
  }

  return false;
}

export async function preparePlantImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose an image file');
  }

  const source = await readAsDataUrl(file);
  const image = await loadImage(source);
  const largestSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = largestSide > 0 ? Math.min(1, MAX_IMAGE_DIMENSION / largestSide) : 1;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Could not process the image');
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);

  if (hasTransparentPixels(context, width, height)) {
    return canvas.toDataURL('image/png');
  }

  const webp = canvas.toDataURL('image/webp', WEBP_QUALITY);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
}
