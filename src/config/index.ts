// =============================================================================
// Lumora Bots - Configuration Module
// =============================================================================

import { z } from 'zod';
import type { AppConfig } from '../types/config.js';

// -----------------------------------------------------------------------------
// Environment Schema Validation
// -----------------------------------------------------------------------------

const EnvSchema = z.object({
  // Application
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_NAME: z.string().default('lumora-bots'),
  APP_VERSION: z.string().default('1.0.0'),
  DEBUG: z.string().transform((v) => v === 'true').default('false'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // API Server
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.string().transform(Number).default('8003'),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGIN: z.string().default('*'),
  TRUST_PROXY: z.string().transform((v) => v === 'true').default('false'),

  // MongoDB
  MONGODB_URI: z.string().default('mongodb://localhost:27017/lumora_bots'),
  MONGODB_DB_NAME: z.string().default('lumora_bots'),
  MONGODB_POOL_MIN: z.string().transform(Number).default('5'),
  MONGODB_POOL_MAX: z.string().transform(Number).default('20'),
  MONGODB_TIMEOUT_MS: z.string().transform(Number).default('5000'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.string().transform(Number).default('6379'),
  REDIS_DB: z.string().transform(Number).default('2'),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_USERNAME: z.string().optional().default(''),
  REDIS_TLS: z.string().transform((v) => v === 'true').default('false'),
  REDIS_PREFIX: z.string().default('lumora:bots:'),
  REDIS_TTL: z.string().transform(Number).default('86400'),

  // Kafka
  KAFKA_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('lumora-bots'),
  KAFKA_CONSUMER_GROUP: z.string().default('lumora-bots-group'),
  KAFKA_TOPIC_PREFIX: z.string().default('lumora'),
  KAFKA_PRODUCER_ACKS: z.string().transform(Number).default('1'),
  KAFKA_COMPRESSION_TYPE: z.enum(['none', 'gzip', 'snappy', 'lz4', 'zstd']).default('gzip'),

  // AI Engine
  AI_ENGINE_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  AI_ENGINE_API_URL: z.string().default('http://localhost:8000'),
  AI_ENGINE_API_TIMEOUT: z.string().transform(Number).default('30000'),
  AI_ENGINE_MAX_RETRIES: z.string().transform(Number).default('3'),
  AI_ENGINE_RETRY_DELAY: z.string().transform(Number).default('1000'),

  // Trading
  TRADING_API_URL: z.string().default('http://localhost:8002'),
  TRADING_API_TIMEOUT: z.string().transform(Number).default('30000'),

  // Telegram
  TELEGRAM_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_WEBHOOK_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  TELEGRAM_WEBHOOK_URL: z.string().default(''),
  TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
  TELEGRAM_POLLING_TIMEOUT: z.string().transform(Number).default('30'),

  // WhatsApp
  WHATSAPP_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  WHATSAPP_API_URL: z.string().default('https://graph.facebook.com/v19.0'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  WHATSAPP_ACCESS_TOKEN: z.string().default(''),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().default(''),
  WHATSAPP_WEBHOOK_URL: z.string().default(''),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().default(''),

  // Discord
  DISCORD_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  DISCORD_BOT_TOKEN: z.string().default(''),
  DISCORD_CLIENT_ID: z.string().default(''),
  DISCORD_CLIENT_SECRET: z.string().default(''),
  DISCORD_GUILD_ID: z.string().default(''),
  DISCORD_WEBHOOK_URL: z.string().default(''),

  // Auth
  API_KEY_SECRET: z.string().default('change-this-secret-in-production'),
  API_KEY_EXPIRY_DAYS: z.string().transform(Number).default('365'),
  MAX_API_KEYS_PER_USER: z.string().transform(Number).default('3'),

  // Session
  SESSION_TTL_HOURS: z.string().transform(Number).default('24'),
  CONTEXT_WINDOW_SIZE: z.string().transform(Number).default('10'),
  MAX_MESSAGE_HISTORY: z.string().transform(Number).default('100'),
  SESSION_ENCRYPTION_KEY: z.string().default('change-this-encryption-key'),

  // Rate Limiting
  RATE_LIMIT_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('3600000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default('1000'),
  RATE_LIMIT_SKIP_SUCCESS_REQUESTS: z.string().transform((v) => v === 'true').default('false'),

  // Message Processing
  MAX_MESSAGE_LENGTH: z.string().transform(Number).default('4096'),
  MAX_FILE_SIZE_MB: z.string().transform(Number).default('20'),
  ALLOWED_FILE_TYPES: z.string().default('image/png,image/jpeg,image/gif,application/pdf'),
  PROCESSING_TIMEOUT_MS: z.string().transform(Number).default('30000'),
  QUEUE_MAX_SIZE: z.string().transform(Number).default('1000'),
  QUEUE_CONCURRENCY: z.string().transform(Number).default('10'),

  // Monitoring
  PROMETHEUS_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  PROMETHEUS_PORT: z.string().transform(Number).default('9092'),
  PROMETHEUS_PATH: z.string().default('/metrics'),
  HEALTH_CHECK_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  HEALTH_CHECK_PATH: z.string().default('/health'),
  READINESS_CHECK_PATH: z.string().default('/ready'),

  // Tracing
  TRACE_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  TRACE_EXPORTER: z.enum(['console', 'otlp', 'jaeger']).default('console'),
  TRACE_SAMPLING_RATIO: z.string().transform(Number).default('1.0'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default('http://localhost:4318'),
  OTEL_SERVICE_NAME: z.string().default('lumora-bots'),

  // Security
  HELMET_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  CORS_ENABLED: z.string().transform((v) => v === 'true').default('true'),
  CORS_CREDENTIALS: z.string().transform((v) => v === 'true').default('false'),
  REQUEST_ID_HEADER: z.string().default('X-Request-ID'),
  MAX_BODY_SIZE: z.string().transform(Number).default('1048576'),

  // Feature Flags
  FEATURE_BROADCAST_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  FEATURE_ANALYTICS_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  FEATURE_WEBHOOK_NOTIFICATIONS: z.string().transform((v) => v === 'true').default('false'),
  FEATURE_SCHEDULED_MESSAGES: z.string().transform((v) => v === 'true').default('false'),
  FEATURE_AI_STREAMING: z.string().transform((v) => v === 'true').default('true'),
  FEATURE_VOICE_MESSAGES: z.string().transform((v) => v === 'true').default('false'),

  // Development
  HOT_RELOAD: z.string().transform((v) => v === 'true').default('false'),
  SWAGGER_ENABLED: z.string().transform((v) => v === 'true').default('false'),
  SWAGGER_PATH: z.string().default('/docs'),
  MOCK_AI_RESPONSES: z.string().transform((v) => v === 'true').default('false'),
});

// -----------------------------------------------------------------------------
// Configuration Loader
// -----------------------------------------------------------------------------

class Config {
  private config: AppConfig;

  constructor() {
    this.config = this.load();
    this.validate();
  }

  private load(): AppConfig {
    const env = EnvSchema.parse(process.env);

    return {
      nodeEnv: env.NODE_ENV,
      appName: env.APP_NAME,
      appVersion: env.APP_VERSION,
      debug: env.DEBUG,
      logLevel: env.LOG_LEVEL,

      apiHost: env.API_HOST,
      apiPort: env.API_PORT,
      apiPrefix: env.API_PREFIX,
      corsOrigin: env.CORS_ORIGIN,
      trustProxy: env.TRUST_PROXY,

      mongodb: {
        uri: env.MONGODB_URI,
        dbName: env.MONGODB_DB_NAME,
        poolMin: env.MONGODB_POOL_MIN,
        poolMax: env.MONGODB_POOL_MAX,
        timeoutMs: env.MONGODB_TIMEOUT_MS,
      },

      redis: {
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        db: env.REDIS_DB,
        password: env.REDIS_PASSWORD || undefined,
        username: env.REDIS_USERNAME || undefined,
        tls: env.REDIS_TLS,
        prefix: env.REDIS_PREFIX,
        ttl: env.REDIS_TTL,
      },

      kafka: {
        enabled: env.KAFKA_ENABLED,
        brokers: env.KAFKA_BROKERS.split(',').map((b) => b.trim()),
        clientId: env.KAFKA_CLIENT_ID,
        consumerGroup: env.KAFKA_CONSUMER_GROUP,
        topicPrefix: env.KAFKA_TOPIC_PREFIX,
        producerAcks: env.KAFKA_PRODUCER_ACKS,
        compressionType: env.KAFKA_COMPRESSION_TYPE,
      },

      aiEngine: {
        enabled: env.AI_ENGINE_ENABLED,
        apiUrl: env.AI_ENGINE_API_URL,
        timeout: env.AI_ENGINE_API_TIMEOUT,
        maxRetries: env.AI_ENGINE_MAX_RETRIES,
        retryDelay: env.AI_ENGINE_RETRY_DELAY,
      },

      trading: {
        apiUrl: env.TRADING_API_URL,
        timeout: env.TRADING_API_TIMEOUT,
      },

      telegram: {
        enabled: env.TELEGRAM_ENABLED && env.TELEGRAM_BOT_TOKEN.length > 0,
        botToken: env.TELEGRAM_BOT_TOKEN,
        webhookEnabled: env.TELEGRAM_WEBHOOK_ENABLED,
        webhookUrl: env.TELEGRAM_WEBHOOK_URL,
        webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
        pollingTimeout: env.TELEGRAM_POLLING_TIMEOUT,
      },

      whatsapp: {
        enabled: env.WHATSAPP_ENABLED && env.WHATSAPP_ACCESS_TOKEN.length > 0,
        apiUrl: env.WHATSAPP_API_URL,
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
        webhookVerifyToken: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
        webhookUrl: env.WHATSAPP_WEBHOOK_URL,
        businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
      },

      discord: {
        enabled: env.DISCORD_ENABLED && env.DISCORD_BOT_TOKEN.length > 0,
        botToken: env.DISCORD_BOT_TOKEN,
        clientId: env.DISCORD_CLIENT_ID,
        clientSecret: env.DISCORD_CLIENT_SECRET,
        guildId: env.DISCORD_GUILD_ID,
        webhookUrl: env.DISCORD_WEBHOOK_URL,
      },

      auth: {
        apiKeySecret: env.API_KEY_SECRET,
        apiKeyExpiryDays: env.API_KEY_EXPIRY_DAYS,
        maxApiKeysPerUser: env.MAX_API_KEYS_PER_USER,
      },

      session: {
        ttlHours: env.SESSION_TTL_HOURS,
        contextWindowSize: env.CONTEXT_WINDOW_SIZE,
        maxMessageHistory: env.MAX_MESSAGE_HISTORY,
        encryptionKey: env.SESSION_ENCRYPTION_KEY,
      },

      rateLimit: {
        enabled: env.RATE_LIMIT_ENABLED,
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
        skipSuccessRequests: env.RATE_LIMIT_SKIP_SUCCESS_REQUESTS,
      },

      message: {
        maxLength: env.MAX_MESSAGE_LENGTH,
        maxFileSizeMb: env.MAX_FILE_SIZE_MB,
        allowedFileTypes: env.ALLOWED_FILE_TYPES.split(',').map((t) => t.trim()),
        processingTimeoutMs: env.PROCESSING_TIMEOUT_MS,
        queueMaxSize: env.QUEUE_MAX_SIZE,
        queueConcurrency: env.QUEUE_CONCURRENCY,
      },

      monitoring: {
        prometheusEnabled: env.PROMETHEUS_ENABLED,
        prometheusPort: env.PROMETHEUS_PORT,
        prometheusPath: env.PROMETHEUS_PATH,
        healthCheckEnabled: env.HEALTH_CHECK_ENABLED,
        healthCheckPath: env.HEALTH_CHECK_PATH,
        readinessCheckPath: env.READINESS_CHECK_PATH,
      },

      tracing: {
        enabled: env.TRACE_ENABLED,
        exporter: env.TRACE_EXPORTER,
        samplingRatio: env.TRACE_SAMPLING_RATIO,
        otelEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
        serviceName: env.OTEL_SERVICE_NAME,
      },

      security: {
        helmetEnabled: env.HELMET_ENABLED,
        corsEnabled: env.CORS_ENABLED,
        corsCredentials: env.CORS_CREDENTIALS,
        requestIdHeader: env.REQUEST_ID_HEADER,
        maxBodySize: env.MAX_BODY_SIZE,
      },

      features: {
        broadcastEnabled: env.FEATURE_BROADCAST_ENABLED,
        analyticsEnabled: env.FEATURE_ANALYTICS_ENABLED,
        webhookNotifications: env.FEATURE_WEBHOOK_NOTIFICATIONS,
        scheduledMessages: env.FEATURE_SCHEDULED_MESSAGES,
        aiStreaming: env.FEATURE_AI_STREAMING,
        voiceMessages: env.FEATURE_VOICE_MESSAGES,
      },

      development: {
        hotReload: env.HOT_RELOAD,
        swaggerEnabled: env.SWAGGER_ENABLED,
        swaggerPath: env.SWAGGER_PATH,
        mockAiResponses: env.MOCK_AI_RESPONSES,
      },
    };
  }

  private validate(): void {
    const errors: string[] = [];

    // Check for development/production mode issues
    if (this.config.nodeEnv === 'production') {
      if (this.config.auth.apiKeySecret.includes('change')) {
        errors.push('API_KEY_SECRET must be set in production');
      }
      if (this.config.session.encryptionKey.includes('change')) {
        errors.push('SESSION_ENCRYPTION_KEY must be set in production');
      }
    }

    // Check for required secrets
    if (this.config.telegram.enabled && !this.config.telegram.botToken) {
      errors.push('TELEGRAM_BOT_TOKEN is required when Telegram is enabled');
    }

    if (errors.length > 0) {
      throw new Error(`Configuration validation failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    }
  }

  public get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }

  public getAll(): Readonly<AppConfig> {
    return Object.freeze({ ...this.config });
  }

  public isDevelopment(): boolean {
    return this.config.nodeEnv === 'development';
  }

  public isProduction(): boolean {
    return this.config.nodeEnv === 'production';
  }

  public isTest(): boolean {
    return this.config.nodeEnv === 'test';
  }
}

// -----------------------------------------------------------------------------
// Export Singleton Instance
// -----------------------------------------------------------------------------

export const config = new Config();
export type { AppConfig };
