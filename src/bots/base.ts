// =============================================================================
// Lumora Bots - Base Bot Class
// =============================================================================

import { EventEmitter } from 'events';
import { logger, createLogger } from '../utils/logger.js';
import { recordBotMessage, recordBotError } from '../utils/metrics.js';
import type { Platform, MessageType, User, Message, InlineKeyboard } from '../types/index.js';

// -----------------------------------------------------------------------------
// Bot Event Types
// -----------------------------------------------------------------------------

export interface BotMessageEvent {
  platform: Platform;
  botId: string;
  userId: string;
  username?: string;
  messageId: string;
  chatId: string;
  type: MessageType;
  content: string;
  fileId?: string;
  fileName?: string;
  metadata?: Record<string, unknown>;
  timestamp: Date;
}

export interface BotCallbackQueryEvent {
  platform: Platform;
  botId: string;
  userId: string;
  queryId: string;
  data: string;
  messageId?: string;
  chatId?: string;
  timestamp: Date;
}

export interface BotCommandEvent {
  platform: Platform;
  botId: string;
  userId: string;
  username?: string;
  command: string;
  args: string[];
  chatId: string;
  timestamp: Date;
}

// -----------------------------------------------------------------------------
// Message Formatting Options
// -----------------------------------------------------------------------------

export interface SendMessageOptions {
  parseMode?: 'markdown' | 'html' | 'none';
  replyToMessageId?: string;
  disableWebPagePreview?: boolean;
  disableNotification?: boolean;
  keyboard?: InlineKeyboard;
  removeKeyboard?: boolean;
}

// -----------------------------------------------------------------------------
// Base Bot Abstract Class
// -----------------------------------------------------------------------------

export abstract class BaseBot extends EventEmitter {
  protected readonly log;
  protected _isStarted = false;
  protected _isReady = false;

  constructor(
    protected readonly botId: string,
    protected readonly platform: Platform,
    protected readonly token: string
  ) {
    super();
    this.log = createLogger('bot', { platform, botId });
  }

  // -------------------------------------------------------------------------
  // Abstract Methods (must be implemented by subclasses)
  // -------------------------------------------------------------------------

  /**
   * Start the bot
   */
  abstract start(): Promise<void>;

  /**
   * Stop the bot
   */
  abstract stop(): Promise<void>;

  /**
   * Send a text message
   */
  abstract sendMessage(
    chatId: string,
    text: string,
    options?: SendMessageOptions
  ): Promise<string>;

  /**
   * Edit a message
   */
  abstract editMessage(
    chatId: string,
    messageId: string,
    text: string,
    options?: SendMessageOptions
  ): Promise<void>;

  /**
   * Delete a message
   */
  abstract deleteMessage(chatId: string, messageId: string): Promise<void>;

  /**
   * Get user information
   */
  abstract getUserInfo(userId: string): Promise<User | null>;

  // -------------------------------------------------------------------------
  // Optional Overridable Methods
  // -------------------------------------------------------------------------

  /**
   * Send a photo
   */
  async sendPhoto(
    chatId: string,
    photo: string | Buffer,
    caption?: string,
    options?: SendMessageOptions
  ): Promise<string> {
    throw new Error('sendPhoto not implemented for this platform');
  }

  /**
   * Send a document
   */
  async sendDocument(
    chatId: string,
    document: string | Buffer,
    filename?: string,
    caption?: string,
    options?: SendMessageOptions
  ): Promise<string> {
    throw new Error('sendDocument not implemented for this platform');
  }

  /**
   * Answer a callback query
   */
  async answerCallbackQuery(
    queryId: string,
    text?: string,
    showAlert = false
  ): Promise<void> {
    // Default implementation does nothing
  }

  // -------------------------------------------------------------------------
  // Public Properties
  // -------------------------------------------------------------------------

  get isStarted(): boolean {
    return this._isStarted;
  }

  get isReady(): boolean {
    return this._isReady;
  }

  getPlatform(): Platform {
    return this.platform;
  }

  getBotId(): string {
    return this.botId;
  }

  // -------------------------------------------------------------------------
  // Event Emitters (Protected)
  // -------------------------------------------------------------------------

  protected emitMessage(event: BotMessageEvent): void {
    this.log.debug({
      type: 'message_received',
      userId: event.userId,
      messageType: event.type,
      msg: 'Message received from user',
    });

    recordBotMessage(this.platform, this.botId, event.type, false);
    this.emit('message', event);
  }

  protected emitCallbackQuery(event: BotCallbackQueryEvent): void {
    this.log.debug({
      type: 'callback_query',
      userId: event.userId,
      data: event.data,
      msg: 'Callback query received',
    });

    this.emit('callback', event);
  }

  protected emitCommand(event: BotCommandEvent): void {
    this.log.debug({
      type: 'command',
      userId: event.userId,
      command: event.command,
      msg: 'Command received',
    });

    this.emit('command', event);
  }

  // -------------------------------------------------------------------------
  // Error Handling
  // -------------------------------------------------------------------------

  protected handleError(error: unknown, context: string): void {
    const errorMsg = error instanceof Error ? error.message : String(error);

    this.log.error({
      type: 'bot_error',
      context,
      err: error,
      msg: `Bot error in ${context}`,
    });

    recordBotError(this.platform, this.botId, context);

    this.emit('error', { error, context });
  }

  // -------------------------------------------------------------------------
  // Utility Methods
  // -------------------------------------------------------------------------

  /**
   * Convert platform-specific message type to common MessageType
   */
  protected getMessageType(type: string): MessageType {
    const typeMap: Record<string, MessageType> = {
      text: MessageType.TEXT,
      photo: MessageType.PHOTO,
      video: MessageType.VIDEO,
      document: MessageType.DOCUMENT,
      audio: MessageType.AUDIO,
      voice: MessageType.VOICE,
      sticker: MessageType.STICKER,
      location: MessageType.LOCATION,
      contact: MessageType.CONTACT,
      poll: MessageType.POLL,
    };

    return typeMap[type] || MessageType.TEXT;
  }

  /**
   * Extract command and args from message text
   */
  protected parseCommand(text: string): { command: string; args: string[] } | null {
    const trimmed = text.trim();

    if (!trimmed.startsWith('/')) {
      return null;
    }

    const parts = trimmed.substring(1).split(/\s+/);
    const command = parts[0]?.split('@')[0] || '';

    if (!command) {
      return null;
    }

    return {
      command,
      args: parts.slice(1),
    };
  }

  /**
   * Sanitize message content for logging
   */
  protected sanitizeContent(content: string): string {
    const maxLength = 100;
    if (content.length <= maxLength) {
      return content;
    }
    return content.substring(0, maxLength) + '...';
  }

  // -------------------------------------------------------------------------
  // Health Check
  // -------------------------------------------------------------------------

  abstract healthCheck(): Promise<{ healthy: boolean; details?: Record<string, unknown> }>;
}
