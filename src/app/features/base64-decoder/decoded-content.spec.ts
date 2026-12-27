import assert from 'node:assert/strict';
import test from 'node:test';
import { describeContent } from './decoded-content.ts';

test('reads UTF-8 text, including JSON and line breaks', () => {
  const text = '{"city": "Zürich"}\r\n\tok';
  assert.deepEqual(describeContent(new TextEncoder().encode(text)), { kind: 'text', text, encoding: 'UTF-8' });
});

test('falls back to Windows-1252 text', () => {
  assert.deepEqual(describeContent(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), { kind: 'text', text: 'café', encoding: 'Windows-1252' });
});

test('recognises known file types by signature', () => {
  const pdf = describeContent(new TextEncoder().encode('%PDF-1.7 sample'));
  assert.equal(pdf.kind === 'binary' && pdf.extension, 'pdf');
  const zip = describeContent(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]));
  assert.equal(zip.kind === 'binary' && zip.extension, 'zip');
});

test('shows other control bytes as binary with a hex preview', () => {
  const result = describeContent(new Uint8Array([0, 1, 0x41]));
  assert.ok(result.kind === 'binary');
  assert.equal(result.extension, 'bin');
  assert.match(result.hexPreview, /^0000 {2}00 01 41 +\.\.A$/);
});
