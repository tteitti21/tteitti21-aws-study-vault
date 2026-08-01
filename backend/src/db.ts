import { Signer } from "@aws-sdk/rds-signer";
import { Pool } from "pg";
import type { StudyDocument } from "./types.js";

const host = requiredEnvironment("DATABASE_HOST");
const port = Number(requiredEnvironment("DATABASE_PORT"));
const database = requiredEnvironment("DATABASE_NAME");
const user = requiredEnvironment("DATABASE_USER");
const region = requiredEnvironment("AWS_REGION");

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("DATABASE_PORT must be a valid TCP port.");
}

const signer = new Signer({ hostname: host, port, region, username: user });

// A small pool is intentional: a free-tier instance has limited connections,
// and each Lambda execution environment creates its own pool.
const pool = new Pool({
  host,
  port,
  database,
  user,
  password: () => signer.getAuthToken(),
  ssl: { rejectUnauthorized: true },
  max: 2,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
});

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS study_documents (
  id UUID PRIMARY KEY,
  owner_sub VARCHAR(128) NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  content_type VARCHAR(128) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  status VARCHAR(16) NOT NULL CHECK (status IN ('pending', 'ready')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)
`;

const CREATE_INDEX_SQL = `CREATE INDEX IF NOT EXISTS study_documents_owner_created_idx
  ON study_documents (owner_sub, created_at DESC)`;

let schemaReady: Promise<void> | undefined;

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function ensureSchema(): Promise<void> {
  schemaReady ??= pool
    .query(CREATE_TABLE_SQL)
    .then(() => pool.query(CREATE_INDEX_SQL))
    .then(() => undefined)
    .catch((error: unknown) => {
      schemaReady = undefined;
      throw error;
    });
  return schemaReady;
}

export async function createPendingDocument(input: {
  id: string;
  ownerSub: string;
  objectKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<void> {
  await ensureSchema();
  await pool.query(
    `INSERT INTO study_documents
      (id, owner_sub, object_key, original_name, content_type, size_bytes, status)
     VALUES ($1::UUID, $2, $3, $4, $5, $6, 'pending')`,
    [
      input.id,
      input.ownerSub,
      input.objectKey,
      input.originalName,
      input.contentType,
      input.sizeBytes,
    ],
  );
}

export async function markDocumentReady(input: {
  id: string;
  ownerSub: string;
  objectKey: string;
  contentType: string;
  sizeBytes: number;
}): Promise<void> {
  await ensureSchema();
  await pool.query(
    `UPDATE study_documents
       SET status = 'ready', content_type = $1, size_bytes = $2
     WHERE id = $3::UUID AND owner_sub = $4 AND object_key = $5`,
    [input.contentType, input.sizeBytes, input.id, input.ownerSub, input.objectKey],
  );
}

interface DocumentRow {
  id: string;
  original_name: string;
  content_type: string;
  size_bytes: string;
  status: StudyDocument["status"];
  created_at: string;
}

export async function listDocuments(ownerSub: string): Promise<StudyDocument[]> {
  await ensureSchema();
  const result = await pool.query<DocumentRow>(
    `SELECT id::text, original_name, content_type, size_bytes::text, status, created_at::text
       FROM study_documents
      WHERE owner_sub = $1
      ORDER BY created_at DESC
      LIMIT 100`,
    [ownerSub],
  );

  return result.rows.map((row) => ({
    id: row.id,
    originalName: row.original_name,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    createdAt: row.created_at,
  }));
}

export async function findObjectKey(ownerSub: string, id: string): Promise<string | undefined> {
  await ensureSchema();
  const result = await pool.query<{ object_key: string }>(
    `SELECT object_key FROM study_documents
      WHERE owner_sub = $1 AND id = $2::UUID`,
    [ownerSub, id],
  );
  return result.rows[0]?.object_key;
}

export async function deleteDocument(ownerSub: string, id: string): Promise<void> {
  await ensureSchema();
  await pool.query(
    `DELETE FROM study_documents
      WHERE owner_sub = $1 AND id = $2::UUID`,
    [ownerSub, id],
  );
}
