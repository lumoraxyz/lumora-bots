// =============================================================================
// Lumora Bots - Main Entry Point
// =============================================================================

import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import { logger } from './utils/logger.js';
import { config } from './config/index.js';
import { databaseService } from './services/database.service.js';
import { cacheService } from './services/cache.service.js';
import { botManagerService } from './services/bot-manager.service.js';
import { setupGlobalErrorHandlers } from './utils/errors.js';
import { healthRoutes } from './api/v1/health.js';
import { authRoutes } from './api/v1/auth.js';
import { botsRoutes } from './api/v1/bots.js';
import { messageRoutes } from './api/v1/messages.js';
import { webhookRoutes } from './api/v1/webhooks.js';
import { errorHandler } from './utils/errors.js';
import { recordHttpRequest, incrementActiveConnections, decrementActiveConnections } from './utils/metrics.js';

// -----------------------------------------------------------------------------
// Create Fastify Instance
// -----------------------------------------------------------------------------

const fastify = Fastify({
  logger: false, // We use our own logger
  trustProxy: config.get('trustProxy'),
  requestIdHeader: config.get('security').requestIdHeader,
  disableRequestLogging: true,
  requestIdLogLabel: 'requestId',
  genReqId: () => `req_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`,
});

// -----------------------------------------------------------------------------
// Register Plugins
// -----------------------------------------------------------------------------

async function registerPlugins(): Promise<void> {
  const securityConfig = config.get('security');
  const apiConfig = {
    host: config.get('apiHost'),
    port: config.get('apiPort'),
    prefix: config.get('apiPrefix'),
  };

  // Helmet - Security headers
  if (securityConfig.helmetEnabled) {
    await fastify.register(helmet, {
      contentSecurityPolicy: false,
      global: true,
    });
    logger.info('Helmet plugin registered');
  }

  // CORS
  if (securityConfig.corsEnabled) {
    await fastify.register(cors, {
      origin: config.get('corsOrigin'),
      credentials: securityConfig.corsCredentials,
    });
    logger.info('CORS plugin registered');
  }

  // Rate Limiting
  if (config.get('rateLimit').enabled) {
    const rateLimitConfig = config.get('rateLimit');

    await fastify.register(rateLimit, {
      max: rateLimitConfig.maxRequests,
      timeWindow: rateLimitConfig.windowMs,
      skipOnError: rateLimitConfig.skipSuccessRequests,
      continueExceeding: true,
      keyGenerator: (request) => {
        // Try to get user ID from API key info
        const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;
        if (apiKeyInfo?.userId) {
          return `apikey:${apiKeyInfo.userId}`;
        }

        // Fall back to IP address
        return request.ip;
      },
      onExceeded: (req) => {
        logger.warn({
          ip: req.ip,
          path: req.url,
          msg: 'Rate limit exceeded',
        });
      },
      errorResponseBuilder: (req, context) => ({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Rate limit exceeded',
          details: {
            limit: context.max,
            reset: new Date(Date.now() + context.ttl).toISOString(),
          },
        },
        timestamp: new Date().toISOString(),
      }),
    });
    logger.info('Rate limiting plugin registered');
  }

  // Request logging hook
  fastify.addHook('onRequest', async (request, reply) => {
    incrementActiveConnections();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    decrementActiveConnections();

    const duration = reply.getResponseTime();
    const requestId = (request.headers['x-request-id'] || request.id) as string;

    recordHttpRequest(
      request.method,
      request.routerPath || request.routeOptions.url || 'unknown',
      reply.statusCode,
      duration
    );

    logger.debug({
      type: 'response',
      requestId,
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      duration,
      msg: 'Request completed',
    });
  });

  // Global error handler
  fastify.setErrorHandler(errorHandler);

  // 404 handler
  fastify.setNotFoundHandler(async (request, reply) => {
    reply.status(404).send({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
      },
      timestamp: new Date().toISOString(),
    });
  });

  logger.info('Fastify plugins registered');
}

// -----------------------------------------------------------------------------
// Register Routes
// -----------------------------------------------------------------------------

async function registerRoutes(): Promise<void> {
  const apiPrefix = config.get('apiPrefix');

  // Health & Metrics (no auth required)
  await fastify.register(healthRoutes);

  // API routes
  await fastify.register(async function (child) {
    await child.register(authRoutes, { prefix: '/auth' });
    await child.register(botsRoutes, { prefix: '/bots' });
    await child.register(messageRoutes, { prefix: '/messages' });
  }, { prefix: apiPrefix });

  // Webhook routes (external platform callbacks)
  await fastify.register(webhookRoutes);

  logger.info('Routes registered');
}

// -----------------------------------------------------------------------------
// Application Lifecycle
// -----------------------------------------------------------------------------

async function start(): Promise<void> {
  try {
    // Setup global error handlers
    setupGlobalErrorHandlers();

    logger.info({
      name: config.get('appName'),
      version: config.get('appVersion'),
      env: config.get('nodeEnv'),
      msg: 'Starting Lumora Bots service',
    });

    // Connect to database
    if (config.isProduction() || config.isDevelopment()) {
      await databaseService.connect();
    }

    // Connect to cache
    await cacheService.connect();

    // Register plugins
    await registerPlugins();

    // Register routes
    await registerRoutes();

    // Initialize platform bots
    await botManagerService.initializePlatformBots();

    // Start server
    const host = config.get('apiHost');
    const port = config.get('apiPort');

    await fastify.listen({ port, host });

    logger.info({
      host,
      port,
      prefix: config.get('apiPrefix'),
      health: `http://${host}:${port}${config.get('monitoring').healthCheckPath}`,
      metrics: config.get('monitoring').prometheusEnabled
        ? `http://${host}:${port}${config.get('monitoring').prometheusPath}`
        : 'disabled',
      msg: 'Server started successfully',
    });

    // Log platform bot status
    const botsHealth = await botManagerService.getBotsHealth();
    logger.info({
      bots: botsHealth.map((b) => ({
        platform: b.platform,
        healthy: b.healthy,
      })),
      msg: 'Platform bots status',
    });
  } catch (error) {
    logger.error({ err: error, msg: 'Failed to start server' });
    await shutdown();
    process.exit(1);
  }
}

async function shutdown(): Promise<void> {
  logger.info('Shutting down gracefully...');

  try {
    // Stop all bots
    await botManagerService.stopAllBots();

    // Close Fastify server
    await fastify.close();

    // Disconnect from cache
    await cacheService.disconnect();

    // Disconnect from database
    await databaseService.disconnect();

    logger.info('Shutdown complete');
  } catch (error) {
    logger.error({ err: error, msg: 'Error during shutdown' });
  }
}

// -----------------------------------------------------------------------------
// Graceful Shutdown Handlers
// -----------------------------------------------------------------------------

process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down...');
  await shutdown();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down...');
  await shutdown();
  process.exit(0);
});

process.on('SIGUSR2', async () => {
  // Nodemon restart
  logger.info('Received SIGUSR2, shutting down for restart...');
  await shutdown();
  process.kill(process.pid, 'SIGUSR2');
});

// -----------------------------------------------------------------------------
// Start Application
// -----------------------------------------------------------------------------

if (import.meta.url === `file://${process.argv[1]}`) {
  start().catch((error) => {
    console.error('Failed to start application:', error);
    process.exit(1);
  });
}

// -----------------------------------------------------------------------------
// Export for Testing
// -----------------------------------------------------------------------------

export { fastify, start, shutdown };
