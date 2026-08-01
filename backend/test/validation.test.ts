import { describe, expect, it } from "vitest";
import { HttpError } from "../src/http.js";
import {
  MAX_FILE_BYTES,
  parseDocumentId,
  parseS3ObjectKey,
  parseUploadRequest,
  sanitizeFilename,
} from "../src/validation.js";

describe("sanitizeFilename", () => {
  it("removes path traversal and unsafe characters", () => {
    expect(sanitizeFilename("../../My lesson (final).pdf")).toBe("My-lesson-final-.pdf");
  });

  it("always returns a filename", () => {
    expect(sanitizeFilename("...")) .toBe("file");
  });
});

describe("parseUploadRequest", () => {
  it("accepts a supported file", () => {
    expect(
      parseUploadRequest(
        JSON.stringify({ filename: "notes.md", contentType: "text/markdown", sizeBytes: 42 }),
      ),
    ).toEqual({ filename: "notes.md", contentType: "text/markdown", sizeBytes: 42 });
  });

  it.each([
    undefined,
    "not-json",
    JSON.stringify({ filename: "x.exe", contentType: "application/octet-stream", sizeBytes: 1 }),
    JSON.stringify({ filename: "large.pdf", contentType: "application/pdf", sizeBytes: MAX_FILE_BYTES + 1 }),
  ])("rejects invalid input", (body) => {
    expect(() => parseUploadRequest(body)).toThrow(HttpError);
  });
});

describe("identifiers", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";

  it("parses a scoped S3 key", () => {
    expect(parseS3ObjectKey(`incoming/user-123/${id}/lesson.pdf`)).toEqual({
      ownerSub: "user-123",
      documentId: id,
      filename: "lesson.pdf",
    });
  });

  it("rejects keys outside the incoming prefix", () => {
    expect(() => parseS3ObjectKey(`processed/user-123/${id}/lesson.pdf`)).toThrow();
  });

  it("accepts only UUID v4 document ids", () => {
    expect(parseDocumentId(id)).toBe(id);
    expect(() => parseDocumentId("not-an-id")).toThrow(HttpError);
  });
});
