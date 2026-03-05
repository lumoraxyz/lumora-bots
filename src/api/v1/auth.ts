// =============================================================================
// Lumora Bots - Authentication API Routes
// =============================================================================

import type { FastifyInstance } from 'fastify';
import { CreateApiKeyRequestSchema } from '../../types/index.js';
import { Errors } from '../../utils/errors.js';
import { generateApiKey, hashApiKey, storeApiKey, createTestApiKey } from '../../middleware/auth.js';
import { config } from '../../config/index.js';

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  // Generate API Key
  fastify.post('/auth/api-key', async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    const validation = CreateApiKeyRequestSchema.safeParse(body);

    if (!validation.success) {
      throw Errors.validation('Invalid request', { issues: validation.error.errors });
    }

    const { telegramId, signature, name, scopes } = validation.data;

    // Verify wallet signature if provided
    if (signature) {
      try {
        const { authenticateWalletSignature } = await import('../../middleware/auth.js');
        await authenticateWalletSignature(telegramId, signature);
      } catch {
        throw Errors.authentication('Invalid wallet signature');
      }
    }

    // Generate API key
    const apiKey = generateApiKey();
    const keyHash = await hashApiKey(apiKey);

    // Create API key info
    const apiKeyInfo = {
      id: generateId(),
      userId: telegramId,
      name: name || 'Default API Key',
      scopes: scopes || ['read', 'write'],
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + config.get('auth').apiKeyExpiryDays * 24 * 60 * 60 * 1000),
      isActive: true,
      keyHash,
    };

    // Store in cache/memory
    await storeApiKey(apiKey, apiKeyInfo);

    // In production, also store to database
    // TODO: Implement database persistence

    return reply.status(201).send({
      success: true,
      data: {
        apiKey,
        keyId: apiKeyInfo.id,
        name: apiKeyInfo.name,
        scopes: apiKeyInfo.scopes,
        expiresAt: apiKeyInfo.expiresAt,
        createdAt: apiKeyInfo.createdAt,
      },
    });
  });

  // Verify API Key
  fastify.get('/auth/verify', {
    onRequest: async (request, reply) => {
      const { authenticateApiKey } = await import('../../middleware/auth.js');
      await authenticateApiKey(request as any, reply);
    },
  }, async (request, reply) => {
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string; scopes: string[] } }).apiKeyInfo;

    if (!apiKeyInfo) {
      throw Errors.authentication('Invalid API key');
    }

    return {
      success: true,
      data: {
        userId: apiKeyInfo.userId,
        scopes: apiKeyInfo.scopes,
      },
    };
  });

  // Create test API key (development only)
  if (config.isDevelopment()) {
    fastify.post('/auth/test-key', async (request, reply) => {
      const body = request.body as { telegramId?: string } | undefined;
      const telegramId = body?.telegramId || 'test_user_' + Date.now();

      const { apiKey, info } = await createTestApiKey(telegramId);

      return reply.status(201).send({
        success: true,
        data: {
          apiKey,
          telegramId: info.userId,
          scopes: info.scopes,
          createdAt: info.createdAt,
        },
      });
    });
  }

  // Refresh API Key
  fastify.post('/auth/refresh', {
    onRequest: async (request, reply) => {
      const { authenticateApiKey } = await import('../../middleware/auth.js');
      await authenticateApiKey(request as any, reply);
    },
  }, async (request, reply) => {
    const apiKeyInfo = (request as unknown as { apiKeyInfo?: { userId: string; scopes: string[] } }).apiKeyInfo;

    if (!apiKeyInfo) {
      throw Errors.authentication('Invalid API key');
    }

    // Generate new API key for the same user
    const newApiKey = generateApiKey();
    const newInfo = {
      id: generateId(),
      userId: apiKeyInfo.userId,
      name: 'Refreshed API Key',
      scopes: apiKeyInfo.scopes,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + config.get('auth').apiKeyExpiryDays * 24 * 60 * 60 * 1000),
      isActive: true,
    };

    await storeApiKey(newApiKey, newInfo);

    return {
      success: true,
      data: {
        apiKey: newApiKey,
        expiresAt: newInfo.expiresAt,
      },
    };
  });
}

function generateId(): string {
  return `ak_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
}
