import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from "aws-lambda";
import {
  createPendingDocument,
  deleteDocument,
  findObjectKey,
  listDocuments,
} from "./db.js";
import { HttpError, json } from "./http.js";
import { parseDocumentId, parseUploadRequest, sanitizeFilename } from "./validation.js";

const s3 = new S3Client({});
const bucket = requiredEnvironment("UPLOAD_BUCKET");

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event) => {
  try {
    const ownerSub = event.requestContext.authorizer.jwt.claims.sub;
    if (typeof ownerSub !== "string" || !ownerSub) {
      return json(401, { message: "The token does not contain a subject claim." });
    }

    switch (event.routeKey) {
      case "POST /uploads":
        return await createUpload(ownerSub, event.body);
      case "GET /documents":
        return json(200, { documents: await listDocuments(ownerSub) });
      case "DELETE /documents/{id}":
        return await removeDocument(ownerSub, event.pathParameters?.id);
      default:
        return json(404, { message: "Route not found." });
    }
  } catch (error) {
    if (error instanceof HttpError) {
      return json(error.statusCode, { message: error.message });
    }
    console.error("Unhandled API error", error);
    return json(500, { message: "An unexpected error occurred." });
  }
};

async function createUpload(ownerSub: string, body: string | undefined) {
  const request = parseUploadRequest(body);
  const id = randomUUID();
  const objectKey = `incoming/${ownerSub}/${id}/${sanitizeFilename(request.filename)}`;

  await createPendingDocument({
    id,
    ownerSub,
    objectKey,
    originalName: request.filename,
    contentType: request.contentType,
    sizeBytes: request.sizeBytes,
  });

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: request.contentType,
    }),
    { expiresIn: 300 },
  );

  return json(201, {
    document: {
      id,
      originalName: request.filename,
      contentType: request.contentType,
      sizeBytes: request.sizeBytes,
      status: "pending",
    },
    upload: {
      url: uploadUrl,
      method: "PUT",
      headers: { "content-type": request.contentType },
      expiresInSeconds: 300,
    },
  });
}

async function removeDocument(ownerSub: string, rawId: string | undefined) {
  const id = parseDocumentId(rawId);
  const objectKey = await findObjectKey(ownerSub, id);
  if (!objectKey) {
    return json(404, { message: "Document not found." });
  }

  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
  await deleteDocument(ownerSub, id);
  return { statusCode: 204 };
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

