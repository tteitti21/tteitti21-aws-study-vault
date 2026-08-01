import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { EventBridgeHandler } from "aws-lambda";
import { markDocumentReady } from "./db.js";
import { parseS3ObjectKey } from "./validation.js";

const s3 = new S3Client({});

interface S3ObjectCreatedDetail {
  bucket: { name: string };
  object: { key: string; size: number };
}

export const handler: EventBridgeHandler<"Object Created", S3ObjectCreatedDetail, void> = async (
  event,
) => {
  const bucket = event.detail.bucket.name;
  const objectKey = decodeURIComponent(event.detail.object.key.replace(/\+/g, " "));
  const { ownerSub, documentId } = parseS3ObjectKey(event.detail.object.key);

  const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
  await markDocumentReady({
    id: documentId,
    ownerSub,
    objectKey,
    contentType: object.ContentType ?? "application/octet-stream",
    sizeBytes: object.ContentLength ?? event.detail.object.size,
  });

  console.info("Processed uploaded study document", {
    documentId,
    ownerSub,
    objectKey,
    sizeBytes: object.ContentLength,
  });
};
