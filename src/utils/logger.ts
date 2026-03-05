// =============================================================================
// Lumora Bots - Logger Utility
// =============================================================================

import pino from 'pino';
import { config } from '../config/index.js';

// -----------------------------------------------------------------------------
// Logger Configuration
// -----------------------------------------------------------------------------

const isDevelopment = config.isDevelopment();
const isTest = config.isTest();

const pinoConfig: pino.LoggerOptions = {
  level: config.get('logLevel'),
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  serializers: {
    err: pino.stdSerializers.err,
    error: pino.stdSerializers.err,
  },
  base: {
    pid: process.pid,
    hostname: undefined,
  },
  hooks: {
    logMethod(inputArgs, method) {
      const args = inputArgs.slice();
      const firstArg = args[0] as Record<string, unknown>;

      if (firstArg && typeof firstArg === 'object') {
        const safeObj = { ...firstArg };
        const sensitiveKeys = [
          'password',
          'token',
          'secret',
          'apiKey',
          'api_key',
          'accessToken',
          'access_token',
          'privateKey',
          'private_key',
          'signature',
        ];

        for (const key of sensitiveKeys) {
          if (key in safeObj) {
            safeObj[key] = '[REDACTED]';
          }
        }

        if (config.isProduction() && firstArg.level !== 'error') {
          delete (safeObj as { stack?: unknown }).stack;
        }

        args[0] = safeObj;
      }

      method.apply(this, args);
    },
  },
};

// -----------------------------------------------------------------------------
// Async Transport Setup
// -----------------------------------------------------------------------------

let loggerInstance: pino.Logger;

async function setupPrettyTransport(): Promise<void> {
  if (isDevelopment && !isTest) {
    try {
      const pinoPretty = await import('pino-pretty');
      const pinoConfigWithTransport: pino.LoggerOptions = {
        ...pinoConfig,
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
            messageFormat: (log: unknown) => {
              const l = log as { msg?: string; method?: string; url?: string; statusCode?: number };
              let msg = l.msg || '';
              if (l.method && l.url) {
                msg = `${l.method} ${l.url} ${l.statusCode ? `(${l.statusCode})` : ''}`;
              }
              return msg;
            },
          },
        },
      };
      loggerInstance = pino(pinoConfigWithTransport);
    } catch {
      // Fallback if pino-pretty is not available
      loggerInstance = pino(pinoConfig);
    }
  } else {
    loggerInstance = pino(pinoConfig);
  }
}

// Initialize synchronously for exports
loggerInstance = pino(pinoConfig);

// Init pretty transport async (non-blocking)
if (isDevelopment && !isTest) {
  setupPrettyTransport().catch(() => {
    // Keep the basic logger if pretty transport fails
  });
}

// -----------------------------------------------------------------------------
// Logger Instance
// -----------------------------------------------------------------------------

export { loggerInstance as logger };

// Re-export as default
export { loggerInstance as default };

// -----------------------------------------------------------------------------
// Child Logger Factory
// -----------------------------------------------------------------------------

export function createLogger(module: string, meta: Record<string, unknown> = {}) {
  return loggerInstance.child({ module, ...meta });
}

// -----------------------------------------------------------------------------
// Request Logger Functions
// -----------------------------------------------------------------------------

export function onRequestReceived(req: { id: string; method: string; url: string }) {
  loggerInstance.info({
    type: 'request',
    requestId: req.id,
    method: req.method,
    url: req.url,
    msg: 'Incoming request',
  });
}

export function onRequestCompleted(
  req: { id: string; method: string; url: string },
  res: { statusCode: number },
  duration: number
) {
  const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

  loggerInstance[level]({
    type: 'response',
    requestId: req.id,
    method: req.method,
    url: req.url,
    statusCode: res.statusCode,
    duration,
    msg: 'Request completed',
  });
}

export function onRequestError(req: { id: string; method: string; url: string }, error: Error) {
  loggerInstance.error({
    type: 'request_error',
    requestId: req.id,
    method: req.method,
    url: req.url,
    err: error,
    msg: 'Request failed',
  });
}

// -----------------------------------------------------------------------------
// Export getter that returns current instance
// -----------------------------------------------------------------------------

export function getLogger(): pino.Logger {
  return loggerInstance;
}
