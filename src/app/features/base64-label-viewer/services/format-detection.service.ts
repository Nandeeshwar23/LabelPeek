import type { FormatDetectionResult } from '../models/label-viewer.models.ts';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RECOGNIZED_ZPL_COMMANDS = new Set([
  'FO', 'FT', 'FD', 'FS', 'BY', 'BC', 'BQN', 'BQ', 'B3', 'BE', 'BU', 'PW', 'LL', 'LH',
  'LS', 'CI', 'CF', 'A0', 'A0N', 'GB', 'GC', 'GD', 'GF', 'GFA', 'XG', 'FB', 'FP', 'FR', 'FX'
]);

export class FormatDetectionService {
  detect(bytes: Uint8Array): FormatDetectionResult {
    if (this.hasPngSignature(bytes)) {
      return { status: 'detected', format: 'png', displayName: 'PNG Image' };
    }

    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { status: 'detected', format: 'jpeg', displayName: 'JPEG Image' };
    }

    if (this.hasPdfSignature(bytes)) {
      return { status: 'detected', format: 'pdf', displayName: 'PDF Document' };
    }

    const textResult = this.decodeText(bytes);
    if (!textResult || !this.looksLikeText(textResult.text)) {
      return {
        status: 'unsupported',
        message: 'The decoded content does not match a supported label format.'
      };
    }

    const normalizedText = textResult.text.replace(/^\uFEFF/, '');
    const start = /(?:^|\s)\^XA(?=[\s^]|$)/i.test(normalizedText);
    const end = /\^XZ(?=[\s^~]|$)/i.test(normalizedText);
    let hasLabelCommand = false;
    for (const match of normalizedText.matchAll(/[\^~]([A-Z][A-Z0-9]{1,2})(?=[^A-Z]|$)/gi)) {
      const command = match[1].toUpperCase();
      if (RECOGNIZED_ZPL_COMMANDS.has(command) && command !== 'XA' && command !== 'XZ') {
        hasLabelCommand = true;
        break;
      }
    }

    if (start && end && hasLabelCommand) {
      return {
        status: 'detected',
        format: 'zpl',
        displayName: 'ZPL Label',
        zplSource: normalizedText,
        zplEncoding: textResult.encoding
      };
    }

    if (start || end || hasLabelCommand) {
      return {
        status: 'ambiguous',
        candidates: ['zpl'],
        message: 'The content contains some ZPL commands, but it does not look like a complete label. Choose a format override to continue.',
        zplSource: normalizedText,
        zplEncoding: textResult.encoding
      };
    }

    return {
      status: 'unsupported',
      message: 'The decoded content is readable text, but it does not match a supported label format.',
      zplSource: normalizedText,
      zplEncoding: textResult.encoding
    };
  }

  private hasPngSignature(bytes: Uint8Array): boolean {
    return bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  }

  private hasPdfSignature(bytes: Uint8Array): boolean {
    const headerWindow = bytes.subarray(0, Math.min(bytes.length, 1024));
    const header = String.fromCharCode(...headerWindow);
    return header.includes('%PDF-');
  }

  private decodeText(bytes: Uint8Array): { text: string; encoding: 'utf-8' | 'windows-1252' } | null {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
    } catch {
      try {
        return { text: new TextDecoder('windows-1252', { fatal: true }).decode(bytes), encoding: 'windows-1252' };
      } catch {
        return null;
      }
    }
  }

  private looksLikeText(text: string): boolean {
    if (text.length === 0) {
      return false;
    }

    let printableCount = 0;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      if (code === 9 || code === 10 || code === 13 || (code >= 32 && (code < 127 || code > 159))) {
        printableCount += 1;
      }
    }

    return printableCount / text.length >= 0.9;
  }
}
