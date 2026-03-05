// =============================================================================
// Lumora Bots - Discord Bot Implementation
// =============================================================================

import {
  Client,
  GatewayIntentBits,
  type Message,
  type User as DiscordUser,
  type TextChannel,
  type DMChannel,
  type NewsChannel,
  type Interaction,
  ButtonStyle,
  ComponentType,
} from 'discord.js';
import { BaseBot, type BotMessageEvent, type BotCallbackQueryEvent, type SendMessageOptions } from '../base.js';
import { logger } from '../../utils/logger.js';
import type { Platform, User, MessageType } from '../../types/index.js';

// -----------------------------------------------------------------------------
// Discord Bot Class
// -----------------------------------------------------------------------------

export class DiscordBot extends BaseBot {
  private client: Client | null = null;

  constructor(botId: string, token: string) {
    super(botId, 'discord' as Platform, token);
  }

  // -------------------------------------------------------------------------
  // Lifecycle Methods
  // -------------------------------------------------------------------------

  async start(): Promise<void> {
    if (this._isStarted) {
      this.log.warn('Discord bot already started');
      return;
    }

    try {
      this.client = new Client({
        intents: [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.DirectMessages,
          GatewayIntentBits.MessageContent,
        ],
      });

      // Set up handlers
      this.setupHandlers();

      // Login
      await this.client.login(this.token);

      this._isStarted = true;

      // Wait for ready
      await new Promise<void>((resolve) => {
        this.client!.once('ready', () => {
          this._isReady = true;
          this.log.info(`Discord bot logged in as ${this.client!.user?.tag}`);
          resolve();
        });
      });
    } catch (error) {
      this.handleError(error, 'start');
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this._isStarted || !this.client) {
      return;
    }

    try {
      await this.client.destroy();
      this._isStarted = false;
      this._isReady = false;
      this.log.info('Discord bot stopped');
    } catch (error) {
      this.handleError(error, 'stop');
    }
  }

  // -------------------------------------------------------------------------
  // Handler Setup
  // -------------------------------------------------------------------------

  private setupHandlers(): void {
    if (!this.client) return;

    // Message handler
    this.client.on('messageCreate', async (message) => {
      // Ignore bot messages
      if (message.author.bot) return;

      await this.handleMessage(message);
    });

    // Interaction handler (buttons, selects, etc.)
    this.client.on('interactionCreate', async (interaction) => {
      if (interaction.isButton()) {
        await this.handleButtonInteraction(interaction);
      } else if (interaction.isChatInputCommand()) {
        await this.handleSlashCommand(interaction);
      }
    });

    // Error handler
    this.client.on('error', (error) => {
      this.handleError(error, 'discord_client');
    });
  }

  private async handleMessage(message: Message): Promise<void> {
    try {
      const userId = message.author.id;
      const channelId = message.channelId;
      const guildId = message.guildId;

      // Check for commands (Discord uses / commands, but also supports ! prefix)
      const content = message.content.trim();
      if (content.startsWith('!')) {
        const parts = content.substring(1).split(/\s+/);
        const command = parts[0] || '';
        const args = parts.slice(1);

        this.emitCommand({
          platform: 'discord' as Platform,
          botId: this.botId,
          userId,
          username: message.author.username,
          command,
          args,
          chatId: channelId,
          timestamp: new Date(),
        });
        return;
      }

      const messageType = this.parseDiscordMessageType(message);
      const content = this.extractDiscordContent(message);

      this.emitMessage({
        platform: 'discord' as Platform,
        botId: this.botId,
        userId,
        username: message.author.username,
        messageId: message.id,
        chatId: channelId,
        type: messageType,
        content,
        metadata: {
          raw: message,
          guildId,
          isDM: !message.guild,
        },
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_message');
    }
  }

  private async handleButtonInteraction(interaction: {
    user: DiscordUser;
    id: string;
    message: Message | null;
    channel: TextChannel | DMChannel | NewsChannel;
    reply: (options: { content?: string; ephemeral?: boolean }) => Promise<unknown>;
  }): Promise<void> {
    try {
      const userId = interaction.user.id;
      const chatId = interaction.channelId;

      // Acknowledge the interaction
      await interaction.reply({ ephemeral: true });

      this.emitCallbackQuery({
        platform: 'discord' as Platform,
        botId: this.botId,
        userId,
        queryId: interaction.id,
        data: interaction.customId,
        messageId: interaction.message?.id,
        chatId,
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_button_interaction');
    }
  }

  private async handleSlashCommand(interaction: {
    user: DiscordUser;
    id: string;
    commandName: string;
    channelId: string;
  }): Promise<void> {
    try {
      const userId = interaction.user.id;

      this.emitCommand({
        platform: 'discord' as Platform,
        botId: this.botId,
        userId,
        username: interaction.user.username,
        command: interaction.commandName,
        args: [],
        chatId: interaction.channelId,
        timestamp: new Date(),
      });
    } catch (error) {
      this.handleError(error, 'handle_slash_command');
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
    if (!this.client) {
      throw new Error('Bot not started');
    }

    try {
      const channel = await this.client.channels.fetch(chatId);

      if (!channel || !('send' in channel)) {
        throw new Error('Channel not found or cannot send messages');
      }

      const sendOptions: Record<string, unknown> = {};

      if (options.keyboard && options.keyboard.inline_keyboard) {
        // Convert Telegram inline keyboard to Discord buttons
        const components = this.convertKeyboardToDiscord(options.keyboard);

        if (components.length > 0) {
          sendOptions.components = components;
        }
      }

      const message = await channel.send({
        content: text,
        ...sendOptions,
      });

      recordBotMessage(this.platform, this.botId, 'text', true);

      return message.id;
    } catch (error) {
      this.handleError(error, 'send_message');
      throw error;
    }
  }

  async editMessage(
    chatId: string,
    messageId: string,
    text: string,
    options?: SendMessageOptions
  ): Promise<void> {
    if (!this.client) {
      throw new Error('Bot not started');
    }

    try {
      const channel = await this.client.channels.fetch(chatId);

      if (!channel || !('messages' in channel)) {
        throw new Error('Channel not found or cannot fetch messages');
      }

      const message = await channel.messages.fetch(messageId);

      const editOptions: Record<string, unknown> = {
        content: text,
      };

      if (options?.keyboard) {
        const components = this.convertKeyboardToDiscord(options.keyboard);

        if (components.length > 0) {
          editOptions.components = components;
        }
      }

      await message.edit(editOptions);

      this.log.debug({
        type: 'message_edited',
        chatId,
        messageId,
        msg: 'Discord message edited',
      });
    } catch (error) {
      this.handleError(error, 'edit_message');
      throw error;
    }
  }

  async deleteMessage(chatId: string, messageId: string): Promise<void> {
    if (!this.client) {
      throw new Error('Bot not started');
    }

    try {
      const channel = await this.client.channels.fetch(chatId);

      if (!channel || !('messages' in channel)) {
        throw new Error('Channel not found or cannot fetch messages');
      }

      const message = await channel.messages.fetch(messageId);
      await message.delete();

      this.log.debug({
        type: 'message_deleted',
        chatId,
        messageId,
        msg: 'Discord message deleted',
      });
    } catch (error) {
      this.handleError(error, 'delete_message');
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // User Methods
  // -------------------------------------------------------------------------

  async getUserInfo(userId: string): Promise<User | null> {
    if (!this.client) {
      return null;
    }

    try {
      const user = await this.client.users.fetch(userId);

      return {
        id: userId,
        platform: 'discord' as Platform,
        platformUserId: userId,
        username: user.username,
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

  private parseDiscordMessageType(message: Message): MessageType {
    if (message.content) return MessageType.TEXT;
    if (message.attachments.size > 0) {
      const attachment = message.attachments.first();
      if (attachment?.contentType?.startsWith('image/')) return MessageType.PHOTO;
      if (attachment?.contentType?.startsWith('video/')) return MessageType.VIDEO;
      return MessageType.DOCUMENT;
    }
    return MessageType.TEXT;
  }

  private extractDiscordContent(message: Message): string {
    if (message.content) {
      return message.content;
    }

    if (message.attachments.size > 0) {
      const attachment = message.attachments.first();
      return `[Attachment: ${attachment?.name || 'file'}]`;
    }

    return '[Empty message]';
  }

  private convertKeyboardToDiscord(keyboard: {
    inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>>;
  }): unknown[] {
    const actionRows: unknown[] = [];

    for (const row of keyboard.inline_keyboard) {
      const buttons: unknown[] = [];

      for (const button of row) {
        const discordButton: Record<string, unknown> = {
          type: ComponentType.Button,
          label: button.text,
          style: ButtonStyle.Primary,
        };

        if (button.url) {
          discordButton.style = ButtonStyle.Link;
          discordButton.url = button.url;
        } else if (button.callback_data) {
          discordButton.custom_id = button.callback_data;
        }

        buttons.push(discordButton);
      }

      if (buttons.length > 0) {
        actionRows.push({
          type: ComponentType.ActionRow,
          components: buttons.slice(0, 5), // Discord max 5 buttons per row
        });
      }
    }

    return actionRows.slice(0, 5); // Discord max 5 action rows
  }

  // -------------------------------------------------------------------------
  // Health Check
  // -------------------------------------------------------------------------

  async healthCheck(): Promise<{ healthy: boolean; details?: Record<string, unknown> }> {
    try {
      if (!this.client) {
        return { healthy: false, details: { reason: 'Bot not initialized' } };
      }

      const isReady = this.client.isReady();

      return {
        healthy: isReady && this._isStarted,
        details: {
          isStarted: this._isStarted,
          isReady: this._isReady,
          guilds: this.client.guilds.cache.size,
          username: this.client.user?.tag,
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
}
