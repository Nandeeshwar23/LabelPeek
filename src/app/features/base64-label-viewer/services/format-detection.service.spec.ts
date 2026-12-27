import assert from 'node:assert/strict';
import test from 'node:test';
import { Base64DecoderService } from './base64-decoder.service.ts';
import { FormatDetectionService } from './format-detection.service.ts';

const decoder = new Base64DecoderService();
const detector = new FormatDetectionService();
const encodeBytes = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));

test('detects ZPL only when a complete label contains a recognized command', () => {
  const bytes = decoder.decode(encodeBytes(new TextEncoder().encode('^XA^FO20,20^FDHello^FS^XZ'))).bytes;
  const result = detector.detect(bytes);
  assert.equal(result.status, 'detected');
  if (result.status === 'detected') {
    assert.equal(result.format, 'zpl');
    assert.equal(result.zplSource, '^XA^FO20,20^FDHello^FS^XZ');
  }
});

test('detects PNG from its byte signature', () => {
  const result = detector.detect(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.deepEqual(result, { status: 'detected', format: 'png', displayName: 'PNG Image' });
});

test('detects JPEG from its byte signature', () => {
  const result = detector.detect(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]));
  assert.deepEqual(result, { status: 'detected', format: 'jpeg', displayName: 'JPEG Image' });
});

test('detects PDF from its document header', () => {
  const result = detector.detect(new TextEncoder().encode('%PDF-1.7\n'));
  assert.deepEqual(result, { status: 'detected', format: 'pdf', displayName: 'PDF Document' });
});

test('recognizes ZPL with Windows-1252 text encoding', () => {
  const bytes = Uint8Array.from([...new TextEncoder().encode('^XA^FO10,10^FD'), 0xe9, ...new TextEncoder().encode('tiquette^FS^XZ')]);
  const result = detector.detect(bytes);
  assert.equal(result.status, 'detected');
  if (result.status === 'detected') {
    assert.equal(result.zplEncoding, 'windows-1252');
    assert.equal(result.zplSource, '^XA^FO10,10^FDétiquette^FS^XZ');
  }
});

test('returns an ambiguous result for partial ZPL-like content', () => {
  const result = detector.detect(new TextEncoder().encode('^FO10,10^FDLabel^FS'));
  assert.equal(result.status, 'ambiguous');
  if (result.status === 'ambiguous') {
    assert.deepEqual(result.candidates, ['zpl']);
  }
});

test('does not classify arbitrary text or empty content as a supported label', () => {
  assert.equal(detector.detect(new TextEncoder().encode('ordinary shipping note')).status, 'unsupported');
  assert.equal(detector.detect(new Uint8Array()).status, 'unsupported');
});

test('keeps data URI MIME separate from signature-based format detection', () => {
  const { bytes } = decoder.decode(`data:image/jpeg;base64,${encodeBytes(new TextEncoder().encode('%PDF-1.4'))}`);
  assert.equal(detector.detect(bytes).status, 'detected');
  assert.equal(detector.detect(bytes).status === 'detected' ? detector.detect(bytes).format : '', 'pdf');
});
