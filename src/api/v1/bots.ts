// =============================================================================
// Lumora Bots - Bot Management API Routes
// =============================================================================

import type { FastifyInstance } from 'fastify';
import { CreateBotRequestSchema } from '../../types/index.js';
import { Errors } from '../../utils/errors.js';
import { authenticateApiKey, requireScope } from '../../middleware/auth.js';
import { botManagerService } from '../../services/bot-manager.service.js';
import { config } from '../../config/index.js';

// -----------------------------------------------------------------------------
// In-memory bot storage (fallback when DB not available)
// -----------------------------------------------------------------------------

interface StoredBot {
  botId: string;
  ownerId: string;
  name: string;
  platform: string;
  status: 'active' | 'inactive' | 'maintenance';
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const botStore = new Map<string, StoredBot>();

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------

export async function botsRoutes(fastify: FastifyInstance): Promise<void> {
  // All routes require authentication
  fastify.addHook('onRequest', async (request, reply) => {
    await authenticateApiKey(request as any, reply);
  });

  // Create a new bot
  fastify.post('/bots/create', async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string; id: string } }).apiKeyInfo;

    if (!apiKeyInfo) {
      throw Errors.authentication('Authentication required');
    }

    const validation = CreateBotRequestSchema.safeParse(body);

    if (!validation.success) {
      throw Errors.validation('Invalid request', { issues: validation.error.errors });
    }

    const { name, platform, token: botToken, config: botConfig } = validation.data;

    // Check user's bot limit
    const userBots = Array.from(botStore.values()).filter((b) => b.ownerId === apiKeyInfo.userId);
    const maxBots = config.get('auth').maxApiKeysPerUser * 2; // 2x API key limit for bots

    if (userBots.length >= maxBots) {
      throw Errors.validation('Maximum bot limit reached', { current: userBots.length, max: maxBots });
    }

    // Create bot instance
    const botId = `${platform}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const bot = botManagerService.createBot(platform, botId, botToken, botConfig);

    // Store bot configuration
    const storedBot: StoredBot = {
      botId: bot.getBotId(),
      ownerId: apiKeyInfo.userId,
      name,
      platform,
      status: 'active',
      config: botConfig || {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    botStore.set(storedBot.botId, storedBot);

    // Start the bot
    try {
      await botManagerService.startBot(botId);
    } catch (error) {
      // If start fails, still store the bot but mark as inactive
      storedBot.status = 'inactive';
      botStore.set(botId, storedBot);
    }

    return reply.status(201).send({
      success: true,
      data: {
        botId: storedBot.botId,
        platform: bot.getPlatform(),
        name,
        status: storedBot.status,
        createdAt: storedBot.createdAt,
      },
    });
  });

  // List user's bots
  fastify.get('/bots/list', async (request, reply) => {
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    if (!apiKeyInfo) {
      throw Errors.authentication('Authentication required');
    }

    const userBots = Array.from(botStore.values())
      .filter((b) => b.ownerId === apiKeyInfo.userId)
      .map((b) => ({
        botId: b.botId,
        platform: b.platform,
        name: b.name,
        status: b.status,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
      }));

    // Also include platform bots (managed by system)
    const platformBots = botManagerService.getAllBots();

    return {
      success: true,
      data: {
        userBots,
        platformBots,
        total: userBots.length + platformBots.length,
      },
    };
  });

  // Get bot details
  fastify.get<{ Params: { bot_id: string } }>('/bots/:bot_id', async (request, reply) => {
    const { bot_id: botId } = request.params;
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    if (!apiKeyInfo) {
      throw Errors.authentication('Authentication required');
    }

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    const storedBot = botStore.get(botId);

    // Verify user owns this bot (or it's a platform bot)
    if (storedBot && storedBot.ownerId !== apiKeyInfo.userId) {
      throw Errors.authorization('You do not own this bot');
    }

    const health = await bot.healthCheck();

    return {
      success: true,
      data: {
        botId: bot.getBotId(),
        platform: bot.getPlatform(),
        isStarted: bot.isStarted,
        isReady: bot.isReady,
        name: storedBot?.name,
        status: storedBot?.status,
        health,
      },
    };
  });

  // Update bot configuration
  fastify.put<{ Params: { bot_id: string } }>('/bots/:bot_id', async (request, reply) => {
    const { bot_id: botId } = request.params;
    const body = request.body as { name?: string; status?: 'active' | 'inactive' };
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    const storedBot = botStore.get(botId);

    if (!storedBot) {
      throw Errors.notFound('Bot');
    }

    if (storedBot.ownerId !== apiKeyInfo?.userId) {
      throw Errors.authorization('You do not own this bot');
    }

    // Update bot
    if (body.name) {
      storedBot.name = body.name;
    }

    if (body.status === 'active' && storedBot.status === 'inactive') {
      await botManagerService.startBot(botId);
      storedBot.status = 'active';
    } else if (body.status === 'inactive' && storedBot.status === 'active') {
      await botManagerService.stopBot(botId);
      storedBot.status = 'inactive';
    }

    storedBot.updatedAt = new Date();
    botStore.set(botId, storedBot);

    return {
      success: true,
      data: {
        botId: storedBot.botId,
        name: storedBot.name,
        status: storedBot.status,
        updatedAt: storedBot.updatedAt,
      },
    };
  });

  // Delete a bot
  fastify.delete<{ Params: { bot_id: string } }>('/bots/:bot_id', async (request, reply) => {
    const { bot_id: botId } = request.params;
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    const storedBot = botStore.get(botId);

    if (!storedBot) {
      throw Errors.notFound('Bot');
    }

    if (storedBot.ownerId !== apiKeyInfo?.userId) {
      throw Errors.authorization('You do not own this bot');
    }

    // Stop and remove bot
    await botManagerService.removeBot(botId);
    botStore.delete(botId);

    return {
      success: true,
      data: {
        deleted: true,
        botId,
      },
    };
  });

  // Start a bot
  fastify.post<{ Params: { bot_id: string } }>('/bots/:bot_id/start', async (request, reply) => {
    const { bot_id: botId } = request.params;
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    const storedBot = botStore.get(botId);

    if (storedBot && storedBot.ownerId !== apiKeyInfo?.userId) {
      throw Errors.authorization('You do not own this bot');
    }

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    await botManagerService.startBot(botId);

    if (storedBot) {
      storedBot.status = 'active';
      storedBot.updatedAt = new Date();
      botStore.set(botId, storedBot);
    }

    return {
      success: true,
      data: {
        botId,
        started: true,
        status: 'active',
      },
    };
  });

  // Stop a bot
  fastify.post<{ Params: { bot_id: string } }>('/bots/:bot_id/stop', async (request, reply) => {
    const { bot_id: botId } = request.params;
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;

    const storedBot = botStore.get(botId);

    if (storedBot && storedBot.ownerId !== apiKeyInfo?.userId) {
      throw Errors.authorization('You do not own this bot');
    }

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    await botManagerService.stopBot(botId);

    if (storedBot) {
      storedBot.status = 'inactive';
      storedBot.updatedAt = new Date();
      botStore.set(botId, storedBot);
    }

    return {
      success: true,
      data: {
        botId,
        stopped: true,
        status: 'inactive',
      },
    };
  });

  // Get all bots health
  fastify.get('/bots/health', async (request, reply) => {
    const health = await botManagerService.getBotsHealth();

    return {
      success: true,
      data: {
        bots: health,
        healthyCount: health.filter((b) => b.healthy).length,
        totalCount: health.length,
      },
    };
  });
}
