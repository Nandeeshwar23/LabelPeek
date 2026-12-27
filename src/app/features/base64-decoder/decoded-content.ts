export type DecodedContent =
  | { readonly kind: 'text'; readonly text: string; readonly encoding: 'UTF-8' | 'Windows-1252' }
  | { readonly kind: 'binary'; readonly typeName: string; readonly mimeType: string; readonly extension: string; readonly hexPreview: string };

const HEX_PREVIEW_BYTES = 512;
const SIGNATURES: ReadonlyArray<{ bytes: readonly number[]; typeName: string; mimeType: string; extension: string }> = [
  { bytes: [0x25, 0x50, 0x44, 0x46, 0x2d], typeName: 'PDF document', mimeType: 'application/pdf', extension: 'pdf' },
  { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], typeName: 'PNG image', mimeType: 'image/png', extension: 'png' },
  { bytes: [0xff, 0xd8, 0xff], typeName: 'JPEG image', mimeType: 'image/jpeg', extension: 'jpg' },
  { bytes: [0x47, 0x49, 0x46, 0x38], typeName: 'GIF image', mimeType: 'image/gif', extension: 'gif' },
  { bytes: [0x50, 0x4b, 0x03, 0x04], typeName: 'ZIP archive', mimeType: 'application/zip', extension: 'zip' },
  { bytes: [0x1f, 0x8b], typeName: 'GZIP archive', mimeType: 'application/gzip', extension: 'gz' }
];

/** Works out how decoded bytes should be shown: known file types and control bytes are binary, the rest is text. */
export function describeContent(bytes: Uint8Array): DecodedContent {
  const signature = SIGNATURES.find((entry) => entry.bytes.every((byte, index) => bytes[index] === byte));
  if (!signature) {
    for (const [label, encoding] of [['utf-8', 'UTF-8'], ['windows-1252', 'Windows-1252']] as const) {
      const text = decodeText(bytes, label);
      if (text !== null) {
        return { kind: 'text', text, encoding };
      }
    }
  }
  return {
    kind: 'binary',
    typeName: signature?.typeName ?? 'Binary data',
    mimeType: signature?.mimeType ?? 'application/octet-stream',
    extension: signature?.extension ?? 'bin',
    hexPreview: toHex(bytes.subarray(0, HEX_PREVIEW_BYTES))
  };
}

function decodeText(bytes: Uint8Array, label: string): string | null {
  try {
    const text = new TextDecoder(label, { fatal: true }).decode(bytes);
    // Tabs, line breaks, form feeds and escape sequences are normal in text; other control characters are not.
    return /[\u0000-\u0008\u000b\u000e-\u001a\u001c-\u001f\u007f-\u009f]/.test(text) ? null : text;
  } catch {
    return null;
  }
}

function toHex(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    const row = Array.from(bytes.subarray(offset, offset + 16));
    const hex = row.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
    const ascii = row.map((byte) => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '.')).join('');
    lines.push(`${offset.toString(16).padStart(4, '0')}  ${hex.padEnd(47)}  ${ascii}`);
  }
  return lines.join('\n');
}
