import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

const STATUS = {
  INVALID_REQUEST: 400,
  INVALID_URL: 400,
  NOT_FOUND: 404,
  LINK_DISABLED: 410,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof STATUS;

/** An error whose message is safe to show to clients. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function sendError(reply: FastifyReply, code: ErrorCode, message: string): FastifyReply {
  return reply.code(STATUS[code]).send({ error: { code, message } });
}

export function handleNotFound(_request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendError(reply, 'NOT_FOUND', 'Not found');
}

export function handleError(
  error: FastifyError | AppError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof AppError) {
    return sendError(reply, error.code, error.message);
  }
  if (error.statusCode === 413) {
    return sendError(reply, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  if (error.statusCode === 415) {
    return sendError(reply, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
  }
  if (error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500) {
    return sendError(reply, 'INVALID_REQUEST', 'Request is malformed');
  }
  request.log.error({ err: error }, 'Unexpected error');
  return sendError(reply, 'INTERNAL_ERROR', 'Internal server error');
}
