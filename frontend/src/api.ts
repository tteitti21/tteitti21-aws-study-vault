import { fetchAuthSession } from "aws-amplify/auth";
import { cloudConfig } from "./config";

export interface StudyDocument {
  id: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  status: "pending" | "ready";
  createdAt: string;
}

interface UploadResponse {
  document: StudyDocument;
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string>;
    expiresInSeconds: number;
  };
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) throw new Error("Your session expired. Sign in again.");

  const response = await fetch(`${cloudConfig.apiUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const details = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
    throw new Error(details?.message ?? `Request failed with status ${response.status}.`);
  }
  return response;
}

export async function listDocuments(): Promise<StudyDocument[]> {
  const response = await apiFetch("/documents");
  const body = (await response.json()) as { documents: StudyDocument[] };
  return body.documents;
}

export async function uploadDocument(file: File): Promise<void> {
  const response = await apiFetch("/uploads", {
    method: "POST",
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      sizeBytes: file.size,
    }),
  });
  const instructions = (await response.json()) as UploadResponse;
  const uploadResponse = await fetch(instructions.upload.url, {
    method: instructions.upload.method,
    headers: instructions.upload.headers,
    body: file,
  });
  if (!uploadResponse.ok) {
    throw new Error(`S3 upload failed with status ${uploadResponse.status}.`);
  }
}

export async function deleteDocument(id: string): Promise<void> {
  await apiFetch(`/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
}

