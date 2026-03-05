// =============================================================================
// Lumora Bots - Webhook Routes
// =============================================================================

import type { FastifyInstance } from 'fastify';
import { config } from '../../config/index.js';
import { botManagerService } from '../../services/bot-manager.service.js';
import { Errors } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import type { Platform, MessageType } from '../../types/index.js';

// -----------------------------------------------------------------------------
// Helper Functions
// -----------------------------------------------------------------------------

function extractMessageType(message: Record<string, unknown>): MessageType {
  if ('text' in message && typeof message.text === 'string') return MessageType.TEXT;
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

function extractMessageContent(message: Record<string, unknown>): string {
  if ('text' in message && typeof message.text === 'string') return message.text;
  if ('caption' in message && typeof message.caption === 'string') return message.caption;
  if ('photo' in message) return '[Photo]';
  if ('video' in message) return '[Video]';
  if ('document' in message) return `[Document: ${(message.document as Record<string, unknown>)?.file_name || 'file'}]`;
  if ('audio' in message) return '[Audio]';
  if ('voice' in message) return '[Voice]';
  if ('sticker' in message) return '[Sticker]';
  if ('location' in message) {
    const loc = message.location as { latitude: number; longitude: number } | undefined;
    return `[Location: ${loc?.latitude}, ${loc?.longitude}]`;
  }
  if ('contact' in message) return '[Contact]';
  if ('poll' in message) return `[Poll: ${(message.poll as Record<string, unknown>)?.question || 'poll'}]`;
  return '[Unsupported message type]';
}

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------

export async function webhookRoutes(fastify: FastifyInstance): Promise<void> {
  const telegramConfig = config.get('telegram');
  const whatsappConfig = config.get('whatsapp');

  // -----------------------------------------------------------------------------
  // Telegram Webhook
  // -----------------------------------------------------------------------------

  fastify.post('/webhooks/telegram/:botId?', async (request, reply) => {
    const { botId = 'telegram-main' } = request.params as { botId?: string };
    const body = request.body as Record<string, unknown>;

    // Verify webhook secret if configured
    const signature = request.headers['x-telegram-bot-api-secret-token'] as string;

    if (
      telegramConfig.webhookSecret &&
      signature !== telegramConfig.webhookSecret
    ) {
      logger.warn({ msg: 'Invalid Telegram webhook signature' });
      throw Errors.authentication('Invalid webhook signature');
    }

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      logger.warn({ botId, msg: 'Telegram bot not found for webhook' });
      return { ok: true }; // Return 200 to prevent retries
    }

    // Process the update
    try {
      // Handle message
      if ('message' in body) {
        const message = body.message as Record<string, unknown>;
        const from = message.from as Record<string, unknown> | undefined;
        const chat = message.chat as Record<string, unknown> | undefined;

        if (!from || !chat) {
          return { ok: true };
        }

        const userId = String(from.id);
        const chatId = String(chat.id);
        const messageId = String(message.message_id);

        // Check for commands
        if ('text' in message && typeof message.text === 'string') {
          const text = message.text;
          if (text.startsWith('/')) {
            const parts = text.substring(1).split(/\s+/);
            const command = parts[0] || '';
            const args = parts.slice(1);

            bot.emit('command', {
              platform: 'telegram' as Platform,
              botId,
              userId,
              username: typeof from.username === 'string' ? from.username : undefined,
              command,
              args,
              chatId,
              timestamp: new Date(),
            });
            return { ok: true };
          }
        }

        // Emit message event
        bot.emit('message', {
          platform: 'telegram' as Platform,
          botId,
          userId,
          username: typeof from.username === 'string' ? from.username : undefined,
          messageId,
          chatId,
          type: extractMessageType(message),
          content: extractMessageContent(message),
          metadata: { raw: message },
          timestamp: new Date(),
        });
      }

      // Handle callback query
      if ('callback_query' in body) {
        const callbackQuery = body.callback_query as Record<string, unknown>;
        const from = callbackQuery.from as Record<string, unknown>;
        const message = callbackQuery.message as Record<string, unknown> | undefined;

        bot.emit('callback', {
          platform: 'telegram' as Platform,
          botId,
          userId: String(from.id),
          queryId: String(callbackQuery.id),
          data: String(callbackQuery.data || ''),
          messageId: message ? String(message.message_id) : undefined,
          chatId: message ? String((message.chat as Record<string, unknown>).id) : undefined,
          timestamp: new Date(),
        });
      }

      // Handle inline query
      if ('inline_query' in body) {
        const inlineQuery = body.inline_query as Record<string, unknown>;
        const from = inlineQuery.from as Record<string, unknown>;

        bot.emit('inline-query', {
          platform: 'telegram' as Platform,
          botId,
          userId: String(from.id),
          queryId: String(inlineQuery.id),
          query: String(inlineQuery.query || ''),
          timestamp: new Date(),
        });
      }
    } catch (error) {
      logger.error({ err: error, msg: 'Error processing Telegram webhook' });
    }

    return { ok: true };
  });

  // -----------------------------------------------------------------------------
  // WhatsApp Webhook
  // -----------------------------------------------------------------------------

  fastify.get('/webhooks/whatsapp', async (request, reply) => {
    const query = request.query as {
      'hub.mode': string;
      'hub.verify_token': string;
      'hub.challenge': string;
    };

    if (
      query['hub.mode'] === 'subscribe' &&
      query['hub.verify_token'] === whatsappConfig.webhookVerifyToken
    ) {
      logger.info('WhatsApp webhook verified');
      return reply.status(200).type('text/plain').send(query['hub.challenge']);
    }

    throw Errors.authentication('Invalid webhook verification');
  });

  fastify.post('/webhooks/whatsapp', async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    const bot = botManagerService.getBot('whatsapp-main');

    if (!bot) {
      logger.warn({ msg: 'WhatsApp bot not found for webhook' });
      return { status: 'ok' };
    }

    try {
      const entry = body.entry as Array<{
        id: string;
        changes: Array<{
          value: Record<string, unknown>;
          field: string;
        }>;
      }> | undefined;

      if (!entry || entry.length === 0) {
        return { status: 'ok' };
      }

      for (const e of entry) {
        const changes = e.changes;
        if (!changes) continue;

        for (const change of changes) {
          if (change.field === 'messages') {
            const value = change.value;
            const messages = value.messages as Array<{
              from: string;
              id: string;
              timestamp: string;
              type: string;
              text?: { body: string };
              image?: { caption?: string };
              video?: { caption?: string };
              document?: { caption?: string; filename?: string };
              audio?: Record<string, unknown>;
              voice?: Record<string, unknown>;
              location?: { latitude: number; longitude: number };
              contacts?: Array<Record<string, unknown>>;
            }> | undefined;

            if (!messages || messages.length === 0) continue;

            for (const message of messages) {
              const messageType = message.type === 'text' ? MessageType.TEXT :
                message.type === 'image' ? MessageType.PHOTO :
                message.type === 'video' ? MessageType.VIDEO :
                message.type === 'document' ? MessageType.DOCUMENT :
                message.type === 'audio' ? MessageType.AUDIO :
                message.type === 'voice' ? MessageType.VOICE :
                message.type === 'location' ? MessageType.LOCATION :
                message.type === 'contacts' ? MessageType.CONTACT :
                MessageType.TEXT;

              const content = message.text?.body ||
                message.image?.caption || '[Image]' ||
                message.video?.caption || '[Video]' ||
                message.document?.caption || `[Document: ${message.document.filename || 'file'}]` ||
                message.audio ? '[Audio]' :
                message.voice ? '[Voice]' ||
                message.location ? `[Location: ${message.location.latitude}, ${message.location.longitude}]` :
                message.contacts ? '[Contact]' :
                '[Unsupported message type]';

              bot.emit('message', {
                platform: 'whatsapp' as Platform,
                botId: 'whatsapp-main',
                userId: message.from,
                messageId: message.id,
                chatId: message.from,
                type: messageType,
                content,
                metadata: { raw: message },
                timestamp: new Date(parseInt(message.timestamp) * 1000),
              });
            }
          }
        }
      }
    } catch (error) {
      logger.error({ err: error, msg: 'Error processing WhatsApp webhook' });
    }

    return { status: 'ok' };
  });

  // -----------------------------------------------------------------------------
  // Discord Webhook (Interactions)
  // -----------------------------------------------------------------------------

  fastify.post('/webhooks/discord', async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    const bot = botManagerService.getBot('discord-main');

    if (!bot) {
      logger.warn({ msg: 'Discord bot not found for webhook' });
      return { type: 1 }; // PONG
    }

    try {
      const type = body.type as number;

      // PING
      if (type === 1) {
        return { type: 1 };
      }

      // APPLICATION COMMAND
      if (type === 2) {
        const commandName = (body.data as Record<string, unknown>)?.name as string;
        const userId = (body.member as Record<string, unknown>)?.user?.id as string ||
          (body.user as Record<string, unknown>)?.id as string;
        const channelId = body.channel_id as string;

        bot.emit('command', {
          platform: 'discord' as Platform,
          botId: 'discord-main',
          userId,
          command: commandName,
          args: [],
          chatId: channelId,
          timestamp: new Date(),
        });

        return {
          type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
          data: {
            content: 'Processing your command...',
          },
        };
      }

      // MESSAGE COMPONENT (button)
      if (type === 3) {
        const userId = (body.member as Record<string, unknown>)?.user?.id as string ||
          (body.user as Record<string, unknown>)?.id as string;
        const customId = (body.data as Record<string, unknown>)?.custom_id as string;

        bot.emit('callback', {
          platform: 'discord' as Platform,
          botId: 'discord-main',
          userId,
          queryId: body.id as string,
          data: customId,
          messageId: (body.message as Record<string, unknown>)?.id as string,
          chatId: body.channel_id as string,
          timestamp: new Date(),
        });

        return {
          type: 6, // UPDATE_MESSAGE
          data: {
            content: 'Processing...',
            components: [],
          },
        };
      }
    } catch (error) {
      logger.error({ err: error, msg: 'Error processing Discord webhook' });
    }

    return { type: 1 };
  });

  // -----------------------------------------------------------------------------
  // Generic Webhook (for future platforms)
  // -----------------------------------------------------------------------------

  fastify.post<{ Params: { platform: string } }>('/webhooks/:platform', async (request, reply) => {
    const { platform } = request.params;
    const body = request.body as Record<string, unknown>;

    logger.info({
      platform,
      msg: 'Received generic webhook',
    });

    // Emit generic event for custom processing
    fastify.emit(`webhook:${platform}`, body);

    return { status: 'ok' };
  });
}
