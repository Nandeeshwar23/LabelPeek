import { Component, computed, effect, ElementRef, input, OnDestroy, signal, ViewChild } from '@angular/core';
import {
  LucideBarcode,
  LucideChevronLeft,
  LucideChevronRight,
  LucideCopy,
  LucideDownload,
  LucideLoaderCircle,
  LucideMinus,
  LucidePlus,
  LucideRotateCw,
  LucideUpload
} from '@lucide/angular';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  DecodedBase64Payload,
  FormatDetectionResult,
  LabelFormat,
  LabelMetadata,
  ManualFormat,
  PrintDensity
} from './models/label-viewer.models';
import { Base64DecoderService } from './services/base64-decoder.service';
import { FormatDetectionService } from './services/format-detection.service';
import { canvasToBlob, ImageRendererService } from './services/image-renderer.service';
import { PdfRendererService } from './services/pdf-renderer.service';
import { type ZplLabelImage, ZplRendererService } from './services/zpl-renderer.service';

const MAX_TEXT_FILE_SIZE = 32 * 1024 * 1024;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
const FORMAT_DETAILS: Record<LabelFormat, { displayName: string; mimeType: string; extension: string }> = {
  zpl: { displayName: 'ZPL Label', mimeType: 'text/plain;charset=utf-8', extension: 'zpl' },
  png: { displayName: 'PNG Image', mimeType: 'image/png', extension: 'png' },
  jpeg: { displayName: 'JPEG Image', mimeType: 'image/jpeg', extension: 'jpg' },
  pdf: { displayName: 'PDF Document', mimeType: 'application/pdf', extension: 'pdf' }
};

@Component({
  selector: 'app-base64-label-viewer',
  standalone: true,
  imports: [
    LucideBarcode,
    LucideChevronLeft,
    LucideChevronRight,
    LucideCopy,
    LucideDownload,
    LucideLoaderCircle,
    LucideMinus,
    LucidePlus,
    LucideRotateCw,
    LucideUpload
  ],
  host: {
    '(window:resize)': 'refit()',
    '(window:dragover)': 'onDragOver($event)',
    '(window:dragleave)': 'onDragLeave($event)',
    '(window:drop)': 'onDrop($event)'
  },
  templateUrl: './base64-label-viewer.component.html'
})
export class Base64LabelViewerComponent implements OnDestroy {
  @ViewChild('previewViewport') private previewViewport?: ElementRef<HTMLDivElement>;
  @ViewChild('pdfCanvas') private pdfCanvas?: ElementRef<HTMLCanvasElement>;

  private readonly decoder = new Base64DecoderService();
  private readonly detector = new FormatDetectionService();
  private readonly imageRenderer = new ImageRendererService();
  private readonly zplRenderer = new ZplRendererService();
  private readonly pdfRenderer = new PdfRendererService();

  private decodedPayload: DecodedBase64Payload | null = null;
  private currentPdf: PDFDocumentProxy | null = null;
  private imageBlob: Blob | null = null;
  private zplLabels: readonly ZplLabelImage[] = [];
  private fitted = true;
  private operationId = 0;
  private pdfRenderId = 0;
  private previewUrl: string | null = null;

  /** False while another tab is showing; dropped files are then ignored. */
  readonly active = input(true);
  readonly inputText = signal('');
  readonly loading = signal(false);
  readonly pdfPageLoading = signal(false);
  readonly errorMessage = signal('');
  readonly detection = signal<FormatDetectionResult | null>(null);
  readonly selectedFormat = signal<ManualFormat>('');
  readonly format = signal<LabelFormat | null>(null);
  readonly metadata = signal<LabelMetadata | null>(null);
  readonly previewImageUrl = signal<string | null>(null);
  readonly previewPngBlob = signal<Blob | null>(null);
  readonly decodedZpl = signal('');
  readonly activeTab = signal<'label' | 'source'>('label');
  readonly density = signal<PrintDensity>(8);
  readonly rotation = signal(0);
  readonly dragging = signal(false);
  readonly feedback = signal('');
  readonly zoomScale = signal(1);
  readonly currentPage = signal(1);
  readonly pageCount = signal(0);

  readonly zoomPercent = computed(() => Math.round(this.zoomScale() * 100));
  readonly previewWidth = computed(() => {
    const width = this.metadata()?.width;
    return width ? Math.round(width * this.zoomScale()) : 0;
  });
  readonly previewHeight = computed(() => {
    const height = this.metadata()?.height;
    return height ? Math.round(height * this.zoomScale()) : 0;
  });
  readonly isSideways = computed(() => this.rotation() % 180 !== 0);
  readonly minZoomReached = computed(() => this.zoomScale() <= MIN_ZOOM);
  readonly maxZoomReached = computed(() => this.zoomScale() >= MAX_ZOOM);
  /** Physical size; unknown for images because their print resolution is not recorded reliably. */
  readonly printSize = computed(() => {
    const info = this.metadata();
    if (!info?.width || !info.height || (info.format !== 'zpl' && info.format !== 'pdf')) {
      return null;
    }
    const unitsPerInch = info.format === 'zpl' ? this.density() * 25.4 : 72;
    const inches = (value: number) => {
      const exact = value / unitsPerInch;
      // Dot counts are rounded for nominal sizes, so 1218 dots at 203 dpi should read 6, not 5.99.
      const nominal = Math.round(exact * 4) / 4;
      return String(Math.abs(exact - nominal) < 0.02 ? nominal : Number(exact.toFixed(2)));
    };
    return `${inches(info.width)} × ${inches(info.height)} in`;
  });
  readonly densityOptions: ReadonlyArray<{ value: PrintDensity; label: string }> = [
    { value: 8, label: '203 dpi' },
    { value: 12, label: '300 dpi' },
    { value: 24, label: '600 dpi' }
  ];
  readonly formatOptions: ReadonlyArray<{ value: LabelFormat; label: string }> = [
    { value: 'zpl', label: 'ZPL' },
    { value: 'png', label: 'PNG Image' },
    { value: 'jpeg', label: 'JPEG Image' },
    { value: 'pdf', label: 'PDF Document' }
  ];

  constructor() {
    // The window may have been resized while this tab was hidden.
    effect(() => {
      if (this.active()) {
        void this.afterViewUpdate().then(() => this.refit());
      }
    });
  }

  async openBase64(text: string): Promise<void> {
    this.inputText.set(text);
    await this.decodeAndPreview();
  }

  onInput(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement)) {
      return;
    }

    this.inputText.set(target.value);
    this.invalidateAndReset();
    const inputType = event instanceof InputEvent ? event.inputType : '';
    if ((inputType === 'insertFromPaste' || inputType === 'insertFromDrop') && target.value.trim()) {
      void this.decodeAndPreview();
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const file = target.files?.[0];
    target.value = '';
    if (file) {
      await this.loadFile(file);
    }
  }

  onDragOver(event: DragEvent): void {
    if (this.active() && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.dragging.set(true);
    }
  }

  onDragLeave(event: DragEvent): void {
    if (!event.relatedTarget) {
      this.dragging.set(false);
    }
  }

  onDrop(event: DragEvent): void {
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (this.active() && file) {
      event.preventDefault();
      void this.loadFile(file);
    }
  }

  async decodeAndPreview(): Promise<void> {
    this.invalidateAndReset();
    const operation = ++this.operationId;
    this.errorMessage.set('');

    if (!this.inputText().trim()) {
      this.errorMessage.set('Paste Base64 label content or choose a text file first.');
      return;
    }

    this.loading.set(true);
    try {
      const payload = this.decoder.decode(this.inputText());
      if (payload.bytes.length === 0) {
        throw new Error('The Base64 input decoded to empty content.');
      }
      this.decodedPayload = payload;

      const detection = this.detector.detect(payload.bytes);
      this.detection.set(detection);
      if (detection.status === 'detected') {
        this.selectedFormat.set(detection.format);
        await this.renderFormat(detection.format, operation);
      }
    } catch (error: unknown) {
      if (this.isCurrentOperation(operation)) {
        this.errorMessage.set(this.toUserMessage(error, 'The label could not be decoded. Check the input and try again.'));
      }
    } finally {
      if (this.isCurrentOperation(operation)) {
        this.loading.set(false);
      }
    }
  }

  onManualFormatChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      this.selectedFormat.set(target.value as ManualFormat);
    }
  }

  async previewWithManualFormat(): Promise<void> {
    const format = this.selectedFormat();
    if (!format || !this.decodedPayload) {
      return;
    }

    this.clearPreview();
    const operation = ++this.operationId;
    this.errorMessage.set('');
    this.loading.set(true);
    try {
      await this.renderFormat(format, operation);
    } catch (error: unknown) {
      if (this.isCurrentOperation(operation)) {
        this.errorMessage.set(this.toUserMessage(error, `The content could not be rendered as ${FORMAT_DETAILS[format].displayName}.`));
      }
    } finally {
      if (this.isCurrentOperation(operation)) {
        this.loading.set(false);
      }
    }
  }

  clearAll(): void {
    this.inputText.set('');
    this.invalidateAndReset();
    this.errorMessage.set('');
  }

  zoomIn(): void {
    this.fitted = false;
    this.setZoom(this.zoomScale() * 1.25);
  }

  zoomOut(): void {
    this.fitted = false;
    this.setZoom(this.zoomScale() / 1.25);
  }

  actualSize(): void {
    this.fitted = false;
    this.setZoom(1);
  }

  fitToScreen(): void {
    this.fitted = true;
    const info = this.metadata();
    const viewport = this.previewViewport?.nativeElement;
    // A hidden viewport (source tab open) has no size; it is refitted when shown again.
    if (!info?.width || !info.height || !viewport?.clientWidth) {
      return;
    }
    const width = this.isSideways() ? info.height : info.width;
    const height = this.isSideways() ? info.width : info.height;
    // PDF pages are vector content, so they may be enlarged to fill the space.
    const limit = info.format === 'pdf' ? MAX_ZOOM : 1;
    this.setZoom(Math.min((viewport.clientWidth - 48) / width, (viewport.clientHeight - 48) / height, limit));
  }

  refit(): void {
    if (this.fitted) {
      this.fitToScreen();
    }
  }

  rotate(): void {
    this.rotation.update((degrees) => (degrees + 90) % 360);
    this.refit();
  }

  async showTab(tab: 'label' | 'source'): Promise<void> {
    this.activeTab.set(tab);
    if (tab === 'label') {
      await this.afterViewUpdate();
      this.refit();
    }
  }

  async onDensityChange(event: Event): Promise<void> {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    this.density.set(Number(event.target.value) as PrintDensity);
    if (this.format() === 'zpl') {
      this.selectedFormat.set('zpl');
      await this.previewWithManualFormat();
    }
  }

  previousPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  async copyZplSource(): Promise<void> {
    const source = this.decodedZpl();
    if (!source) {
      return;
    }
    try {
      await navigator.clipboard.writeText(source);
      this.feedback.set('ZPL source copied to clipboard.');
    } catch {
      this.feedback.set('Clipboard access is unavailable. Select the source and copy it manually.');
    }
  }

  downloadOriginal(): void {
    const payload = this.decodedPayload;
    if (!payload) {
      return;
    }
    const format = this.format();
    const mimeType = format ? FORMAT_DETAILS[format].mimeType : 'application/octet-stream';
    const extension = format ? FORMAT_DETAILS[format].extension : 'bin';
    this.downloadBlob(new Blob([payload.bytes as BlobPart], { type: mimeType }), `label-original.${extension}`);
  }

  downloadZplSource(): void {
    const source = this.decodedZpl();
    if (source) {
      this.downloadBlob(new Blob([source], { type: 'text/plain;charset=utf-8' }), 'label-source.zpl');
    }
  }

  async downloadPreviewPng(): Promise<void> {
    try {
      let blob: Blob | null = null;
      if (this.format() === 'pdf') {
        blob = this.currentPdf ? await canvasToBlob(await this.pdfRenderer.exportPage(this.currentPdf, this.currentPage())) : null;
      } else if (this.format() === 'jpeg' && this.imageBlob) {
        blob = await this.imageRenderer.convertToPng(this.imageBlob);
      } else {
        blob = this.previewPngBlob();
      }

      if (!blob) {
        throw new Error('There is no rendered preview to download yet.');
      }
      this.downloadBlob(blob, 'label-preview.png');
      this.feedback.set('PNG downloaded.');
    } catch (error: unknown) {
      this.errorMessage.set(this.toUserMessage(error, 'The preview could not be exported as PNG.'));
    }
  }

  ngOnDestroy(): void {
    this.operationId += 1;
    this.releasePreviewUrl();
    void this.pdfRenderer.closeDocument();
  }

  private async loadFile(file: File): Promise<void> {
    this.invalidateAndReset();
    if (file.size > MAX_TEXT_FILE_SIZE) {
      this.errorMessage.set('This Base64 text file is too large to load (maximum 32 MB).');
      return;
    }
    const operation = this.operationId;
    try {
      const text = await file.text();
      if (!this.isCurrentOperation(operation)) {
        return;
      }
      this.inputText.set(text);
    } catch {
      this.errorMessage.set('The selected file could not be read as Base64 text.');
      return;
    }
    await this.decodeAndPreview();
  }

  private goToPage(pageNumber: number): void {
    if (pageNumber < 1 || pageNumber > this.pageCount()) {
      return;
    }
    if (this.format() === 'pdf') {
      void this.renderPdfPage(pageNumber);
    } else {
      this.showZplLabel(pageNumber);
    }
  }

  private showZplLabel(labelNumber: number): void {
    const label = this.zplLabels[labelNumber - 1];
    if (!label) {
      return;
    }
    this.currentPage.set(labelNumber);
    this.setPreviewUrl(label.blob);
    this.previewPngBlob.set(label.blob);
    this.metadata.update((info) => info ? { ...info, width: label.width, height: label.height } : info);
    this.refit();
  }

  private async renderFormat(format: LabelFormat, operation: number): Promise<void> {
    const payload = this.decodedPayload;
    if (!payload) {
      throw new Error('Decode the Base64 content before choosing a preview format.');
    }

    this.format.set(format);
    const formatDetails = FORMAT_DETAILS[format];
    switch (format) {
      case 'zpl': {
        const source = this.getZplSource();
        this.decodedZpl.set(source);
        const result = await this.zplRenderer.render(source, this.density());
        if (!this.isCurrentOperation(operation)) {
          return;
        }
        this.zplLabels = result.labels;
        this.pageCount.set(result.labels.length);
        this.metadata.set({
          format,
          displayName: formatDetails.displayName,
          mimeType: formatDetails.mimeType,
          byteLength: payload.bytes.length,
          diagnostics: result.diagnostics
        });
        await this.afterViewUpdate();
        if (this.isCurrentOperation(operation)) {
          this.showZplLabel(1);
        }
        break;
      }
      case 'png':
      case 'jpeg': {
        const result = await this.imageRenderer.createPreview(payload.bytes, format);
        if (!this.isCurrentOperation(operation)) {
          URL.revokeObjectURL(result.objectUrl);
          return;
        }
        this.imageBlob = result.blob;
        this.setPreviewUrl(result.blob, result.objectUrl);
        this.previewPngBlob.set(format === 'png' ? result.blob : null);
        this.metadata.set({
          format,
          displayName: formatDetails.displayName,
          mimeType: result.mimeType,
          byteLength: payload.bytes.length,
          width: result.width,
          height: result.height
        });
        await this.afterViewUpdate();
        this.fitToScreen();
        break;
      }
      case 'pdf': {
        const assetBaseUrl = new URL('assets/pdfjs/', document.baseURI).toString();
        const workerUrl = new URL('build/pdf.worker.min.mjs', assetBaseUrl).toString();
        const pdf = await this.pdfRenderer.openDocument(payload.bytes, workerUrl, assetBaseUrl);
        if (!this.isCurrentOperation(operation)) {
          await this.pdfRenderer.closeDocument();
          return;
        }
        this.currentPdf = pdf;
        this.pageCount.set(pdf.numPages);
        this.currentPage.set(1);
        const pageSize = await this.pdfRenderer.getPageSize(pdf, 1);
        if (!this.isCurrentOperation(operation)) {
          await this.pdfRenderer.closeDocument();
          return;
        }
        this.metadata.set({
          format,
          displayName: formatDetails.displayName,
          mimeType: formatDetails.mimeType,
          byteLength: payload.bytes.length,
          width: pageSize.width,
          height: pageSize.height
        });
        await this.afterViewUpdate();
        this.fitToScreen();
        await this.renderPdfPage(1);
        break;
      }
    }
  }

  private async renderPdfPage(pageNumber: number): Promise<void> {
    const pdf = this.currentPdf;
    const canvas = this.pdfCanvas?.nativeElement;
    if (!pdf || !canvas || pageNumber < 1 || pageNumber > pdf.numPages) {
      return;
    }

    const renderId = ++this.pdfRenderId;
    this.currentPage.set(pageNumber);
    this.pdfPageLoading.set(true);
    try {
      const pageSize = await this.pdfRenderer.getPageSize(pdf, pageNumber);
      if (renderId !== this.pdfRenderId || this.currentPdf !== pdf) {
        return;
      }
      this.metadata.update((metadata) => metadata ? { ...metadata, width: pageSize.width, height: pageSize.height } : metadata);
      await this.pdfRenderer.renderPage(pdf, pageNumber, canvas, this.zoomScale());
    } catch (error: unknown) {
      if (renderId === this.pdfRenderId) {
        this.errorMessage.set(this.toUserMessage(error, 'This PDF page could not be rendered.'));
      }
    } finally {
      if (renderId === this.pdfRenderId) {
        this.pdfPageLoading.set(false);
      }
    }
  }

  private getZplSource(): string {
    const detectedSource = this.detection();
    if (detectedSource && 'zplSource' in detectedSource && detectedSource.zplSource) {
      return detectedSource.zplSource;
    }

    if (!this.decodedPayload) {
      throw new Error('ZPL source is not available.');
    }

    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(this.decodedPayload.bytes).replace(/^\uFEFF/, '');
    } catch {
      try {
        return new TextDecoder('windows-1252', { fatal: true }).decode(this.decodedPayload.bytes);
      } catch {
        throw new Error('The selected ZPL content is not readable as UTF-8 or Windows-1252 text.');
      }
    }
  }

  private setZoom(scale: number): void {
    const bounded = Math.max(MIN_ZOOM, Math.min(scale, MAX_ZOOM));
    this.zoomScale.set(bounded);
    if (this.format() === 'pdf' && this.currentPdf) {
      void this.renderPdfPage(this.currentPage());
    }
  }

  private afterViewUpdate(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  private invalidateAndReset(): void {
    this.operationId += 1;
    this.loading.set(false);
    this.errorMessage.set('');
    this.feedback.set('');
    this.decodedPayload = null;
    this.detection.set(null);
    this.selectedFormat.set('');
    this.decodedZpl.set('');
    this.activeTab.set('label');
    this.clearPreview();
  }

  private clearPreview(): void {
    this.releasePreviewUrl();
    this.imageBlob = null;
    this.zplLabels = [];
    this.fitted = true;
    this.rotation.set(0);
    this.currentPdf = null;
    void this.pdfRenderer.closeDocument();
    this.pdfRenderId += 1;
    this.pdfPageLoading.set(false);
    this.format.set(null);
    this.metadata.set(null);
    this.previewPngBlob.set(null);
    this.currentPage.set(1);
    this.pageCount.set(0);
    this.zoomScale.set(1);
    const canvas = this.pdfCanvas?.nativeElement;
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  private releasePreviewUrl(): void {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    this.previewImageUrl.set(null);
  }

  private setPreviewUrl(blob: Blob, objectUrl?: string): void {
    this.releasePreviewUrl();
    this.previewUrl = objectUrl ?? URL.createObjectURL(blob);
    this.previewImageUrl.set(this.previewUrl);
  }

  private isCurrentOperation(operation: number): boolean {
    return operation === this.operationId;
  }

  private toUserMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message && error.name !== 'RenderingCancelledException') {
      return error.message;
    }
    return fallback;
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
