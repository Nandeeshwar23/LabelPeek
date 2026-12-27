export type LabelFormat = 'zpl' | 'png' | 'jpeg' | 'pdf';

export interface DecodedBase64Payload {
  readonly bytes: Uint8Array;
  readonly declaredMimeType: string | null;
}

export type FormatDetectionResult =
  | {
      readonly status: 'detected';
      readonly format: LabelFormat;
      readonly displayName: string;
      readonly zplSource?: string;
      readonly zplEncoding?: 'utf-8' | 'windows-1252';
    }
  | {
      readonly status: 'ambiguous';
      readonly candidates: readonly LabelFormat[];
      readonly message: string;
      readonly zplSource?: string;
      readonly zplEncoding?: 'utf-8' | 'windows-1252';
    }
  | {
      readonly status: 'unsupported';
      readonly message: string;
      readonly zplSource?: string;
      readonly zplEncoding?: 'utf-8' | 'windows-1252';
    };

export interface LabelMetadata {
  readonly format: LabelFormat;
  readonly displayName: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly width?: number;
  readonly height?: number;
  readonly diagnostics?: readonly string[];
}

/** Print-head density in dots per millimetre: 203, 300 and 600 dpi. */
export type PrintDensity = 8 | 12 | 24;

export type ManualFormat = LabelFormat | '';
