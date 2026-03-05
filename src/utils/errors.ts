// =============================================================================
// Lumora Bots - Error Handler Utilities
// =============================================================================

import type { ZodError } from 'zod';
import type { FastifyError, FastifyRequest, FastifyReply } from 'fastify';
import { logger } from './logger.js';
import {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
} from '../types/index.js';

// -----------------------------------------------------------------------------
// Error Response Interface
// -----------------------------------------------------------------------------

interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
  };
  timestamp: string;
}

// -----------------------------------------------------------------------------
// Error Code Mappings
// -----------------------------------------------------------------------------

const ERROR_STATUS_MAP: Record<string, number> = {
  VALIDATION_ERROR: 400,
  AUTHENTICATION_ERROR: 401,
  AUTHORIZATION_ERROR: 403,
  NOT_FOUND: 404,
  RATE_LIMIT_EXCEEDED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

// -----------------------------------------------------------------------------
// Error Formatter
// ----------------------------------------------------------------------------

export function formatError(error: unknown, requestId?: string): ErrorResponse {
  const timestamp = new Date().toISOString();

  // Handle known AppErrors
  if (error instanceof AppError) {
    return {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.details && { details: error.details }),
        ...(requestId && { requestId }),
      },
      timestamp,
    };
  }

  // Handle Zod validation errors
  if (isZodError(error)) {
    return {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: {
          issues: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
            code: issue.code,
          })),
        },
        ...(requestId && { requestId }),
      },
      timestamp,
    };
  }

  // Handle native Error
  if (error instanceof Error) {
    // Check for common error types
    if (error.name === 'SyntaxError') {
      return {
        success: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Invalid JSON in request body',
          ...(requestId && { requestId }),
        },
        timestamp,
      };
    }

    return {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        ...(requestId && { requestId }),
      },
      timestamp,
    };
  }

  // Unknown error type
  return {
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      ...(requestId && { requestId }),
    },
    timestamp,
  };
}

// -----------------------------------------------------------------------------
// Fastify Error Handler
// ----------------------------------------------------------------------------

export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply
): void {
  const requestId = (request.headers['x-request-id'] || request.id) as string;

  // Calculate status code once for consistency
  const statusCode = error.statusCode || ERROR_STATUS_MAP[error.code] || 500;

  // Log the error with proper level based on status code
  const logData = {
    type: 'error',
    requestId,
    method: request.method,
    url: request.url,
    err: error,
    statusCode,
  };

  if (statusCode >= 500) {
    logger.error(logData);
  } else if (statusCode >= 400) {
    logger.warn(logData);
  } else {
    logger.info(logData);
  }

  // Format and send response
  const response = formatError(error, requestId);

  reply.status(statusCode).send(response);
}

// -----------------------------------------------------------------------------
// Type Guards
// ----------------------------------------------------------------------------

function isZodError(error: unknown): error is ZodError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'issues' in error &&
    Array.isArray((error as ZodError).issues) &&
    'name' in error &&
    (error as ZodError).name === 'ZodError'
  );
}

// -----------------------------------------------------------------------------
// Async Error Wrapper
// ----------------------------------------------------------------------------

export function asyncHandler<T extends unknown[]>(
  fn: (...args: T) => Promise<unknown>
): (...args: T) => Promise<unknown> {
  return async (...args: T) => {
    try {
      return await fn(...args);
    } catch (error) {
      throw error; // Let Fastify error handler handle it
    }
  };
}

// -----------------------------------------------------------------------------
// Error Creation Helpers
// ----------------------------------------------------------------------------

export const Errors = {
  validation: (message: string, details?: Record<string, unknown>) =>
    new ValidationError(message, details),

  authentication: (message?: string) => new AuthenticationError(message),

  authorization: (message?: string) => new AuthorizationError(message),

  notFound: (resource: string) => new NotFoundError(resource),

  rateLimit: (retryAfter?: number) => new RateLimitError(retryAfter),

  serviceUnavailable: (service: string) => new ServiceUnavailableError(service),

  internal: (message: string = 'Internal server error') =>
    new AppError('INTERNAL_ERROR', message, 500),
};

// -----------------------------------------------------------------------------
// Default Error Handler for Unhandled Rejections
// ----------------------------------------------------------------------------

export function setupGlobalErrorHandlers(): void {
  // Handle unhandled promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    logger.error({
      type: 'unhandled_rejection',
      reason,
      promise: String(promise),
      msg: 'Unhandled Promise Rejection',
    });
  });

  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    logger.error({
      type: 'uncaught_exception',
      err: error,
      msg: 'Uncaught Exception',
    });

    // Give time for logging before exit
    setTimeout(() => process.exit(1), 100);
  });

  // Handle unhandled warning
  process.on('warning', (warning) => {
    logger.warn({
      type: 'warning',
      name: warning.name,
      message: warning.message,
      stack: warning.stack,
      msg: 'Process Warning',
    });
  });
}
