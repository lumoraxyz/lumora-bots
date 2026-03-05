// =============================================================================
// Lumora Bots - Type Definitions
// =============================================================================

import { z } from 'zod';

// -----------------------------------------------------------------------------
// Enums
// -----------------------------------------------------------------------------

export enum Platform {
  TELEGRAM = 'telegram',
  WHATSAPP = 'whatsapp',
  DISCORD = 'discord',
}

export enum MessageType {
  TEXT = 'text',
  PHOTO = 'photo',
  VIDEO = 'video',
  DOCUMENT = 'document',
  AUDIO = 'audio',
  VOICE = 'voice',
  STICKER = 'sticker',
  LOCATION = 'location',
  CONTACT = 'contact',
  POLL = 'poll',
}

export enum MessageStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SENT = 'sent',
  DELIVERED = 'delivered',
  FAILED = 'failed',
}

export enum BotStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  MAINTENANCE = 'maintenance',
  SUSPENDED = 'suspended',
}

export enum SessionState {
  ACTIVE = 'active',
  EXPIRED = 'expired',
  TERMINATED = 'terminated',
}

// -----------------------------------------------------------------------------
// Domain Types
// -----------------------------------------------------------------------------

export interface User {
  id: string;
  platform: Platform;
  platformUserId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
  phoneNumber?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface Bot {
  id: string;
  name: string;
  platform: Platform;
  status: BotStatus;
  token: string;
  config: BotConfig;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BotConfig {
  webhookUrl?: string;
  webhookSecret?: string;
  maxMessageLength?: number;
  allowedFileTypes?: string[];
  enableCommands?: boolean;
  enableAnalytics?: boolean;
  customWelcomeMessage?: string;
  rateLimit?: {
    maxRequests: number;
    windowMs: number;
  };
}

export interface Message {
  id: string;
  platform: Platform;
  botId: string;
  userId: string;
  type: MessageType;
  content: MessageContent;
  status: MessageStatus;
  metadata?: MessageMetadata;
  createdAt: Date;
  processedAt?: Date;
}

export interface MessageContent {
  text?: string;
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  caption?: string;
  latitude?: number;
  longitude?: number;
  contact?: {
    phoneNumber: string;
    firstName: string;
    lastName?: string;
  };
}

export interface MessageMetadata {
  messageId?: string;
  replyToMessageId?: string;
  forwardFrom?: string;
  editDate?: Date;
  entities?: MessageEntity[];
  raw?: unknown;
}

export interface MessageEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
  user?: unknown;
}

export interface Session {
  id: string;
  userId: string;
  platform: Platform;
  state: SessionState;
  context: SessionContext;
  messageHistory: MessageHistoryEntry[];
  createdAt: Date;
  expiresAt: Date;
  lastActivityAt: Date;
}

export interface SessionContext {
  currentIntent?: string;
  entities?: Record<string, unknown>;
  flags?: Record<string, boolean>;
  data?: Record<string, unknown>;
}

export interface MessageHistoryEntry {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

export interface ApiKey {
  id: string;
  keyHash: string;
  userId: string;
  name: string;
  scopes: string[];
  expiresAt: Date;
  lastUsedAt?: Date;
  createdAt: Date;
  revokedAt?: Date;
  isActive: boolean;
}

export interface WebhookPayload {
  platform: Platform;
  botId: string;
  event: string;
  data: unknown;
  timestamp: Date;
  signature?: string;
}

// -----------------------------------------------------------------------------
// API Request/Response Types
// -----------------------------------------------------------------------------

export interface CreateApiKeyRequest {
  telegramId: string;
  signature: string;
  name?: string;
  scopes?: string[];
}

export interface VerifyApiKeyRequest {
  apiKey: string;
}

export interface CreateBotRequest {
  name: string;
  platform: Platform;
  token: string;
  config?: Partial<BotConfig>;
}

export interface UpdateBotRequest {
  name?: string;
  status?: BotStatus;
  config?: Partial<BotConfig>;
}

export interface SendMessageRequest {
  platform: Platform;
  botId: string;
  userId: string;
  message: string;
  parseMode?: 'markdown' | 'html';
  replyToMessageId?: string;
  keyboard?: InlineKeyboard;
}

export interface BroadcastMessageRequest {
  platform: Platform;
  botId: string;
  message: string;
  targetUsers?: string[];
  filter?: BroadcastFilter;
}

export interface BroadcastFilter {
  active?: boolean;
  language?: string;
  customFilter?: Record<string, unknown>;
}

export interface InlineKeyboard {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  callback_data?: string;
  callback_query?: string;
  switch_inline_query?: string;
  switch_inline_query_current_chat?: string;
}

// -----------------------------------------------------------------------------
// AI Engine Types
// -----------------------------------------------------------------------------

export interface AIEngineRequest {
  sessionId: string;
  platform: Platform;
  userId: string;
  message: string;
  context: SessionContext;
  messageHistory: MessageHistoryEntry[];
}

export interface AIEngineResponse {
  response: string;
  intent?: string;
  entities?: Record<string, unknown>;
  actions?: AIAction[];
  suggestedReplies?: string[];
}

export interface AIAction {
  type: 'trade' | 'query' | 'alert' | 'analysis' | 'custom';
  params: Record<string, unknown>;
  confirmationRequired?: boolean;
}

// -----------------------------------------------------------------------------
// Response Types
// -----------------------------------------------------------------------------

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
  meta?: ResponseMeta;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  stack?: string;
}

export interface ResponseMeta {
  requestId?: string;
  timestamp: string;
  version: string;
}

// -----------------------------------------------------------------------------
// Zod Schemas for Validation
// -----------------------------------------------------------------------------

export const PlatformSchema = z.enum(['telegram', 'whatsapp', 'discord']);

export const MessageTypeSchema = z.enum([
  'text',
  'photo',
  'video',
  'document',
  'audio',
  'voice',
  'sticker',
  'location',
  'contact',
  'poll',
]);

export const BotStatusSchema = z.enum(['active', 'inactive', 'maintenance', 'suspended']);

export const CreateApiKeyRequestSchema = z.object({
  telegramId: z.string().min(1),
  signature: z.string().min(1),
  name: z.string().optional(),
  scopes: z.array(z.string()).optional().default(['read', 'write']),
});

export const SendMessageRequestSchema = z.object({
  platform: PlatformSchema,
  botId: z.string().min(1),
  userId: z.string().min(1),
  message: z.string().min(1).max(4096),
  parseMode: z.enum(['markdown', 'html']).optional(),
  replyToMessageId: z.string().optional(),
  keyboard: z.object({
    inline_keyboard: z.array(
      z.array(
        z.object({
          text: z.string(),
          url: z.string().optional(),
          callback_data: z.string().optional(),
        })
      )
    ),
  }).optional(),
});

export const CreateBotRequestSchema = z.object({
  name: z.string().min(2).max(50),
  platform: PlatformSchema,
  token: z.string().min(1),
  config: z.object({
    webhookUrl: z.string().url().optional(),
    webhookSecret: z.string().min(16).optional(),
    maxMessageLength: z.number().int().positive().max(10000).optional(),
    allowedFileTypes: z.array(z.string()).optional(),
    enableCommands: z.boolean().optional(),
    enableAnalytics: z.boolean().optional(),
    customWelcomeMessage: z.string().optional(),
  }).optional(),
});

// -----------------------------------------------------------------------------
// Error Types
// -----------------------------------------------------------------------------

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 500,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('VALIDATION_ERROR', message, 400, details);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication failed') {
    super('AUTHENTICATION_ERROR', message, 401);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string = 'Authorization failed') {
    super('AUTHORIZATION_ERROR', message, 403);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super('NOT_FOUND', `${resource} not found`, 404);
    this.name = 'NotFoundError';
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfter?: number) {
    super('RATE_LIMIT_EXCEEDED', 'Rate limit exceeded', 429, { retryAfter });
    this.name = 'RateLimitError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(service: string) {
    super('SERVICE_UNAVAILABLE', `${service} is currently unavailable`, 503);
    this.name = 'ServiceUnavailableError';
  }
}
