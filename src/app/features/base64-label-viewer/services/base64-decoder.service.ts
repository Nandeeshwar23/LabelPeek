import type { DecodedBase64Payload } from '../models/label-viewer.models.ts';

const MAX_INPUT_LENGTH = 32 * 1024 * 1024;
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

export class Base64DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Base64DecodeError';
  }
}

export class Base64DecoderService {
  decode(input: string): DecodedBase64Payload {
    if (input.length > MAX_INPUT_LENGTH) {
      throw new Base64DecodeError('This input is too large to preview safely (maximum 32 MB of Base64 text).');
    }

    const { payload, declaredMimeType } = this.extractPayload(input);
    const compact = payload.replace(/[\t\n\f\r ]/g, '');
    if (compact.length === 0) {
      return { bytes: new Uint8Array(), declaredMimeType };
    }

    const usesStandardAlphabet = /[+/]/.test(compact);
    const usesUrlAlphabet = /[-_]/.test(compact);
    if (usesStandardAlphabet && usesUrlAlphabet) {
      throw new Base64DecodeError('The Base64 input mixes standard and URL-safe characters.');
    }

    const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
    if (!BASE64_PATTERN.test(normalized) || normalized.length % 4 === 1) {
      throw new Base64DecodeError('Invalid Base64 input. Check the characters and padding.');
    }

    const paddingIndex = normalized.indexOf('=');
    const dataLength = paddingIndex === -1 ? normalized.length : paddingIndex;
    const paddingLength = normalized.length - dataLength;
    if (
      (paddingLength > 0 && normalized.length % 4 !== 0) ||
      (paddingLength === 1 && dataLength % 4 !== 3) ||
      (paddingLength === 2 && dataLength % 4 !== 2)
    ) {
      throw new Base64DecodeError('Invalid Base64 padding.');
    }

    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    try {
      const binary = atob(padded);
      if (btoa(binary) !== padded) {
        throw new Base64DecodeError('Invalid Base64 padding or trailing bits.');
      }

      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return { bytes, declaredMimeType };
    } catch (error: unknown) {
      if (error instanceof Base64DecodeError) {
        throw error;
      }
      throw new Base64DecodeError('Invalid Base64 input. Check the characters and padding.');
    }
  }

  private extractPayload(input: string): { payload: string; declaredMimeType: string | null } {
    const trimmed = input.trim();
    if (!/^data:/i.test(trimmed)) {
      return { payload: trimmed, declaredMimeType: null };
    }

    const comma = trimmed.indexOf(',');
    if (comma === -1) {
      throw new Base64DecodeError('The data URI is missing its payload separator.');
    }

    const header = trimmed.slice(5, comma);
    const parameters = header.split(';');
    if (!parameters.slice(1).some((parameter) => parameter.toLowerCase() === 'base64')) {
      throw new Base64DecodeError('The data URI must include the ;base64 marker.');
    }

    return {
      payload: trimmed.slice(comma + 1),
      declaredMimeType: parameters[0] || null
    };
  }
}
