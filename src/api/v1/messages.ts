// =============================================================================
// Lumora Bots - Messages API Routes
// =============================================================================

import type { FastifyInstance } from 'fastify';
import { SendMessageRequestSchema } from '../../types/index.js';
import { Errors } from '../../utils/errors.js';
import { authenticateApiKey } from '../../middleware/auth.js';
import { botManagerService } from '../../services/bot-manager.service.js';
import { aiEngineService } from '../../services/ai-engine.service.js';
import { cacheService } from '../../services/cache.service.js';
import { config } from '../../config/index.js';
import type { Platform } from '../../types/index.js';

// -----------------------------------------------------------------------------
// Rate limiter for broadcast
// -----------------------------------------------------------------------------

const BROADCAST_RATE_LIMIT = {
  maxPerBatch: 100, // Max users per batch
  delayMs: 100, // Delay between messages to avoid rate limits
  cooldownMs: 60000, // Cooldown between broadcasts
  stateTtlMs: 300000, // Clean up state after 5 minutes of inactivity
};

interface BroadcastState {
  lastBroadcastTime: number;
  messagesSent: number;
  lastAccessTime: number;
}

const broadcastStore = new Map<string, BroadcastState>();

// Periodic cleanup of stale broadcast state (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  const staleKeys: string[] = [];

  for (const [key, state] of broadcastStore.entries()) {
    if (now - state.lastAccessTime > BROADCAST_RATE_LIMIT.stateTtlMs) {
      staleKeys.push(key);
    }
  }

  for (const key of staleKeys) {
    broadcastStore.delete(key);
  }
}, BROADCAST_RATE_LIMIT.stateTtlMs);

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------

export async function messageRoutes(fastify: FastifyInstance): Promise<void> {
  // All routes require authentication
  fastify.addHook('onRequest', async (request, reply) => {
    await authenticateApiKey(request as any, reply);
  });

  // Send a message through a bot
  fastify.post('/messages/send', async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    const validation = SendMessageRequestSchema.safeParse(body);

    if (!validation.success) {
      throw Errors.validation('Invalid request', { issues: validation.error.errors });
    }

    const { platform, botId, userId, message, parseMode, replyToMessageId, keyboard } =
      validation.data;

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    if (bot.getPlatform() !== platform) {
      throw Errors.validation('Bot platform mismatch');
    }

    const messageId = await bot.sendMessage(userId, message, {
      parseMode,
      replyToMessageId,
      keyboard,
    });

    return {
      success: true,
      data: {
        messageId,
        platform,
        botId,
        userId,
        timestamp: new Date(),
      },
    };
  });

  // Process a message through AI Engine
  fastify.post('/messages/process', async (request, reply) => {
    const body = request.body as {
      platform: Platform;
      botId: string;
      userId: string;
      message: string;
      sessionId?: string;
    };

    const { platform, botId, userId, message, sessionId: providedSessionId } = body;

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    const sessionConfig = config.get('session');
    const sessionId =
      providedSessionId ||
      `${platform}:${userId}:${Date.now()}`;
    const sessionKey = `session:${sessionId}`;

    const sessionData = await cacheService.get<{
      context: Record<string, unknown>;
      messageHistory: Array<{ role: string; content: string; timestamp: string }>;
    }>(sessionKey);

    const context = sessionData?.context || {};
    const messageHistory = sessionData?.messageHistory || [];

    messageHistory.push({
      role: 'user',
      content: message,
      timestamp: new Date().toISOString(),
    });

    const maxHistory = sessionConfig.maxMessageHistory;
    const trimmedHistory = messageHistory.slice(-maxHistory);

    const aiResponse = await aiEngineService.processMessage({
      sessionId,
      platform,
      userId,
      message,
      context,
      messageHistory: trimmedHistory,
    });

    trimmedHistory.push({
      role: 'assistant',
      content: aiResponse.response,
      timestamp: new Date().toISOString(),
    });

    const updatedContext = {
      ...context,
      ...(aiResponse.intent && { currentIntent: aiResponse.intent }),
      ...(aiResponse.entities && { entities: aiResponse.entities }),
    };

    await cacheService.set(
      sessionKey,
      {
        context: updatedContext,
        messageHistory: trimmedHistory.slice(-maxHistory),
      },
      sessionConfig.ttlHours * 3600
    );

    await bot.sendMessage(userId, aiResponse.response, {
      keyboard: aiResponse.suggestedReplies && aiResponse.suggestedReplies.length > 0
        ? {
            inline_keyboard: aiResponse.suggestedReplies.map((reply) => [
              {
                text: reply,
                callback_data: reply,
              },
            ]),
          }
        : undefined,
    });

    return {
      success: true,
      data: {
        sessionId,
        response: aiResponse.response,
        intent: aiResponse.intent,
        actions: aiResponse.actions,
        suggestedReplies: aiResponse.suggestedReplies,
      },
    };
  });

  // Broadcast a message to multiple users with rate limiting
  fastify.post('/messages/broadcast', async (request, reply) => {
    const body = request.body as {
      platform: Platform;
      botId: string;
      message: string;
      targetUsers?: string[];
      batchSize?: number;
    };

    const { platform, botId, message, targetUsers, batchSize = BROADCAST_RATE_LIMIT.maxPerBatch } = body;

    const bot = botManagerService.getBot(botId);

    if (!bot) {
      throw Errors.notFound('Bot');
    }

    if (!targetUsers || targetUsers.length === 0) {
      throw Errors.validation('targetUsers is required');
    }

    // Check rate limit - use senderId to avoid variable shadowing
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string } }).apiKeyInfo;
    const senderId = apiKeyInfo?.userId || 'anonymous';
    const state = broadcastStore.get(senderId) || { lastBroadcastTime: 0, messagesSent: 0, lastAccessTime: Date.now() };
    const now = Date.now();
    state.lastAccessTime = now;

    if (now - state.lastBroadcastTime < BROADCAST_RATE_LIMIT.cooldownMs) {
      const waitTime = Math.ceil((BROADCAST_RATE_LIMIT.cooldownMs - (now - state.lastBroadcastTime)) / 1000);
      throw Errors.validation(`Broadcast cooldown active. Please wait ${waitTime} seconds.`);
    }

    // Reset state if cooldown passed
    if (now - state.lastBroadcastTime >= BROADCAST_RATE_LIMIT.cooldownMs) {
      state.messagesSent = 0;
    }

    // Limit batch size
    const effectiveBatchSize = Math.min(batchSize, BROADCAST_RATE_LIMIT.maxPerBatch);
    const usersToSend = targetUsers.slice(0, effectiveBatchSize);

    const results: Array<{ userId: string; success: boolean; error?: string }> = [];

    for (let i = 0; i < usersToSend.length; i++) {
      const recipientId = usersToSend[i];

      try {
        await bot.sendMessage(recipientId, message);
        results.push({ userId: recipientId, success: true });

        // Rate limiting delay between messages
        if (i < usersToSend.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, BROADCAST_RATE_LIMIT.delayMs));
        }
      } catch (error) {
        results.push({
          userId: recipientId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Update state - use senderId not recipientId
    state.lastBroadcastTime = now;
    state.messagesSent += results.filter((r) => r.success).length;
    broadcastStore.set(senderId, state);

    // Calculate stats once
    const successful = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return {
      success: true,
      data: {
        total: usersToSend.length,
        sent: successful,
        failed,
        results,
        remaining: targetUsers.length - usersToSend.length,
        cooldownUntil: new Date(now + BROADCAST_RATE_LIMIT.cooldownMs).toISOString(),
      },
    };
  });

  // Get message history for a session
  fastify.get<{ Params: { session_id: string } }>('/messages/history/:session_id', async (request, reply) => {
    const { session_id: sessionId } = request.params;

    const sessionKey = `session:${sessionId}`;
    const sessionData = await cacheService.get<{
      messageHistory: Array<{ role: string; content: string; timestamp: string }>;
    }>(sessionKey);

    if (!sessionData) {
      throw Errors.notFound('Session');
    }

    return {
      success: true,
      data: {
        sessionId,
        history: sessionData.messageHistory,
      },
    };
  });

  // Clear a session
  fastify.delete<{ Params: { session_id: string } }>('/messages/history/:session_id', async (request, reply) => {
    const { session_id: sessionId } = request.params;

    const sessionKey = `session:${sessionId}`;
    const exists = await cacheService.exists(sessionKey);

    if (!exists) {
      throw Errors.notFound('Session');
    }

    await cacheService.del(sessionKey);

    return {
      success: true,
      data: {
        deleted: true,
        sessionId,
      },
    };
  });
}
