// =============================================================================
// Lumora Bots - Metrics / Prometheus
// =============================================================================

import { Counter, Histogram, Gauge, Registry, collectDefaultMetrics } from 'prom-client';
import { config } from '../config/index.js';

// -----------------------------------------------------------------------------
// Registry
// ----------------------------------------------------------------------------

export const metricsRegistry = new Registry();

// Enable default metrics (CPU, memory, etc.)
if (config.get('monitoring').prometheusEnabled) {
  collectDefaultMetrics({
    register: metricsRegistry,
    prefix: 'lumora_bots_',
  });
}

// -----------------------------------------------------------------------------
// HTTP Metrics
// ----------------------------------------------------------------------------

export const httpRequestDuration = new Histogram({
  name: 'lumora_bots_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

export const httpRequestTotal = new Counter({
  name: 'lumora_bots_http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [metricsRegistry],
});

export const httpActiveConnections = new Gauge({
  name: 'lumora_bots_http_active_connections',
  help: 'Number of active HTTP connections',
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Bot Metrics
// ----------------------------------------------------------------------------

export const botMessageReceived = new Counter({
  name: 'lumora_bots_messages_received_total',
  help: 'Total number of messages received by bots',
  labelNames: ['platform', 'bot_id', 'message_type'] as const,
  registers: [metricsRegistry],
});

export const botMessageSent = new Counter({
  name: 'lumora_bots_messages_sent_total',
  help: 'Total number of messages sent by bots',
  labelNames: ['platform', 'bot_id', 'message_type'] as const,
  registers: [metricsRegistry],
});

export const botMessageErrors = new Counter({
  name: 'lumora_bots_message_errors_total',
  help: 'Total number of message processing errors',
  labelNames: ['platform', 'bot_id', 'error_type'] as const,
  registers: [metricsRegistry],
});

export const botActiveSessions = new Gauge({
  name: 'lumora_bots_active_sessions',
  help: 'Number of active user sessions',
  labelNames: ['platform'] as const,
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// AI Engine Metrics
// ----------------------------------------------------------------------------

export const aiEngineRequests = new Counter({
  name: 'lumora_bots_ai_requests_total',
  help: 'Total number of AI engine requests',
  labelNames: ['endpoint', 'status'] as const,
  registers: [metricsRegistry],
});

export const aiEngineDuration = new Histogram({
  name: 'lumora_bots_ai_request_duration_seconds',
  help: 'Duration of AI engine requests in seconds',
  labelNames: ['endpoint', 'status'] as const,
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// External Service Metrics
// ----------------------------------------------------------------------------

export const externalServiceRequests = new Counter({
  name: 'lumora_bots_external_requests_total',
  help: 'Total number of external service requests',
  labelNames: ['service', 'method', 'status'] as const,
  registers: [metricsRegistry],
});

export const externalServiceDuration = new Histogram({
  name: 'lumora_bots_external_request_duration_seconds',
  help: 'Duration of external service requests in seconds',
  labelNames: ['service', 'method', 'status'] as const,
  buckets: [0.1, 0.5, 1, 2, 5, 10],
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Database Metrics
// ----------------------------------------------------------------------------

export const dbQueryDuration = new Histogram({
  name: 'lumora_bots_db_query_duration_seconds',
  help: 'Duration of database queries in seconds',
  labelNames: ['operation', 'collection'] as const,
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [metricsRegistry],
});

export const dbConnections = new Gauge({
  name: 'lumora_bots_db_connections',
  help: 'Number of database connections',
  labelNames: ['state'] as const, // active, inactive
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Cache Metrics
// ----------------------------------------------------------------------------

export const cacheHits = new Counter({
  name: 'lumora_bots_cache_hits_total',
  help: 'Total number of cache hits',
  labelNames: ['operation'] as const,
  registers: [metricsRegistry],
});

export const cacheMisses = new Counter({
  name: 'lumora_bots_cache_misses_total',
  help: 'Total number of cache misses',
  labelNames: ['operation'] as const,
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Rate Limiting Metrics
// ----------------------------------------------------------------------------

export const rateLimitHits = new Counter({
  name: 'lumora_bots_rate_limit_hits_total',
  help: 'Total number of rate limit violations',
  labelNames: ['user_id', 'endpoint'] as const,
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Kafka Metrics
// ----------------------------------------------------------------------------

export const kafkaMessagesProduced = new Counter({
  name: 'lumora_bots_kafka_messages_produced_total',
  help: 'Total number of Kafka messages produced',
  labelNames: ['topic', 'status'] as const,
  registers: [metricsRegistry],
});

export const kafkaMessagesConsumed = new Counter({
  name: 'lumora_bots_kafka_messages_consumed_total',
  help: 'Total number of Kafka messages consumed',
  labelNames: ['topic', 'consumer_group'] as const,
  registers: [metricsRegistry],
});

// -----------------------------------------------------------------------------
// Helper Functions
// ----------------------------------------------------------------------------

export function incrementActiveConnections() {
  httpActiveConnections.inc();
}

export function decrementActiveConnections() {
  httpActiveConnections.dec();
}

export function recordHttpRequest(method: string, route: string, statusCode: number, duration: number) {
  const labels = { method, route, status_code: statusCode.toString() };
  httpRequestTotal.inc(labels);
  httpRequestDuration.observe(labels, duration / 1000); // Convert ms to seconds
}

export function recordBotMessage(platform: string, botId: string, messageType: string, sent: boolean) {
  const labels = { platform, bot_id: botId, message_type: messageType };

  if (sent) {
    botMessageSent.inc(labels);
  } else {
    botMessageReceived.inc(labels);
  }
}

export function recordBotError(platform: string, botId: string, errorType: string) {
  botMessageErrors.inc({ platform, bot_id: botId, error_type: errorType });
}

export function recordCacheHit(operation: string) {
  cacheHits.inc({ operation });
}

export function recordCacheMiss(operation: string) {
  cacheMisses.inc({ operation });
}
