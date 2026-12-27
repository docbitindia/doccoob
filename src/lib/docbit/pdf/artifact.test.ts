import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertValidPdfArtifact, inspectPdfArtifact } from "./artifact.ts";

function fixture(pages = 2): Uint8Array {
  const pageObjects = Array.from({ length: pages }, (_, index) => `${index + 1} 0 obj << /Type /Page /Parent 9 0 R >> endobj`).join("\n");
  const prefix = `%PDF-1.7\n${pageObjects}\n`;
  const xrefOffset = new TextEncoder().encode(prefix).length;
  return new TextEncoder().encode(`${prefix}xref\n0 1\n0000000000 65535 f \ntrailer << /Size ${pages + 1} >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
}

function standardsShapedPdfFixture(): Uint8Array {
  const encoder = new TextEncoder();
  const chunks = ["%PDF-1.7\n"];
  const offsets = [0];
  let length = encoder.encode(chunks[0]).length;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj\n",
    "4 0 obj << /Length 0 >> stream\n\nendstream endobj\n",
  ];
  for (const object of objects) {
    offsets.push(length);
    chunks.push(object);
    length += encoder.encode(object).length;
  }
  const xrefOffset = length;
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  xref += `trailer << /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xref);
  return encoder.encode(chunks.join(""));
}

describe("generated PDF artifact validation", () => {
  it("accepts a complete PDF with the expected page count and xref table", () => {
    const result = inspectPdfArtifact(fixture(3), 3);
    assert.equal(result.valid, true);
    assert.equal(result.pageCount, 3);
    assert.deepEqual(result.errors, []);
  });

  it("rejects missing PDF headers and EOF markers", () => {
    const result = inspectPdfArtifact(new TextEncoder().encode("not a pdf document"));
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("header")));
    assert.ok(result.errors.some((error) => error.includes("end-of-file")));
  });

  it("rejects page-count mismatches", () => {
    const result = inspectPdfArtifact(fixture(2), 3);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("page count mismatch")));
  });

  it("rejects a PDF without a cross-reference marker", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n%%EOF\n");
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference")));
  });

  it("rejects a cross-reference offset outside the file", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Page >> endobj\nstartxref\n999999\n%%EOF\n");
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("outside the file")));
  });

  it("does not mistake the /Pages tree for a page object", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Pages /Count 0 >> endobj\n%%EOF\n");
    assert.equal(inspectPdfArtifact(bytes).pageCount, 0);
  });

  it("throws a descriptive error rather than returning a corrupt artifact", () => {
    assert.throws(() => assertValidPdfArtifact(fixture(1), 2), /page count mismatch/);
  });
});

describe("PDF artifact lexical scanning", () => {
  it("ignores page-like tokens in comments and literal strings", () => {
    const prefix = "%PDF-1.7\n% /Type /Page\n1 0 obj << /Type /Page /Note (/Type /Page) >> endobj\n";
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xref\n0 1\n0000000000 65535 f \ntrailer << /Size 2 >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    assert.equal(inspectPdfArtifact(bytes).pageCount, 1);
  });

  it("ignores page-like tokens inside binary stream payloads", () => {
    const prefix = "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Length 18 >> stream\n/Type /Page fake\nendstream endobj\n";
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xref\n0 1\n0000000000 65535 f \ntrailer << /Size 3 >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    assert.equal(inspectPdfArtifact(bytes).pageCount, 1);
  });

  it("rejects an xref substring that is not a complete keyword", () => {
    const prefix = "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n";
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xrefSomething\nstartxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });

  it("uses a direct stream length when the binary payload contains an endstream token", () => {
    const payload = "fake endstream /Type /Page token";
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const streamObject = `2 0 obj << /Length ${payload.length} >> stream\n${payload}\nendstream\nendobj\n`;
    const prefix = `%PDF-1.7\n${pageObject}${streamObject}`;
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xref\n0 1\n0000000000 65535 f \ntrailer << /Size 3 >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    assert.equal(inspectPdfArtifact(bytes).pageCount, 1);
  });

  it("accepts a cross-reference stream with its type in the object dictionary", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const xrefObject = "2 0 obj << /Type /XRef /Length 4 >> stream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${xrefObject}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    assert.equal(inspectPdfArtifact(bytes).valid, true);
  });

  it("does not accept an xref type token hidden in a comment", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Note (ordinary object) >> % /Type /XRef\nstream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });

  it("does not accept an xref type token hidden in a literal string", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Note (/Type /XRef) /Length 4 >> stream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });
});

describe("PDF xref-stream dictionary scope", () => {
  it("does not accept a nested dictionary's /Type /XRef as the object's type", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Metadata << /Type /XRef >> /Length 4 >> stream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });

  it("does not accept /Type /XRef tokens inside an array value", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Metadata [/Type /XRef] /Length 4 >> stream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });
});


describe("PDF xref-stream structural boundary", () => {
  it("does not treat a nested /stream name as the stream keyword", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Type /XRef /Metadata << /Kind /stream >> /Length 4 >>\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });

  it("rejects a stream keyword before the outer dictionary is closed", () => {
    const pageObject = "1 0 obj << /Type /Page >> endobj\n";
    const fakeXref = "2 0 obj << /Type /XRef /Length 4 stream\nxxxx\nendstream\nendobj\n";
    const prefix = `%PDF-1.7\n${pageObject}${fakeXref}`;
    const xrefOffset = new TextEncoder().encode(`%PDF-1.7\n${pageObject}`).length;
    const bytes = new TextEncoder().encode(`${prefix}startxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference target")));
  });
});

describe("PDF classic cross-reference table structure", () => {
  it("rejects a classic xref marker without a valid subsection and trailer", () => {
    const prefix = "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n";
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xref\nnot-a-subsection\nstartxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference table is malformed")));
  });

  it("rejects a truncated classic xref subsection", () => {
    const prefix = "%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n";
    const xrefOffset = new TextEncoder().encode(prefix).length;
    const bytes = new TextEncoder().encode(`${prefix}xref\n0 2\n0000000000 65535 f \ntrailer << /Size 2 >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    const result = inspectPdfArtifact(bytes);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference table is malformed")));
  });
});


describe("PDF cross-reference table with object offsets", () => {
  it("accepts a generated PDF fixture with accurate object offsets and trailer root", () => {
    const result = inspectPdfArtifact(standardsShapedPdfFixture(), 1);
    assert.equal(result.valid, true);
    assert.equal(result.pageCount, 1);
    assert.deepEqual(result.errors, []);
  });

  it("rejects an in-use xref entry that points to the wrong object offset", () => {
    const bytes = standardsShapedPdfFixture();
    const source = new TextDecoder().decode(bytes);
    const firstObjectOffset = source.indexOf("1 0 obj");
    const xrefOffset = source.indexOf("xref\n");
    const xrefSection = source.slice(xrefOffset);
    const entry = `${String(firstObjectOffset).padStart(10, "0")} 00000 n `;
    const corrupted = xrefSection.replace(entry, `${String(firstObjectOffset + 1).padStart(10, "0")} 00000 n `);
    const result = inspectPdfArtifact(new TextEncoder().encode(source.slice(0, xrefOffset) + corrupted), 1);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference table is malformed")));
  });

  it("rejects an in-use xref entry whose generation does not match the object header", () => {
    const source = new TextDecoder().decode(standardsShapedPdfFixture());
    const xrefOffset = source.indexOf("xref\n");
    const xrefSection = source.slice(xrefOffset);
    const corrupted = xrefSection.replace("00000 n ", "00001 n ");
    const result = inspectPdfArtifact(new TextEncoder().encode(source.slice(0, xrefOffset) + corrupted), 1);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes("cross-reference table is malformed")));
  });
});
