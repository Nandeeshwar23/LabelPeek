import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

const EXPORT_DPI = 300;
const MAX_EXPORT_PIXELS = 40_000_000;

export interface PdfPageSize {
  readonly width: number;
  readonly height: number;
}

export class PdfRendererService {
  private loadingTask: PDFDocumentLoadingTask | undefined;
  private document: PDFDocumentProxy | undefined;
  private renderTask: RenderTask | undefined;
  private modulePromise: Promise<typeof import('pdfjs-dist')> | undefined;

  async openDocument(bytes: Uint8Array, workerUrl: string, assetBaseUrl: string): Promise<PDFDocumentProxy> {
    await this.closeDocument();
    const pdfjs = await (this.modulePromise ??= import('pdfjs-dist'));
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

    const task = pdfjs.getDocument({
      data: bytes.slice(),
      cMapUrl: new URL('cmaps/', assetBaseUrl).toString(),
      cMapPacked: true,
      iccUrl: new URL('iccs/', assetBaseUrl).toString(),
      standardFontDataUrl: new URL('standard_fonts/', assetBaseUrl).toString(),
      wasmUrl: new URL('wasm/', assetBaseUrl).toString(),
      maxImageSize: 40_000_000,
      isEvalSupported: false
    });
    this.loadingTask = task;

    try {
      const document = await task.promise;
      if (this.loadingTask !== task) {
        await document.destroy();
        throw new Error('PDF loading was cancelled.');
      }
      this.document = document;
      this.loadingTask = undefined;
      return document;
    } catch {
      if (this.loadingTask === task) {
        this.loadingTask = undefined;
      }
      throw new Error('The PDF could not be opened. It may be corrupted, encrypted, or unsupported.');
    }
  }

  async getPageSize(document: PDFDocumentProxy, pageNumber: number): Promise<PdfPageSize> {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    return { width: viewport.width, height: viewport.height };
  }

  async renderPage(
    document: PDFDocumentProxy,
    pageNumber: number,
    canvas: HTMLCanvasElement,
    scale: number
  ): Promise<PdfPageSize | null> {
    this.cancelRender();
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(viewport.width * outputScale);
    canvas.height = Math.ceil(viewport.height * outputScale);
    canvas.style.width = `${Math.ceil(viewport.width)}px`;
    canvas.style.height = `${Math.ceil(viewport.height)}px`;

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('The browser could not create a canvas for the PDF preview.');
    }

    const task = page.render({
      canvas,
      canvasContext: context,
      viewport,
      transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0]
    });
    this.renderTask = task;
    try {
      await task.promise;
      return { width: viewport.width, height: viewport.height };
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'RenderingCancelledException') {
        return null;
      }
      throw error;
    } finally {
      if (this.renderTask === task) {
        this.renderTask = undefined;
      }
    }
  }

  /** Renders a page off screen at print resolution, independent of the preview zoom. */
  async exportPage(document: PDFDocumentProxy, pageNumber: number): Promise<HTMLCanvasElement> {
    const page = await document.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(EXPORT_DPI / 72, Math.sqrt(MAX_EXPORT_PIXELS / (base.width * base.height)));
    const viewport = page.getViewport({ scale });
    const canvas = window.document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('The browser could not create a canvas for the PNG export.');
    }
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas;
  }

  cancelRender(): void {
    this.renderTask?.cancel();
    this.renderTask = undefined;
  }

  async closeDocument(): Promise<void> {
    this.cancelRender();
    const loadingTask = this.loadingTask;
    const document = this.document;
    this.loadingTask = undefined;
    this.document = undefined;

    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    } else if (document) {
      await document.destroy().catch(() => undefined);
    }
  }
}
