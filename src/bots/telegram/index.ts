// =============================================================================
// Lumora Bots - Telegram Bot Implementation
// =============================================================================

import { Telegraf, Context, type Middleware } from 'telegraf';
import type { Update, Message as TelegrafMessage } from 'telegraf/types';
import { BaseBot, type BotMessageEvent, type BotCallbackQueryEvent, type BotCommandEvent, type SendMessageOptions } from '../base.js';
import { logger } from '../../utils/logger.js';
import { config } from '../../config/index.js';
import type { Platform, User, MessageType } from '../../types/index.js';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

interface TelegramContext extends Context {
  match?: RegExpMatchArray;
}

// -----------------------------------------------------------------------------
// Telegram Bot Class
// -----------------------------------------------------------------------------

export class TelegramBot extends BaseBot {
  private bot: Telegraf | null = null;

  constructor(botId: string, token: string) {
    super(botId, 'telegram' as Platform, token);
  }

  // -------------------------------------------------------------------------
  // Lifecycle Methods
  // -------------------------------------------------------------------------

  async start(): Promise<void> {
    if (this._isStarted) {
      this.log.warn('Telegram bot already started');
      return;
    }

    try {
      this.bot = new Telegraf(this.token, {
        handlerTimeout: config.get('message').processingTimeoutMs,
      });

      // Set up middleware and handlers
      this.setupHandlers();

      // Start the bot (polling or webhook)
      const telegramConfig = config.get('telegram');

      if (telegramConfig.webhookEnabled && telegramConfig.webhookUrl) {
        await this.bot.launch({
          webhook: {
            domain: telegramConfig.webhookUrl,
            hookPath: `/webhooks/telegram/${this.botId}`,
            secretToken: telegramConfig.webhookSecret,
          },
        });
        this.log.info(`Telegram bot started with webhook at ${telegramConfig.webhookUrl}`);
      } else {
        await this.bot.launch();
        this.log.info('Telegram bot started with polling');
      }

      this._isStarted = true;
      this._isReady = true;

      // Enable graceful shutdown
      this.setupGracefulShutdown();
    } catch (error) {
      this.handleError(error, 'start');
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this._isStarted || !this.bot) {
      return;
    }

    try {
      this.bot.stop();
      this._isStarted = false;
      this._isReady = false;
      this.log.info('Telegram bot stopped');
    } catch (error) {
      this.handleError(error, 'stop');
    }
  }

  // -------------------------------------------------------------------------
  // Handler Setup
  // -------------------------------------------------------------------------

  private setupHandlers(): void {
    if (!this.bot) return;

    // Message handler
    this.bot.on('message', async (ctx) => this.handleMessage(ctx));

    // Callback query handler
    this.bot.on('callback_query', async (ctx) => this.handleCallbackQuery(ctx));

    // Command handler
    this.bot.command('start', async (ctx) => this.handleCommand(ctx, 'start'));
    this.bot.command('help', async (ctx) => this.handleCommand(ctx, 'help'));
    this.bot.command('status', async (ctx) => this.handleCommand(ctx, 'status'));
    this.bot.command('portfolio', async (ctx) => this.handleCommand(ctx, 'portfolio'));
    this.bot.command('alerts', async (ctx) => this.handleCommand(ctx, 'alerts'));
    this.bot.command('settings', async (ctx) => this.handleCommand(ctx, 'settings'));

    // Error handler
    this.bot.catch((err, ctx) => {
      this.handleError(err, 'message_handler');
    });
  }

  private async handleMessage(ctx: TelegramContext): Promise<void> {
    try {
      const message = ctx.message;
      const from = message.from;

      if (!from) {
        this.log.warn('Received message without sender info');
        return;
      }

      const chatId = ctx.chat?.id.toString();
      const userId = from.id.toString();

      if (!chatId) {
        this.log.warn('Received message without chat info');
        return;
      }

      // Parse message content
      const messageType = this.parseMessageFromTelegraf(message);
      const content = this.extractContent(message);

      // Check for commands first
      if (messageType === MessageType.TEXT) {
        const parsed = this.parseCommand(content);
        if (parsed) {
          await this.handleCommand(ctx, parsed.command, parsed.args);
          return;
        }
      }

      // Emit message event
      this.emitMessage({
        platform: 'telegram' as Platform,
        botId: this.botId,
        userId,
        username: from.username,
        messageId: message.message_id.toString(),
        chatId,
        type: messageType,
        content,
        metadata: {
          raw: message,
          from: {
            id: from.id,
            username: from.username,
            firstName: from.first_name,
            lastName: from.last_name,
            languageCode: from.language_code,
          },
        },
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_message');
    }
  }

  private async handleCallbackQuery(ctx: TelegramContext): Promise<void> {
    try {
      const callbackQuery = ctx.callbackQuery;
      const from = callbackQuery.from;

      if (!callbackQuery.data) {
        return;
      }

      // Acknowledge the callback
      await ctx.answerCbQuery();

      const userId = from.id.toString();

      this.emitCallbackQuery({
        platform: 'telegram' as Platform,
        botId: this.botId,
        userId,
        queryId: callbackQuery.id.toString(),
        data: callbackQuery.data,
        messageId: callbackQuery.message?.message_id.toString(),
        chatId: callbackQuery.message?.chat.id.toString(),
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_callback_query');
    }
  }

  private async handleCommand(
    ctx: TelegramContext,
    command: string,
    args: string[] = []
  ): Promise<void> {
    try {
      const from = ctx.message?.from || ctx.callbackQuery?.from;

      if (!from) {
        return;
      }

      const chatId = ctx.chat?.id.toString();
      const userId = from.id.toString();

      if (!chatId) {
        return;
      }

      this.emitCommand({
        platform: 'telegram' as Platform,
        botId: this.botId,
        userId,
        username: from.username,
        command,
        args,
        chatId,
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_command');
    }
  }

  // -------------------------------------------------------------------------
  // Message Methods
  // -------------------------------------------------------------------------

  async sendMessage(
    chatId: string,
    text: string,
    options: SendMessageOptions = {}
  ): Promise<string> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      const messageOptions: Record<string, unknown> = {
        parse_mode: options.parseMode === 'markdown' ? 'Markdown' : options.parseMode === 'html' ? 'HTML' : undefined,
        disable_web_page_preview: options.disableWebPagePreview,
        disable_notification: options.disableNotification,
      };

      if (options.replyToMessageId) {
        messageOptions.reply_to_message_id = parseInt(options.replyToMessageId, 10);
      }

      if (options.keyboard) {
        messageOptions.reply_markup = {
          inline_keyboard: options.keyboard.inline_keyboard,
        };
      }

      if (options.removeKeyboard) {
        messageOptions.reply_markup = {
          remove_keyboard: true,
        };
      }

      const result = await this.bot.telegram.sendMessage(chatId, text, messageOptions);

      this.log.debug({
        type: 'message_sent',
        chatId,
        length: text.length,
        msg: 'Message sent successfully',
      });

      recordBotMessage(this.platform, this.botId, 'text', true);

      return result.message_id.toString();
    } catch (error) {
      this.handleError(error, 'send_message');
      throw error;
    }
  }

  async editMessage(
    chatId: string,
    messageId: string,
    text: string,
    options: SendMessageOptions = {}
  ): Promise<void> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      const editOptions: Record<string, unknown> = {
        parse_mode: options.parseMode === 'markdown' ? 'Markdown' : options.parseMode === 'html' ? 'HTML' : undefined,
      };

      if (options.keyboard) {
        editOptions.reply_markup = {
          inline_keyboard: options.keyboard.inline_keyboard,
        };
      }

      await this.bot.telegram.editMessageText(
        chatId,
        parseInt(messageId, 10),
        undefined,
        text,
        editOptions
      );

      this.log.debug({
        type: 'message_edited',
        chatId,
        messageId,
        msg: 'Message edited successfully',
      });
    } catch (error) {
      this.handleError(error, 'edit_message');
      throw error;
    }
  }

  async deleteMessage(chatId: string, messageId: string): Promise<void> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      await this.bot.telegram.deleteMessage(chatId, parseInt(messageId, 10));

      this.log.debug({
        type: 'message_deleted',
        chatId,
        messageId,
        msg: 'Message deleted successfully',
      });
    } catch (error) {
      this.handleError(error, 'delete_message');
      throw error;
    }
  }

  async sendPhoto(
    chatId: string,
    photo: string | Buffer,
    caption?: string,
    options?: SendMessageOptions
  ): Promise<string> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      const photoOptions: Record<string, unknown> = {
        caption,
        parse_mode: options?.parseMode === 'markdown' ? 'Markdown' : options?.parseMode === 'html' ? 'HTML' : undefined,
      };

      const result = await this.bot.telegram.sendPhoto(chatId, photo, photoOptions);

      recordBotMessage(this.platform, this.botId, 'photo', true);

      return result.message_id.toString();
    } catch (error) {
      this.handleError(error, 'send_photo');
      throw error;
    }
  }

  async sendDocument(
    chatId: string,
    document: string | Buffer,
    filename?: string,
    caption?: string,
    options?: SendMessageOptions
  ): Promise<string> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      const docOptions: Record<string, unknown> = {
        caption,
        filename,
      };

      const result = await this.bot.telegram.sendDocument(chatId, document, docOptions);

      recordBotMessage(this.platform, this.botId, 'document', true);

      return result.message_id.toString();
    } catch (error) {
      this.handleError(error, 'send_document');
      throw error;
    }
  }

  async answerCallbackQuery(
    queryId: string,
    text?: string,
    showAlert = false
  ): Promise<void> {
    if (!this.bot) {
      throw new Error('Bot not started');
    }

    try {
      await this.bot.telegram.answerCbQuery(queryId, text, showAlert);
    } catch (error) {
      this.handleError(error, 'answer_callback_query');
    }
  }

  // -------------------------------------------------------------------------
  // User Methods
  // -------------------------------------------------------------------------

  async getUserInfo(userId: string): Promise<User | null> {
    if (!this.bot) {
      return null;
    }

    try {
      const chat = await this.bot.telegram.getChat(userId);

      return {
        id: userId,
        platform: 'telegram' as Platform,
        platformUserId: userId,
        username: (chat as unknown as { username?: string }).username,
        firstName: (chat as unknown as { first_name?: string }).first_name,
        lastName: (chat as unknown as { last_name?: string }).last_name,
        languageCode: (chat as unknown as { language_code?: string }).language_code,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    } catch (error) {
      this.handleError(error, 'get_user_info');
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Utility Methods
  // -------------------------------------------------------------------------

  private parseMessageFromTelegraf(message: TelegrafMessage): MessageType {
    if ('text' in message) return MessageType.TEXT;
    if ('photo' in message) return MessageType.PHOTO;
    if ('video' in message) return MessageType.VIDEO;
    if ('document' in message) return MessageType.DOCUMENT;
    if ('audio' in message) return MessageType.AUDIO;
    if ('voice' in message) return MessageType.VOICE;
    if ('sticker' in message) return MessageType.STICKER;
    if ('location' in message) return MessageType.LOCATION;
    if ('contact' in message) return MessageType.CONTACT;
    if ('poll' in message) return MessageType.POLL;
    return MessageType.TEXT;
  }

  private extractContent(message: TelegrafMessage): string {
    if ('text' in message && message.text) return message.text;
    if ('caption' in message && message.caption) return message.caption;
    if ('photo' in message) return '[Photo]';
    if ('video' in message) return '[Video]';
    if ('document' in message) return `[Document: ${(message.document as unknown as { file_name?: string })?.file_name || 'file'}]`;
    if ('audio' in message) return '[Audio]';
    if ('voice' in message) return '[Voice]';
    if ('sticker' in message) return '[Sticker]';
    if ('location' in message) return `[Location: ${message.location.latitude}, ${message.location.longitude}]`;
    if ('contact' in message) return `[Contact: ${message.contact.phone_number}]`;
    if ('poll' in message) return `[Poll: ${(message.poll as unknown as { question?: string })?.question}]`;
    return '[Unsupported message type]';
  }

  // -------------------------------------------------------------------------
  // Health Check
  // -------------------------------------------------------------------------

  async healthCheck(): Promise<{ healthy: boolean; details?: Record<string, unknown> }> {
    try {
      if (!this.bot) {
        return { healthy: false, details: { reason: 'Bot not initialized' } };
      }

      await this.bot.telegram.getMe();

      return {
        healthy: true,
        details: {
          isStarted: this._isStarted,
          isReady: this._isReady,
        },
      };
    } catch (error) {
      return {
        healthy: false,
        details: {
          error: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  // -------------------------------------------------------------------------
  // Graceful Shutdown
  // -------------------------------------------------------------------------

  private setupGracefulShutdown(): void {
    const shutdown = async (signal: string) => {
      this.log.info(`Received ${signal}, shutting down gracefully...`);
      await this.stop();
      process.exit(0);
    };

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  }
}
