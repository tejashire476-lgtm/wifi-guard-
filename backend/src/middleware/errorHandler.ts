import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, NotFoundError } from '../utils/errors.js';
import { logError } from '../utils/logger.js';

export function notFoundHandler(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  next(new NotFoundError(`Endpoint not found: ${req.method} ${req.path}`));
}

export function createErrorHandler(nodeEnv: 'development' | 'test' | 'production') {
  return function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ) {
    if (err instanceof ZodError) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    }

    // Handle malformed JSON payloads from express.json()
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Malformed JSON request body',
        },
      });
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds maximum allowed size',
        },
      });
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logError('operational_server_error', {
          path: req.originalUrl,
          method: req.method,
          code: err.code,
          message: err.message,
        });
      }
      return res.status(err.statusCode).json({
        success: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
    }

    logError('unhandled_error', {
      path: req.originalUrl,
      method: req.method,
      errorName: err instanceof Error ? err.name : 'UnknownError',
      errorMessage: err instanceof Error ? err.message : String(err),
      ...(nodeEnv !== 'production' && err instanceof Error
        ? { stack: err.stack }
        : {}),
    });

    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message:
          nodeEnv === 'production'
            ? 'An unexpected internal error occurred'
            : err instanceof Error
              ? err.message
              : 'Internal server error',
      },
    });
  };
}
