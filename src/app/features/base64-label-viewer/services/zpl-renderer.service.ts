import type { PrintDensity } from '../models/label-viewer.models.ts';
import { canvasToBlob } from './image-renderer.service.ts';

export interface ZplLabelImage {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
}

export interface ZplPreview {
  readonly labels: readonly ZplLabelImage[];
  readonly diagnostics: readonly string[];
}

export class ZplRendererService {
  async render(source: string, printDensity: PrintDensity): Promise<ZplPreview> {
    const { renderZpl } = await import('zplr/web');
    const job = await renderZpl(source, {
      printDensity,
      limits: {
        maxDimension: 8192,
        // Counted across every label in the job; one 4 x 6 in label at 600 dpi is about 9 million.
        maxPixels: 40_000_000,
        maxGraphicBytes: 2_000_000,
        maxSessionBytes: 4_000_000,
        maxTemplateDepth: 8,
        maxExpandedCommands: 25_000,
        maxLabels: 10
      }
    });

    if (job.labels.length === 0) {
      throw new Error('The ZPL renderer found no printable labels. Check the label commands and dimensions.');
    }

    const labels: ZplLabelImage[] = [];
    for (const label of job.labels) {
      labels.push({ blob: await canvasToBlob(label.canvas), width: label.width, height: label.height });
    }

    return {
      labels,
      diagnostics: job.diagnostics
        .filter((diagnostic) => diagnostic.severity !== 'info')
        .map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`)
    };
  }
}
