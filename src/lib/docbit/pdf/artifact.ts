/** Structural checks for a generated PDF before it is exposed to the caller. */
export type PdfArtifactCheck = { valid: boolean; pageCount: number; errors: string[] };

const encoder = new TextEncoder();
const asciiDecoder = new TextDecoder("ascii");
const XREF_TOKEN = encoder.encode("xref");
const STARTXREF_TOKEN = encoder.encode("startxref");
const STREAM_TOKEN = encoder.encode("stream");
const ENDSTREAM_TOKEN = encoder.encode("endstream");

function matchesAt(bytes: Uint8Array, token: Uint8Array, offset: number): boolean {
  if (offset < 0 || offset + token.length > bytes.length) return false;
  for (let index = 0; index < token.length; index += 1) {
    if (bytes[offset + index] !== token[index]) return false;
  }
  return true;
}

function findLast(bytes: Uint8Array, token: Uint8Array, from = bytes.length - token.length): number {
  for (let offset = Math.min(from, bytes.length - token.length); offset >= 0; offset -= 1) {
    if (matchesAt(bytes, token, offset)) return offset;
  }
  return -1;
}

function findNext(bytes: Uint8Array, token: Uint8Array, from: number): number {
  for (let offset = Math.max(0, from); offset <= bytes.length - token.length; offset += 1) {
    if (matchesAt(bytes, token, offset)) return offset;
  }
  return -1;
}

function isWhitespace(value: number | undefined): boolean {
  return value === 0 || value === 9 || value === 10 || value === 12 || value === 13 || value === 32;
}

function isDelimiter(value: number | undefined): boolean {
  return value === undefined || isWhitespace(value) || value === 40 || value === 41 || value === 60 || value === 62 ||
    value === 91 || value === 93 || value === 123 || value === 125 || value === 47 || value === 37;
}

function skipWhitespaceAndComments(bytes: Uint8Array, initial: number): number {
  let offset = initial;
  while (offset < bytes.length) {
    if (isWhitespace(bytes[offset])) { offset += 1; continue; }
    if (bytes[offset] === 37) {
      while (offset < bytes.length && bytes[offset] !== 10 && bytes[offset] !== 13) offset += 1;
      continue;
    }
    break;
  }
  return offset;
}

function skipLiteralString(bytes: Uint8Array, initial: number): number {
  let offset = initial + 1;
  let depth = 1;
  while (offset < bytes.length && depth > 0) {
    const value = bytes[offset];
    if (value === 92) { offset += 2; continue; }
    if (value === 40) depth += 1;
    else if (value === 41) depth -= 1;
    offset += 1;
  }
  return offset;
}

function readName(bytes: Uint8Array, initial: number): { name: string; end: number } {
  let offset = initial + 1;
  const start = offset;
  while (offset < bytes.length && !isDelimiter(bytes[offset])) offset += 1;
  return { name: asciiDecoder.decode(bytes.subarray(start, offset)), end: offset };
}

/** Count /Type /Page dictionary entries while ignoring comments, strings, and stream payloads. */
function countPageObjects(bytes: Uint8Array): number {
  let count = 0;
  let offset = 0;
  while (offset < bytes.length) {
    const value = bytes[offset];
    if (value === 37) {
      while (offset < bytes.length && bytes[offset] !== 10 && bytes[offset] !== 13) offset += 1;
      continue;
    }
    if (value === 40) { offset = skipLiteralString(bytes, offset); continue; }
    if (value === 60 && bytes[offset + 1] === 60) { offset += 2; continue; }
    if (value === 62 && bytes[offset + 1] === 62) { offset += 2; continue; }
    if (value === 60 && bytes[offset + 1] !== 60) {
      offset += 1;
      while (offset < bytes.length && bytes[offset] !== 62) offset += 1;
      offset += 1;
      continue;
    }
    if (value === 115 && matchesAt(bytes, STREAM_TOKEN, offset) && isDelimiter(bytes[offset - 1]) && isDelimiter(bytes[offset + 6])) {
      // Prefer the declared direct /Length when available. Searching for the first
      // `endstream` byte sequence is unsafe because compressed/binary payloads may
      // contain that sequence before the real end of the stream.
      const dictionaryStart = Math.max(0, offset - 2048);
      const dictionaryPrefix = asciiDecoder.decode(bytes.subarray(dictionaryStart, offset));
      const lengthMatch = dictionaryPrefix.match(/\/Length\s+(\d+)\b(?!\s+\d+\s+R)/);
      let streamDataStart = offset + 6;
      if (bytes[streamDataStart] === 13 && bytes[streamDataStart + 1] === 10) streamDataStart += 2;
      else if (bytes[streamDataStart] === 10 || bytes[streamDataStart] === 13) streamDataStart += 1;

      if (lengthMatch) {
        const declaredLength = Number(lengthMatch[1]);
        const declaredEnd = streamDataStart + declaredLength;
        if (Number.isSafeInteger(declaredLength) && declaredLength >= 0 && declaredEnd <= bytes.length) {
          let markerOffset = declaredEnd;
          if (bytes[markerOffset] === 13 && bytes[markerOffset + 1] === 10) markerOffset += 2;
          else if (bytes[markerOffset] === 10 || bytes[markerOffset] === 13) markerOffset += 1;
          if (matchesAt(bytes, ENDSTREAM_TOKEN, markerOffset)) {
            offset = markerOffset + 9;
            continue;
          }
        }
      }

      // Indirect /Length values cannot be resolved by this lightweight scanner.
      // Fall back to the first endstream marker, while keeping this limitation explicit.
      const streamEnd = findNext(bytes, ENDSTREAM_TOKEN, streamDataStart);
      if (streamEnd < 0) break;
      offset = streamEnd + 9;
      continue;
    }
    if (value !== 47) { offset += 1; continue; }

    // Fast-path: check /Type (84, 121, 112, 101) without allocating a string for non-/Type names.
    if (
      bytes[offset + 1] === 84 &&
      bytes[offset + 2] === 121 &&
      bytes[offset + 3] === 112 &&
      bytes[offset + 4] === 101 &&
      isDelimiter(bytes[offset + 5])
    ) {
      offset += 5;
      const typeOffset = skipWhitespaceAndComments(bytes, offset);
      if (bytes[typeOffset] !== 47) continue;
      if (
        bytes[typeOffset + 1] === 80 &&
        bytes[typeOffset + 2] === 97 &&
        bytes[typeOffset + 3] === 103 &&
        bytes[typeOffset + 4] === 101 &&
        isDelimiter(bytes[typeOffset + 5])
      ) {
        count += 1;
        offset = typeOffset + 5;
      } else {
        let nameEnd = typeOffset + 1;
        while (nameEnd < bytes.length && !isDelimiter(bytes[nameEnd])) nameEnd += 1;
        offset = nameEnd;
      }
      continue;
    }

    offset += 1;
    while (offset < bytes.length && !isDelimiter(bytes[offset])) offset += 1;
  }
  return count;
}

function validateCrossReference(bytes: Uint8Array): string | null {
  const startXrefOffset = findLast(bytes, STARTXREF_TOKEN);
  if (startXrefOffset < 0) return 'PDF cross-reference start marker is missing.';

  const trailer = new TextDecoder('ascii').decode(bytes.subarray(startXrefOffset, Math.min(bytes.length, startXrefOffset + 96)));
  const match = trailer.match(/^startxref\s+(\d+)/);
  if (!match) return 'PDF cross-reference offset is missing or malformed.';

  const xrefOffset = Number(match[1]);
  if (!Number.isSafeInteger(xrefOffset) || xrefOffset < 0 || xrefOffset >= bytes.length) {
    return 'PDF cross-reference offset points outside the file.';
  }

  // A classic cross-reference table must be the exact target, not a substring in another token.
  // Validate its subsection headers and fixed-width entries instead of accepting `xref` alone.
  if (matchesAt(bytes, XREF_TOKEN, xrefOffset) && isDelimiter(bytes[xrefOffset - 1]) && isDelimiter(bytes[xrefOffset + 4])) {
    let cursor = skipWhitespaceAndComments(bytes, xrefOffset + XREF_TOKEN.length);
    let subsectionCount = 0;
    while (cursor < bytes.length) {
      cursor = skipWhitespaceAndComments(bytes, cursor);
      if (matchesAt(bytes, encoder.encode('trailer'), cursor) && isDelimiter(bytes[cursor + 7])) {
        const trailerStart = skipWhitespaceAndComments(bytes, cursor + 7);
        if (bytes[trailerStart] === 60 && bytes[trailerStart + 1] === 60) return null;
        break;
      }
      const subsection = new TextDecoder('ascii').decode(bytes.subarray(cursor, Math.min(bytes.length, cursor + 48)))
        .match(/^(\d+)\s+(\d+)(?:\s|$)/);
      if (!subsection) break;
      const firstObject = Number(subsection[1]);
      const entryCount = Number(subsection[2]);
      if (!Number.isSafeInteger(firstObject) || !Number.isSafeInteger(entryCount) || firstObject < 0 || entryCount < 1 || entryCount > 1000000) break;
      cursor += subsection[0].length;
      let validEntries = true;
      for (let index = 0; index < entryCount; index += 1) {
        cursor = skipWhitespaceAndComments(bytes, cursor);
        const entry = new TextDecoder('ascii').decode(bytes.subarray(cursor, Math.min(bytes.length, cursor + 32)))
          .match(/^(\d{10})\s+(\d{5})\s+([nf])(?:\s|$)/);
        if (!entry) { validEntries = false; break; }
        if (entry[3] === 'n') {
          const objectOffset = Number(entry[1]);
          const generation = Number(entry[2]);
          if (!Number.isSafeInteger(objectOffset) || objectOffset < 0 || objectOffset >= xrefOffset) {
            validEntries = false;
            break;
          }
          const objectHeader = new TextDecoder('ascii').decode(bytes.subarray(objectOffset, Math.min(xrefOffset, objectOffset + 64)))
            .match(/^(\d+)\s+(\d+)\s+obj(?:\s|$)/);
          if (!objectHeader || Number(objectHeader[1]) !== firstObject + index || Number(objectHeader[2]) !== generation) {
            validEntries = false;
            break;
          }
        }
        cursor += entry[0].length;
      }
      if (!validEntries) break;
      subsectionCount += 1;
    }
    if (subsectionCount > 0) return 'PDF cross-reference table is malformed or its trailer dictionary is missing.';
    return 'PDF cross-reference table is malformed or its trailer dictionary is missing.';
  }

  // For an xref stream, require an indirect-object header and /Type /XRef in its dictionary
  // before the stream payload begins. Do not accept a coincidental token in binary data.
  const dictionaryEnd = Math.min(bytes.length, xrefOffset + 2048);
  const prefixBytes = bytes.subarray(xrefOffset, dictionaryEnd);
  const prefix = new TextDecoder('ascii').decode(prefixBytes);
  const header = prefix.match(/^\d+\s+\d+\s+obj\b/);
  if (header) {
    // Inspect dictionary tokens lexically. A comment or string containing
    // `/Type /XRef` must not make an unrelated object look like an xref stream.
    let offset = skipWhitespaceAndComments(prefixBytes, header[0].length);
    let hasXrefType = false;
    let hasStream = false;
    let dictionaryDepth = 0;
    let arrayDepth = 0;
    if (prefixBytes[offset] === 60 && prefixBytes[offset + 1] === 60) {
      dictionaryDepth = 1;
      offset += 2;
    }
    while (offset < prefixBytes.length) {
      offset = skipWhitespaceAndComments(prefixBytes, offset);
      if (offset >= prefixBytes.length) break;
      // The stream keyword belongs after the complete outer dictionary.
      // A nested value named /stream (or malformed content before `>>`) is
      // not sufficient evidence that this indirect object is an xref stream.
      if (dictionaryDepth === 0 && matchesAt(prefixBytes, encoder.encode('stream'), offset) &&
          isDelimiter(prefixBytes[offset - 1]) && isDelimiter(prefixBytes[offset + 6])) {
        hasStream = true;
        break;
      }
      if (dictionaryDepth === 0) break;
      if (prefixBytes[offset] === 40) { offset = skipLiteralString(prefixBytes, offset); continue; }
      if (prefixBytes[offset] === 60 && prefixBytes[offset + 1] === 60) {
        dictionaryDepth += 1;
        offset += 2;
        continue;
      }
      if (prefixBytes[offset] === 62 && prefixBytes[offset + 1] === 62) {
        dictionaryDepth -= 1;
        offset += 2;
        continue;
      }
      if (prefixBytes[offset] === 60) {
        offset += 1;
        while (offset < prefixBytes.length && prefixBytes[offset] !== 62) offset += 1;
        offset += 1;
        continue;
      }
      if (prefixBytes[offset] === 91) { arrayDepth += 1; offset += 1; continue; }
      if (prefixBytes[offset] === 93) { arrayDepth = Math.max(0, arrayDepth - 1); offset += 1; continue; }
      if (prefixBytes[offset] === 47) {
        const name = readName(prefixBytes, offset);
        offset = name.end;
        if (dictionaryDepth === 1 && arrayDepth === 0 && name.name === 'Type') {
          const valueOffset = skipWhitespaceAndComments(prefixBytes, offset);
          if (prefixBytes[valueOffset] === 47 && readName(prefixBytes, valueOffset).name === 'XRef') {
            hasXrefType = true;
          }
        }
        continue;
      }
      offset += 1;
    }
    if (hasXrefType && hasStream) return null;
  }

  return 'PDF cross-reference target is not a table or cross-reference stream.';
}

export function inspectPdfArtifact(bytes: Uint8Array, expectedPages?: number): PdfArtifactCheck {
  const errors: string[] = [];
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    return { valid: false, pageCount: 0, errors: ["PDF output is empty."] };
  }

  if (!matchesAt(bytes, encoder.encode("%PDF-"), 0)) errors.push("PDF header signature is missing.");

  const eofToken = encoder.encode("%%EOF");
  const eofOffset = findLast(bytes, eofToken);
  if (eofOffset < 0 || bytes.subarray(eofOffset + eofToken.length).some((value) => !isWhitespace(value))) {
    errors.push("PDF end-of-file marker is missing or is not the final non-whitespace content.");
  }

  const pageCount = countPageObjects(bytes);
  if (pageCount < 1) errors.push("PDF contains no page objects.");
  if (expectedPages !== undefined && pageCount !== expectedPages) {
    errors.push(`PDF page count mismatch: expected ${expectedPages}, found ${pageCount}.`);
  }

  const xrefError = validateCrossReference(bytes);
  if (xrefError) errors.push(xrefError);

  return { valid: errors.length === 0, pageCount, errors };
}

export function assertValidPdfArtifact(bytes: Uint8Array, expectedPages?: number): void {
  const result = inspectPdfArtifact(bytes, expectedPages);
  if (!result.valid) throw new Error(`PDF generation produced an invalid artifact: ${result.errors.join(" ")}`);
}
