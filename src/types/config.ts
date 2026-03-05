// =============================================================================
// Lumora Bots - Configuration Types
// =============================================================================

export interface AppConfig {
  // Application
  nodeEnv: 'development' | 'production' | 'test';
  appName: string;
  appVersion: string;
  debug: boolean;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

  // API Server
  apiHost: string;
  apiPort: number;
  apiPrefix: string;
  corsOrigin: string;
  trustProxy: boolean;

  // MongoDB
  mongodb: {
    uri: string;
    dbName: string;
    poolMin: number;
    poolMax: number;
    timeoutMs: number;
  };

  // Redis
  redis: {
    host: string;
    port: number;
    db: number;
    password?: string;
    username?: string;
    tls: boolean;
    prefix: string;
    ttl: number;
  };

  // Kafka
  kafka: {
    enabled: boolean;
    brokers: string[];
    clientId: string;
    consumerGroup: string;
    topicPrefix: string;
    producerAcks: number;
    compressionType: 'none' | 'gzip' | 'snappy' | 'lz4' | 'zstd';
  };

  // AI Engine
  aiEngine: {
    enabled: boolean;
    apiUrl: string;
    timeout: number;
    maxRetries: number;
    retryDelay: number;
  };

  // Trading Service
  trading: {
    apiUrl: string;
    timeout: number;
  };

  // Telegram
  telegram: {
    enabled: boolean;
    botToken: string;
    webhookEnabled: boolean;
    webhookUrl: string;
    webhookSecret: string;
    pollingTimeout: number;
  };

  // WhatsApp
  whatsapp: {
    enabled: boolean;
    apiUrl: string;
    phoneNumberId: string;
    accessToken: string;
    webhookVerifyToken: string;
    webhookUrl: string;
    businessAccountId: string;
  };

  // Discord
  discord: {
    enabled: boolean;
    botToken: string;
    clientId: string;
    clientSecret: string;
    guildId: string;
    webhookUrl: string;
  };

  // API Authentication
  auth: {
    apiKeySecret: string;
    apiKeyExpiryDays: number;
    maxApiKeysPerUser: number;
  };

  // Session Management
  session: {
    ttlHours: number;
    contextWindowSize: number;
    maxMessageHistory: number;
    encryptionKey: string;
  };

  // Rate Limiting
  rateLimit: {
    enabled: boolean;
    windowMs: number;
    maxRequests: number;
    skipSuccessRequests: boolean;
  };

  // Message Processing
  message: {
    maxLength: number;
    maxFileSizeMb: number;
    allowedFileTypes: string[];
    processingTimeoutMs: number;
    queueMaxSize: number;
    queueConcurrency: number;
  };

  // Monitoring
  monitoring: {
    prometheusEnabled: boolean;
    prometheusPort: number;
    prometheusPath: string;
    healthCheckEnabled: boolean;
    healthCheckPath: string;
    readinessCheckPath: string;
  };

  // Tracing
  tracing: {
    enabled: boolean;
    exporter: 'console' | 'otlp' | 'jaeger';
    samplingRatio: number;
    otelEndpoint: string;
    serviceName: string;
  };

  // Security
  security: {
    helmetEnabled: boolean;
    corsEnabled: boolean;
    corsCredentials: boolean;
    requestIdHeader: string;
    maxBodySize: number;
  };

  // Feature Flags
  features: {
    broadcastEnabled: boolean;
    analyticsEnabled: boolean;
    webhookNotifications: boolean;
    scheduledMessages: boolean;
    aiStreaming: boolean;
    voiceMessages: boolean;
  };

  // Development
  development: {
    hotReload: boolean;
    swaggerEnabled: boolean;
    swaggerPath: string;
    mockAiResponses: boolean;
  };
}
