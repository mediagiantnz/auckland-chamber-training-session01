// HTTP response builders and a generic handler wrapper. Every response
// includes permissive CORS headers and a JSON body.

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { BadRequestError, NotFoundError, UnauthorisedError } from './errors.js';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS, PUT',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, X-Requested-With, Accept, Origin, X-Amz-Date, X-Api-Key, X-Amz-Security-Token',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(
  statusCode: number,
  body: unknown,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: body === undefined ? '' : JSON.stringify(body),
  };
}

export function ok(body: unknown): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(200, body);
}

export function created(body: unknown): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(201, body);
}

export function accepted(body: unknown): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(202, body);
}

export function noContent(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: { ...corsHeaders },
    body: '',
  };
}

function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

export function badRequest(message: string): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(400, errorBody('BAD_REQUEST', message));
}

export function unauthorised(message = 'Not authorised'): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(401, errorBody('UNAUTHORISED', message));
}

export function notFound(message = 'Not found'): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(404, errorBody('NOT_FOUND', message));
}

export function serverError(message = 'Internal server error'): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(500, errorBody('SERVER_ERROR', message));
}

// Wraps a handler in a try/catch that maps known errors to HTTP responses and
// logs the rest. Also handles CORS preflight in a single place.
export function handle(
  fn: (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2>,
): (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2> {
  return async (event: APIGatewayProxyEventV2) => {
    const method = event.requestContext?.http?.method;
    if (method === 'OPTIONS') {
      return {
        statusCode: 204,
        headers: { ...corsHeaders },
        body: '',
      } satisfies APIGatewayProxyStructuredResultV2;
    }
    try {
      return await fn(event);
    } catch (err) {
      if (err instanceof UnauthorisedError) {
        return unauthorised(err.message);
      }
      if (err instanceof BadRequestError) {
        return badRequest(err.message);
      }
      if (err instanceof NotFoundError) {
        return notFound(err.message);
      }
      console.error(JSON.stringify({
        event: 'handler_error',
        message: (err as Error).message,
        stack: (err as Error).stack,
      }));
      return serverError();
    }
  };
}

// Helpers used by handlers themselves.
export function parseBody<T = unknown>(event: APIGatewayProxyEventV2): T {
  const raw = event.body;
  if (raw === undefined || raw === null || raw === '') {
    return {} as T;
  }
  let text = raw;
  if (event.isBase64Encoded) {
    text = Buffer.from(raw, 'base64').toString('utf8');
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new BadRequestError('Body is not valid JSON');
  }
}

export function pathParam(event: APIGatewayProxyEventV2, name: string): string {
  const value = event.pathParameters?.[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new BadRequestError(`Missing path parameter: ${name}`);
  }
  return value;
}

export function queryParam(event: APIGatewayProxyEventV2, name: string): string | undefined {
  const value = event.queryStringParameters?.[name];
  if (typeof value !== 'string' || value.length === 0) return undefined;
  return value;
}
