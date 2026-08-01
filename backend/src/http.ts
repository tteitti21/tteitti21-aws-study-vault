import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

export function json(
  statusCode: number,
  body: unknown,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers,
    body: JSON.stringify(body),
  };
}

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

