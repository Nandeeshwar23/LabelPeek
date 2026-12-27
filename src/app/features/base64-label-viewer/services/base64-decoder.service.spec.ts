import assert from 'node:assert/strict';
import test from 'node:test';
import { Base64DecodeError, Base64DecoderService } from './base64-decoder.service.ts';

const decoder = new Base64DecoderService();
const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

test('decodes Base64 label bytes without changing binary values', () => {
  const source = Uint8Array.from([0x00, 0xff, 0xd8, 0x00, 0x89, 0x50]);
  const encoded = btoa(String.fromCharCode(...source));
  assert.deepEqual(decoder.decode(encoded).bytes, source);
});

test('removes whitespace and line breaks', () => {
  const encoded = btoa('^XA^FO20,20^FDLabel^FS^XZ');
  const wrapped = `${encoded.slice(0, 8)}\r\n ${encoded.slice(8)}`;
  assert.equal(text(decoder.decode(wrapped).bytes), '^XA^FO20,20^FDLabel^FS^XZ');
});

test('accepts a Base64 data URI but keeps its MIME type informational', () => {
  const pngHeader = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
  const encoded = btoa(String.fromCharCode(...pngHeader));
  const result = decoder.decode(`data:image/png;base64,${encoded}`);
  assert.equal(result.declaredMimeType, 'image/png');
  assert.deepEqual(result.bytes, pngHeader);
});

test('accepts missing padding and the URL-safe Base64 alphabet', () => {
  const result = decoder.decode('-_8');
  assert.deepEqual(result.bytes, Uint8Array.from([0xfb, 0xff]));
});

test('returns empty bytes for empty input and rejects malformed Base64', () => {
  assert.equal(decoder.decode('').bytes.length, 0);
  assert.equal(decoder.decode(' \n\t ').bytes.length, 0);
  assert.throws(() => decoder.decode('SGVsbG8?'), Base64DecodeError);
  assert.throws(() => decoder.decode('YQ='), Base64DecodeError);
  assert.throws(() => decoder.decode('Y==='), Base64DecodeError);
  assert.throws(() => decoder.decode('data:image/png,AAAA'), Base64DecodeError);
});

test('enforces a bounded input size before allocating decoded bytes', () => {
  assert.throws(() => decoder.decode('A'.repeat(32 * 1024 * 1024 + 1)), /too large/i);
});
