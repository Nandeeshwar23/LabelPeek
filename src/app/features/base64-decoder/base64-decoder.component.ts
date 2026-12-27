import { Component, computed, input, OnDestroy, output, signal } from '@angular/core';
import { LucideBarcode, LucideCopy, LucideDownload, LucideUpload } from '@lucide/angular';
import { Base64DecoderService } from '../base64-label-viewer/services/base64-decoder.service';
import { FormatDetectionService } from '../base64-label-viewer/services/format-detection.service';
import { type DecodedContent, describeContent } from './decoded-content';

const MAX_TEXT_FILE_SIZE = 32 * 1024 * 1024;
const MAX_DISPLAY_CHARACTERS = 200_000;
const DECODE_DELAY_MS = 250;

interface DecodeResult {
  readonly bytes: Uint8Array;
  readonly content: DecodedContent;
  readonly isLabel: boolean;
}

@Component({
  selector: 'app-base64-decoder',
  standalone: true,
  imports: [LucideBarcode, LucideCopy, LucideDownload, LucideUpload],
  host: {
    '(window:dragover)': 'onDragOver($event)',
    '(window:dragleave)': 'onDragLeave($event)',
    '(window:drop)': 'onDrop($event)'
  },
  templateUrl: './base64-decoder.component.html'
})
export class Base64DecoderComponent implements OnDestroy {
  private readonly decoder = new Base64DecoderService();
  private readonly detector = new FormatDetectionService();
  private decodeTimer: ReturnType<typeof setTimeout> | undefined;
  private fileLoadId = 0;

  /** False while another tab is showing, so dropped files go to the visible tool only. */
  readonly active = input(true);
  readonly openLabel = output<string>();

  readonly inputText = signal('');
  readonly result = signal<DecodeResult | null>(null);
  readonly errorMessage = signal('');
  readonly feedback = signal('');
  readonly dragging = signal(false);
  readonly displayText = computed(() => {
    const content = this.result()?.content;
    if (!content) {
      return '';
    }
    return content.kind === 'text' ? content.text.slice(0, MAX_DISPLAY_CHARACTERS) : content.hexPreview;
  });
  readonly notice = computed(() => {
    const result = this.result();
    if (result?.content.kind === 'binary') {
      return result.bytes.length > 512
        ? 'This is a file, not text. The first 512 bytes are shown; download it to open it.'
        : 'This is not text, so its bytes are shown. Download it to open it.';
    }
    return result && result.content.text.length > MAX_DISPLAY_CHARACTERS
      ? 'Only the first 200,000 characters are shown. Copy and download include everything.'
      : '';
  });

  onInput(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) {
      this.fileLoadId += 1;
      this.setInput(event.target.value);
      this.decodeTimer = setTimeout(() => this.decode(), DECODE_DELAY_MS);
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    const file = event.target.files?.[0];
    event.target.value = '';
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

  clear(): void {
    this.fileLoadId += 1;
    this.setInput('');
  }

  async copyText(): Promise<void> {
    const content = this.result()?.content;
    if (content?.kind !== 'text') {
      return;
    }
    try {
      await navigator.clipboard.writeText(content.text);
      this.feedback.set('Copied to clipboard.');
    } catch {
      this.feedback.set('Clipboard access is unavailable. Select the text and copy it manually.');
    }
  }

  download(): void {
    const result = this.result();
    if (!result) {
      return;
    }
    const { content } = result;
    // Original bytes are saved, so the text encoding is preserved.
    const type = content.kind === 'text' ? 'text/plain' : content.mimeType;
    const extension = content.kind === 'text' ? 'txt' : content.extension;
    const url = URL.createObjectURL(new Blob([result.bytes as BlobPart], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `decoded.${extension}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  ngOnDestroy(): void {
    clearTimeout(this.decodeTimer);
  }

  private setInput(text: string): void {
    clearTimeout(this.decodeTimer);
    this.inputText.set(text);
    this.result.set(null);
    this.errorMessage.set('');
    this.feedback.set('');
  }

  private async loadFile(file: File): Promise<void> {
    const loadId = ++this.fileLoadId;
    this.setInput('');
    if (file.size > MAX_TEXT_FILE_SIZE) {
      this.errorMessage.set('This Base64 text file is too large to load (maximum 32 MB).');
      return;
    }
    try {
      const text = await file.text();
      if (loadId === this.fileLoadId) {
        this.setInput(text);
        this.decode();
      }
    } catch {
      this.errorMessage.set('The selected file could not be read as text.');
    }
  }

  private decode(): void {
    if (!this.inputText().trim()) {
      return;
    }
    try {
      const { bytes } = this.decoder.decode(this.inputText());
      if (bytes.length === 0) {
        throw new Error('The Base64 input decoded to empty content.');
      }
      this.result.set({
        bytes,
        content: describeContent(bytes),
        isLabel: this.detector.detect(bytes).status === 'detected'
      });
    } catch (error: unknown) {
      this.errorMessage.set(error instanceof Error ? error.message : 'The input could not be decoded.');
    }
  }
}
