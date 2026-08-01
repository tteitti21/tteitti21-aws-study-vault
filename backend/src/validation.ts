import { HttpError } from "./http.js";
import type { UploadRequest } from "./types.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function sanitizeFilename(filename: string): string {
  const baseName = filename.replaceAll("\\", "/").split("/").at(-1) ?? "file";
  const safe = baseName
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 120);

  return safe || "file";
}

export function parseUploadRequest(body: string | undefined): UploadRequest {
  if (!body) {
    throw new HttpError(400, "A JSON request body is required.");
  }

  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    throw new HttpError(400, "The request body must be valid JSON.");
  }

  if (!value || typeof value !== "object") {
    throw new HttpError(400, "The request body must be a JSON object.");
  }

  const candidate = value as Record<string, unknown>;
  const filename = typeof candidate.filename === "string" ? candidate.filename.trim() : "";
  const contentType =
    typeof candidate.contentType === "string" ? candidate.contentType.toLowerCase() : "";
  const sizeBytes = candidate.sizeBytes;

  if (!filename || filename.length > 255) {
    throw new HttpError(400, "filename must contain 1–255 characters.");
  }
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    throw new HttpError(400, `Unsupported content type: ${contentType || "missing"}.`);
  }
  if (!Number.isInteger(sizeBytes) || (sizeBytes as number) < 1 || (sizeBytes as number) > MAX_FILE_BYTES) {
    throw new HttpError(400, `sizeBytes must be between 1 and ${MAX_FILE_BYTES}.`);
  }

  return { filename, contentType, sizeBytes: sizeBytes as number };
}

export function parseDocumentId(value: string | undefined): string {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, "The document id is not a valid UUID.");
  }
  return value;
}

export function parseS3ObjectKey(key: string): {
  ownerSub: string;
  documentId: string;
  filename: string;
} {
  const decoded = decodeURIComponent(key.replace(/\+/g, " "));
  const match = /^incoming\/([^/]+)\/([0-9a-f-]{36})\/([^/]+)$/i.exec(decoded);
  if (!match?.[1] || !match[2] || !match[3]) {
    throw new Error(`Unexpected Study Vault object key: ${decoded}`);
  }
  return { ownerSub: match[1], documentId: match[2], filename: match[3] };
}

