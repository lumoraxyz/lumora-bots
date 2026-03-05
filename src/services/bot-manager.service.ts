// =============================================================================
// Lumora Bots - Bot Manager Service
// =============================================================================

import { TelegramBot } from '../bots/telegram/index.js';
import { WhatsAppBot } from '../bots/whatsapp/index.js';
import { DiscordBot } from '../bots/discord/index.js';
import type { BaseBot } from '../bots/base.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { Errors } from '../utils/errors.js';
import type { Platform } from '../types/index.js';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

interface BotInstance {
  bot: BaseBot;
  started: boolean;
  createdAt: Date;
}

// -----------------------------------------------------------------------------
// Bot Manager Service
// -----------------------------------------------------------------------------

class BotManagerService {
  private bots = new Map<string, BotInstance>();

  /**
   * Create a new bot instance
   */
  createBot(
    platform: Platform,
    botId: string,
    token: string,
    config?: Record<string, unknown>
  ): BaseBot {
    // Check if bot already exists
    if (this.bots.has(botId)) {
      throw Errors.validation('Bot already exists', { botId });
    }

    let bot: BaseBot;

    switch (platform) {
      case 'telegram':
        bot = new TelegramBot(botId, token);
        break;

      case 'whatsapp':
        const phoneNumberId = (config as { phoneNumberId?: string })?.phoneNumberId || '';
        bot = new WhatsAppBot(botId, phoneNumberId, token);
        break;

      case 'discord':
        bot = new DiscordBot(botId, token);
        break;

      default:
        throw Errors.validation('Unsupported platform', { platform });
    }

    // Set up event handlers
    this.setupBotEventHandlers(bot, platform, botId);

    // Store bot instance
    this.bots.set(botId, {
      bot,
      started: false,
      createdAt: new Date(),
    });

    logger.info({
      platform,
      botId,
      msg: 'Bot instance created',
    });

    return bot;
  }

  /**
   * Get a bot instance by ID
   */
  getBot(botId: string): BaseBot | undefined {
    return this.bots.get(botId)?.bot;
  }

  /**
   * Get all bots
   */
  getAllBots(): Array<{ botId: string; platform: Platform; started: boolean }> {
    return Array.from(this.bots.entries()).map(([botId, instance]) => ({
      botId,
      platform: instance.bot.getPlatform(),
      started: instance.started,
    }));
  }

  /**
   * Start a bot
   */
  async startBot(botId: string): Promise<void> {
    const instance = this.bots.get(botId);

    if (!instance) {
      throw Errors.notFound('Bot');
    }

    if (instance.started) {
      return;
    }

    await instance.bot.start();
    instance.started = true;

    logger.info({ botId, msg: 'Bot started' });
  }

  /**
   * Stop a bot
   */
  async stopBot(botId: string): Promise<void> {
    const instance = this.bots.get(botId);

    if (!instance) {
      throw Errors.notFound('Bot');
    }

    if (!instance.started) {
      return;
    }

    await instance.bot.stop();
    instance.started = false;

    logger.info({ botId, msg: 'Bot stopped' });
  }

  /**
   * Remove a bot
   */
  async removeBot(botId: string): Promise<void> {
    const instance = this.bots.get(botId);

    if (!instance) {
      throw Errors.notFound('Bot');
    }

    if (instance.started) {
      await instance.bot.stop();
    }

    this.bots.delete(botId);

    logger.info({ botId, msg: 'Bot removed' });
  }

  /**
   * Initialize platform bots from config
   */
  async initializePlatformBots(): Promise<void> {
    const telegramConfig = config.get('telegram');
    const whatsappConfig = config.get('whatsapp');
    const discordConfig = config.get('discord');

    // Initialize Telegram
    if (telegramConfig.enabled && telegramConfig.botToken) {
      try {
        const telegramBot = this.createBot('telegram' as Platform, 'telegram-main', telegramConfig.botToken);
        await this.startBot('telegram-main');
      } catch (error) {
        logger.error({ err: error, msg: 'Failed to initialize Telegram bot' });
      }
    }

    // Initialize WhatsApp
    if (whatsappConfig.enabled && whatsappConfig.accessToken) {
      try {
        const whatsappBot = this.createBot('whatsapp' as Platform, 'whatsapp-main', whatsappConfig.accessToken, {
          phoneNumberId: whatsappConfig.phoneNumberId,
        });
        await this.startBot('whatsapp-main');
      } catch (error) {
        logger.error({ err: error, msg: 'Failed to initialize WhatsApp bot' });
      }
    }

    // Initialize Discord
    if (discordConfig.enabled && discordConfig.botToken) {
      try {
        const discordBot = this.createBot('discord' as Platform, 'discord-main', discordConfig.botToken);
        await this.startBot('discord-main');
      } catch (error) {
        logger.error({ err: error, msg: 'Failed to initialize Discord bot' });
      }
    }

    logger.info({
      count: this.bots.size,
      msg: 'Platform bots initialized',
    });
  }

  /**
   * Stop all bots
   */
  async stopAllBots(): Promise<void> {
    const stopPromises = Array.from(this.bots.entries()).map(async ([botId, instance]) => {
      if (instance.started) {
        try {
          await instance.bot.stop();
          instance.started = false;
        } catch (error) {
          logger.error({ err: error, botId, msg: 'Failed to stop bot' });
        }
      }
    });

    await Promise.all(stopPromises);

    logger.info({ msg: 'All bots stopped' });
  }

  /**
   * Get health status of all bots
   */
  async getBotsHealth(): Promise<
    Array<{
      botId: string;
      platform: Platform;
      healthy: boolean;
      details?: Record<string, unknown>;
    }>
  > {
    const healthChecks = Array.from(this.bots.entries()).map(async ([botId, instance]) => {
      const health = await instance.bot.healthCheck();
      return {
        botId,
        platform: instance.bot.getPlatform(),
        ...health,
      };
    });

    return await Promise.all(healthChecks);
  }

  // -------------------------------------------------------------------------
  // Event Handlers
  // -------------------------------------------------------------------------

  private setupBotEventHandlers(bot: BaseBot, platform: Platform, botId: string): void {
    bot.on('message', async (event) => {
      logger.debug({
        platform,
        botId,
        userId: event.userId,
        msg: 'Bot message received',
      });

      // Process message through AI engine
      // This will be handled by the message processor service
      bot.emit('process', event);
    });

    bot.on('callback', async (event) => {
      logger.debug({
        platform,
        botId,
        userId: event.userId,
        data: event.data,
        msg: 'Bot callback received',
      });

      // Handle callback query
      bot.emit('process-callback', event);
    });

    bot.on('command', async (event) => {
      logger.debug({
        platform,
        botId,
        userId: event.userId,
        command: event.command,
        msg: 'Bot command received',
      });

      // Handle command
      bot.emit('process-command', event);
    });

    bot.on('error', (event) => {
      logger.error({
        platform,
        botId,
        error: event.error,
        context: event.context,
        msg: 'Bot error',
      });
    });
  }
}

// -----------------------------------------------------------------------------
// Export Singleton
// ----------------------------------------------------------------------------

export const botManagerService = new BotManagerService();
