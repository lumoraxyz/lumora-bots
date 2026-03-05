// =============================================================================
// Lumora Bots - Health Check API Routes
// =============================================================================

import type { FastifyInstance } from 'fastify';
import { botManagerService } from '../../services/bot-manager.service.js';
import { cacheService } from '../../services/cache.service.js';
import { databaseService } from '../../services/database.service.js';
import { aiEngineService } from '../../services/ai-engine.service.js';

export async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  // Basic health check
  fastify.get('/health', async (request, reply) => {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '1.0.0',
      checks: {
        database: 'unknown',
        cache: 'unknown',
        bots: 'unknown',
        aiEngine: 'unknown',
      },
    };

    // Check database
    try {
      health.checks.database = databaseService.ping() ? 'healthy' : 'unhealthy';
    } catch {
      health.checks.database = 'unhealthy';
      health.status = 'degraded';
    }

    // Check cache
    try {
      health.checks.cache = cacheService.ping() ? 'healthy' : 'unhealthy';
    } catch {
      health.checks.cache = 'unhealthy';
      health.status = 'degraded';
    }

    // Check bots
    try {
      const botsHealth = await botManagerService.getBotsHealth();
      const unhealthyBots = botsHealth.filter((b) => !b.healthy);

      if (unhealthyBots.length === botsHealth.length) {
        health.checks.bots = 'unhealthy';
        health.status = 'degraded';
      } else if (unhealthyBots.length > 0) {
        health.checks.bots = 'degraded';
        health.status = 'degraded';
      } else {
        health.checks.bots = 'healthy';
      }
    } catch {
      health.checks.bots = 'unhealthy';
      health.status = 'degraded';
    }

    // Check AI Engine
    try {
      const aiHealthy = await aiEngineService.healthCheck();
      health.checks.aiEngine = aiHealthy ? 'healthy' : 'unhealthy';
    } catch {
      health.checks.aiEngine = 'unhealthy';
      // Don't mark as degraded if AI engine is down (it's optional)
    }

    const statusCode = health.status === 'healthy' ? 200 : 503;

    return reply.status(statusCode).send(health);
  });

  // Readiness check (for Kubernetes)
  fastify.get('/ready', async (request, reply) => {
    const checks = {
      database: databaseService.ping(),
      cache: cacheService.ping(),
    };

    const ready = Object.values(checks).every((v) => v === true);

    return reply.status(ready ? 200 : 503).send({
      ready,
      checks,
      timestamp: new Date().toISOString(),
    });
  });

  // Liveness check (for Kubernetes)
  fastify.get('/live', async (request, reply) => {
    return reply.status(200).send({
      alive: true,
      timestamp: new Date().toISOString(),
    });
  });

  // Metrics endpoint (Prometheus)
  fastify.get('/metrics', async (request, reply) => {
    const { metricsRegistry } = await import('../../utils/metrics.js');

    reply.type('text/plain');
    return await metricsRegistry.metrics();
  });
}
