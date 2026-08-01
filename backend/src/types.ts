export type DocumentStatus = "pending" | "ready";

export interface StudyDocument {
  id: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  status: DocumentStatus;
  createdAt: string;
}

export interface UploadRequest {
  filename: string;
  contentType: string;
  sizeBytes: number;
}

