import type { LabelFormat } from '../models/label-viewer.models.ts';

export interface ImagePreview {
  readonly blob: Blob;
  readonly objectUrl: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: string;
}

const MAX_IMAGE_PIXELS = 40_000_000;

export class ImageRendererService {
  async createPreview(bytes: Uint8Array, format: Extract<LabelFormat, 'png' | 'jpeg'>): Promise<ImagePreview> {
    const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = new Blob([bytes as BlobPart], { type: mimeType });
    let bitmap: ImageBitmap;

    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      throw new Error(`The decoded ${format.toUpperCase()} data is corrupted or unsupported by this browser.`);
    }

    const { width, height } = bitmap;
    bitmap.close();
    if (width === 0 || height === 0 || width * height > MAX_IMAGE_PIXELS) {
      throw new Error('This image is too large to preview safely.');
    }

    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      width,
      height,
      mimeType
    };
  }

  async convertToPng(blob: Blob): Promise<Blob> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      throw new Error('The image preview could not be prepared as PNG.');
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('The browser could not create a canvas for the PNG preview.');
      }
      context.drawImage(bitmap, 0, 0);
      return await canvasToBlob(canvas);
    } finally {
      bitmap.close();
    }
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('The browser could not export the label preview as PNG.'));
      }
    }, 'image/png');
  });
}
