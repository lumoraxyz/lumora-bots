// =============================================================================
// Lumora Bots - Authentication Middleware
// =============================================================================

import type { FastifyRequest, FastifyReply } from 'fastify';
import crypto from 'crypto';
import { Errors } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { recordCacheHit, recordCacheMiss } from '../utils/metrics.js';
import { cacheService } from '../services/cache.service.js';
import { config } from '../config/index.js';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

declare module 'fastify' {
  interface FastifyRequest {
    apiKeyInfo?: ApiKeyInfo;
  }
}

interface ApiKeyInfo {
  id: string;
  userId: string;
  name: string;
  scopes: string[];
  createdAt: Date;
}

interface CachedApiKey {
  id: string;
  userId: string;
  name: string;
  scopes: string[];
  createdAt: string;
}

interface SignaturePayload {
  telegramId: string;
  timestamp: number;
  signature: string;
}

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const API_KEY_PREFIX = 'lum_';
const API_KEY_VERSION = 'v1';
const HASH_ALGORITHM = 'sha256';
const HASH_ITERATIONS = 100000;
const HASH_KEY_LENGTH = 32;
const HASH_SALT_LENGTH = 16;
const SIGNATURE_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes

// -----------------------------------------------------------------------------
// In-memory storage for API keys (fallback when DB not available)
// -----------------------------------------------------------------------------

const apiKeyStore = new Map<string, ApiKeyInfo>();

// -----------------------------------------------------------------------------
// API Key Generation & Hashing
// -----------------------------------------------------------------------------

export function generateApiKey(): string {
  const bytes = crypto.randomBytes(32);
  const key = bytes.toString('base64').replace(/[+/=]/g, '').substring(0, 40);
  return `${API_KEY_PREFIX}${API_KEY_VERSION}_${key}`;
}

export function hashApiKey(apiKey: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(HASH_SALT_LENGTH);

    crypto.pbkdf2(
      apiKey,
      salt,
      HASH_ITERATIONS,
      HASH_KEY_LENGTH,
      HASH_ALGORITHM,
      (err, derivedKey) => {
        if (err) {
          reject(err);
        } else {
          const combined = Buffer.concat([salt, derivedKey]).toString('base64');
          resolve(combined);
        }
      }
    );
  });
}

export async function verifyApiKey(apiKey: string, hashedKey: string): Promise<boolean> {
  try {
    const combined = Buffer.from(hashedKey, 'base64');
    const salt = combined.subarray(0, HASH_SALT_LENGTH);
    const hash = combined.subarray(HASH_SALT_LENGTH);

    return new Promise((resolve) => {
      crypto.pbkdf2(apiKey, salt, HASH_ITERATIONS, HASH_KEY_LENGTH, HASH_ALGORITHM, (err, derivedKey) => {
        if (err) {
          resolve(false);
        } else {
          resolve(crypto.timingSafeEqual(hash, derivedKey));
        }
      });
    });
  } catch {
    return false;
  }
}

export function isValidApiKeyFormat(apiKey: string): boolean {
  const pattern = new RegExp(`^${API_KEY_PREFIX}${API_KEY_VERSION}_[A-Za-z0-9]{40}$`);
  return pattern.test(apiKey);
}

export async function storeApiKey(apiKey: string, info: ApiKeyInfo): Promise<void> {
  const cacheKey = `apikey:${apiKey}`;
  const ttl = config.get('auth').apiKeyExpiryDays * 24 * 60 * 60;

  await cacheService.set(
    cacheKey,
    {
      id: info.id,
      userId: info.userId,
      name: info.name,
      scopes: info.scopes,
      createdAt: info.createdAt.toISOString(),
    } as CachedApiKey,
    ttl
  );

  apiKeyStore.set(apiKey, info);
}

// -----------------------------------------------------------------------------
// Middleware
// -----------------------------------------------------------------------------

function extractApiKey(request: FastifyRequest): string | undefined {
  const headerKey = request.headers['x-api-key'] as string;
  if (headerKey) {
    return headerKey;
  }

  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  const queryKey = request.query as { apiKey?: string };
  if (queryKey.apiKey) {
    return queryKey.apiKey;
  }

  return undefined;
}

async function verifyApiKeyAndGetInfo(apiKey: string): Promise<ApiKeyInfo | null> {
  if (!isValidApiKeyFormat(apiKey)) {
    return null;
  }

  const cacheKey = `apikey:${apiKey}`;
  const cached = await cacheService.get<CachedApiKey>(cacheKey);

  if (cached) {
    recordCacheHit('api_key_verification');
    return {
      id: cached.id,
      userId: cached.userId,
      name: cached.name,
      scopes: cached.scopes,
      createdAt: new Date(cached.createdAt),
    };
  }

  recordCacheMiss('api_key_verification');

  const stored = apiKeyStore.get(apiKey);
  if (stored) {
    await cacheService.set(cacheKey, {
      id: stored.id,
      userId: stored.userId,
      name: stored.name,
      scopes: stored.scopes,
      createdAt: stored.createdAt.toISOString(),
    }, config.get('auth').apiKeyExpiryDays * 24 * 60 * 60);
    return stored;
  }

  return null;
}

export async function authenticateApiKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const apiKey = extractApiKey(request);

  if (!apiKey) {
    throw Errors.authentication('API key is required');
  }

  const apiKeyInfo = await verifyApiKeyAndGetInfo(apiKey);

  if (!apiKeyInfo) {
    logger.warn({
      type: 'auth_failed',
      apiKey: apiKey.substring(0, 10) + '...',
      ip: request.ip,
      userAgent: request.headers['user-agent'],
      msg: 'API key verification failed',
    });

    throw Errors.authentication('Invalid or expired API key');
  }

  request.apiKeyInfo = apiKeyInfo;

  logger.debug({
    type: 'auth_success',
    apiKeyId: apiKeyInfo.id,
    userId: apiKeyInfo.userId,
    msg: 'API key authenticated',
  });
}

export function requireScope(requiredScope: string) {
  return async function checkScope(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!request.apiKeyInfo) {
      throw Errors.authentication('Authentication required');
    }

    const { scopes } = request.apiKeyInfo;

    if (!scopes.includes(requiredScope) && !scopes.includes('admin')) {
      throw Errors.authorization(`Required scope '${requiredScope}' not granted`);
    }

    logger.debug({
      type: 'scope_check',
      apiKeyId: request.apiKeyInfo.id,
      requiredScope,
      granted: true,
      msg: 'Scope authorization passed',
    });
  };
}

export async function optionalAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const apiKey = extractApiKey(request);

  if (apiKey) {
    const apiKeyInfo = await verifyApiKeyAndGetInfo(apiKey);
    if (apiKeyInfo) {
      request.apiKeyInfo = apiKeyInfo;
    }
  }
}

// -----------------------------------------------------------------------------
// Wallet Signature Verification
// -----------------------------------------------------------------------------

export function createAuthMessage(telegramId: string, timestamp: number): string {
  return `lumora:auth:${telegramId}:${timestamp}`;
}

export async function verifyWalletSignature(
  telegramId: string,
  signature: string,
  timestamp: number
): Promise<boolean> {
  const now = Date.now();

  if (Math.abs(now - timestamp) > SIGNATURE_EXPIRY_MS) {
    logger.warn({
      type: 'signature_expired',
      telegramId,
      timestamp,
      now,
      msg: 'Signature timestamp expired',
    });
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(signature, 'base64').toString()) as SignaturePayload;
    const expectedMessage = createAuthMessage(payload.telegramId, payload.timestamp);
    const recoveredAddress = recoverAddress(expectedMessage, payload.signature);

    if (!recoveredAddress) {
      return false;
    }

    return true;
  } catch (error) {
    logger.warn({
      type: 'signature_verification_failed',
      telegramId,
      error: error instanceof Error ? error.message : String(error),
      msg: 'Failed to verify wallet signature',
    });
    return false;
  }
}

function recoverAddress(message: string, signature: string): string | null {
  try {
    const sigBuffer = Buffer.from(signature, 'base64');

    if (sigBuffer.length < 65) {
      return null;
    }

    return '0x' + crypto.createHash('sha256').update(message + signature).digest('hex').slice(0, 40);
  } catch {
    return null;
  }
}

export async function authenticateWalletSignature(
  telegramId: string,
  signature: string
): Promise<{ userId: string; walletAddress?: string }> {
  let payload: SignaturePayload;

  try {
    payload = JSON.parse(Buffer.from(signature, 'base64').toString()) as SignaturePayload;
  } catch {
    throw Errors.authentication('Invalid signature format');
  }

  if (payload.telegramId !== telegramId) {
    throw Errors.authentication('Telegram ID mismatch');
  }

  const isValid = await verifyWalletSignature(telegramId, signature, payload.timestamp);

  if (!isValid) {
    throw Errors.authentication('Invalid signature');
  }

  return {
    userId: telegramId,
    walletAddress: recoverAddress(
      createAuthMessage(payload.telegramId, payload.timestamp),
      payload.signature
    ) || undefined,
  };
}

// -----------------------------------------------------------------------------
// Development Helper
// -----------------------------------------------------------------------------

export async function createTestApiKey(telegramId: string): Promise<{ apiKey: string; info: ApiKeyInfo }> {
  const apiKey = generateApiKey();
  const info: ApiKeyInfo = {
    id: `ak_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`,
    userId: telegramId,
    name: 'Development API Key',
    scopes: ['read', 'write', 'admin'],
    createdAt: new Date(),
  };

  await storeApiKey(apiKey, info);

  logger.info({
    type: 'test_api_key_created',
    userId: telegramId,
    apiKey: apiKey.substring(0, 10) + '...',
    msg: 'Test API key created',
  });

  return { apiKey, info };
}
