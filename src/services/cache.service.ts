// =============================================================================
// Lumora Bots - Cache Service (Redis)
// =============================================================================

import Redis from 'ioredis';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { recordCacheHit, recordCacheMiss } from '../utils/metrics.js';
import { Errors } from '../utils/errors.js';

// -----------------------------------------------------------------------------
// Redis Client
// -----------------------------------------------------------------------------

class CacheService {
  private client: Redis | null = null;
  private isConnected = false;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 10;

  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    const redisConfig = config.get('redis');

    try {
      this.client = new Redis({
        host: redisConfig.host,
        port: redisConfig.port,
        db: redisConfig.db,
        password: redisConfig.password || undefined,
        username: redisConfig.username || undefined,
        tls: redisConfig.tls ? {} : undefined,
        retryStrategy: (times) => {
          if (times > this.maxReconnectAttempts) {
            logger.error('Redis reconnection failed after maximum attempts');
            return null;
          }
          const delay = Math.min(times * 100, 3000);
          return delay;
        },
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: false,
      });

      // Event handlers
      this.client.on('connect', () => {
        logger.info('Redis connecting...');
      });

      this.client.on('ready', () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        logger.info('Redis connected successfully');
      });

      this.client.on('error', (err) => {
        logger.error({ err, msg: 'Redis error' });
      });

      this.client.on('close', () => {
        this.isConnected = false;
        logger.warn('Redis connection closed');
      });

      this.client.on('reconnecting', () => {
        this.reconnectAttempts++;
        logger.info(`Redis reconnecting... (attempt ${this.reconnectAttempts})`);
      });

      // Wait for connection
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Redis connection timeout'));
        }, 5000);

        this.client!.once('ready', () => {
          clearTimeout(timeout);
          resolve();
        });

        this.client!.once('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });
    } catch (error) {
      logger.error({ err: error, msg: 'Failed to connect to Redis' });
      this.client = null;
      this.isConnected = false;
      throw Errors.serviceUnavailable('Cache service');
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = null;
      this.isConnected = false;
      logger.info('Redis disconnected');
    }
  }

  private checkConnection(): void {
    if (!this.isConnected || !this.client) {
      throw Errors.serviceUnavailable('Cache service');
    }
  }

  private makeKey(key: string): string {
    const prefix = config.get('redis').prefix;
    return `${prefix}${key}`;
  }

  // -------------------------------------------------------------------------
  // Basic Operations
  // -------------------------------------------------------------------------

  async get<T>(key: string): Promise<T | null> {
    this.checkConnection();

    try {
      const value = await this.client!.get(this.makeKey(key));

      if (value === null) {
        recordCacheMiss('get');
        return null;
      }

      recordCacheHit('get');
      return JSON.parse(value) as T;
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache get failed' });
      return null;
    }
  }

  async set(key: string, value: unknown, ttl?: number): Promise<void> {
    this.checkConnection();

    const serialized = JSON.stringify(value);
    const cacheKey = this.makeKey(key);

    try {
      if (ttl) {
        await this.client!.setex(cacheKey, ttl, serialized);
      } else {
        await this.client!.set(cacheKey, serialized);
      }
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache set failed' });
    }
  }

  async del(key: string): Promise<void> {
    this.checkConnection();

    try {
      await this.client!.del(this.makeKey(key));
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache delete failed' });
    }
  }

  async delPattern(pattern: string): Promise<number> {
    this.checkConnection();

    try {
      const keys = await this.client!.keys(this.makeKey(pattern));
      if (keys.length === 0) {
        return 0;
      }
      return await this.client!.del(...keys);
    } catch (error) {
      logger.error({ err: error, pattern, msg: 'Cache delete pattern failed' });
      return 0;
    }
  }

  async exists(key: string): Promise<boolean> {
    this.checkConnection();

    try {
      const result = await this.client!.exists(this.makeKey(key));
      return result === 1;
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache exists check failed' });
      return false;
    }
  }

  async expire(key: string, ttl: number): Promise<void> {
    this.checkConnection();

    try {
      await this.client!.expire(this.makeKey(key), ttl);
    } catch (error) {
      logger.error({ err: error, key, ttl, msg: 'Cache expire failed' });
    }
  }

  async ttl(key: string): Promise<number> {
    this.checkConnection();

    try {
      return await this.client!.ttl(this.makeKey(key));
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache TTL check failed' });
      return -1;
    }
  }

  async increment(key: string, amount = 1): Promise<number> {
    this.checkConnection();

    try {
      return await this.client!.incrby(this.makeKey(key), amount);
    } catch (error) {
      logger.error({ err: error, key, amount, msg: 'Cache increment failed' });
      return 0;
    }
  }

  // -------------------------------------------------------------------------
  // Hash Operations
  // -------------------------------------------------------------------------

  async hget<T>(key: string, field: string): Promise<T | null> {
    this.checkConnection();

    try {
      const value = await this.client!.hget(this.makeKey(key), field);

      if (value === null) {
        return null;
      }

      return JSON.parse(value) as T;
    } catch (error) {
      logger.error({ err: error, key, field, msg: 'Cache hget failed' });
      return null;
    }
  }

  async hset(key: string, field: string, value: unknown): Promise<void> {
    this.checkConnection();

    try {
      await this.client!.hset(this.makeKey(key), field, JSON.stringify(value));
    } catch (error) {
      logger.error({ err: error, key, field, msg: 'Cache hset failed' });
    }
  }

  async hgetall<T>(key: string): Promise<Record<string, T> | null> {
    this.checkConnection();

    try {
      const hash = await this.client!.hgetall(this.makeKey(key));

      if (Object.keys(hash).length === 0) {
        return null;
      }

      const result: Record<string, T> = {};
      for (const [field, value] of Object.entries(hash)) {
        try {
          result[field] = JSON.parse(value) as T;
        } catch {
          result[field] = value as unknown as T;
        }
      }

      return result;
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache hgetall failed' });
      return null;
    }
  }

  async hdel(key: string, field: string): Promise<void> {
    this.checkConnection();

    try {
      await this.client!.hdel(this.makeKey(key), field);
    } catch (error) {
      logger.error({ err: error, key, field, msg: 'Cache hdel failed' });
    }
  }

  // -------------------------------------------------------------------------
  // List Operations
  // -------------------------------------------------------------------------

  async lpush(key: string, ...values: unknown[]): Promise<number> {
    this.checkConnection();

    try {
      const serialized = values.map((v) => JSON.stringify(v));
      return await this.client!.lpush(this.makeKey(key), ...serialized);
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache lpush failed' });
      return 0;
    }
  }

  async rpush(key: string, ...values: unknown[]): Promise<number> {
    this.checkConnection();

    try {
      const serialized = values.map((v) => JSON.stringify(v));
      return await this.client!.rpush(this.makeKey(key), ...serialized);
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache rpush failed' });
      return 0;
    }
  }

  async lpop<T>(key: string): Promise<T | null> {
    this.checkConnection();

    try {
      const value = await this.client!.lpop(this.makeKey(key));

      if (value === null) {
        return null;
      }

      return JSON.parse(value) as T;
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache lpop failed' });
      return null;
    }
  }

  async lrange<T>(key: string, start = 0, stop = -1): Promise<T[]> {
    this.checkConnection();

    try {
      const values = await this.client!.lrange(this.makeKey(key), start, stop);

      return values.map((v) => {
        try {
          return JSON.parse(v) as T;
        } catch {
          return v as unknown as T;
        }
      });
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache lrange failed' });
      return [];
    }
  }

  async llen(key: string): Promise<number> {
    this.checkConnection();

    try {
      return await this.client!.llen(this.makeKey(key));
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache llen failed' });
      return 0;
    }
  }

  // -------------------------------------------------------------------------
  // Set Operations
  // -------------------------------------------------------------------------

  async sadd(key: string, ...members: unknown[]): Promise<number> {
    this.checkConnection();

    try {
      const serialized = members.map((m) => JSON.stringify(m));
      return await this.client!.sadd(this.makeKey(key), ...serialized);
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache sadd failed' });
      return 0;
    }
  }

  async srem(key: string, ...members: unknown[]): Promise<number> {
    this.checkConnection();

    try {
      const serialized = members.map((m) => JSON.stringify(m));
      return await this.client!.srem(this.makeKey(key), ...serialized);
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache srem failed' });
      return 0;
    }
  }

  async smembers<T>(key: string): Promise<Set<T>> {
    this.checkConnection();

    try {
      const members = await this.client!.smembers(this.makeKey(key));

      return new Set(
        members.map((m) => {
          try {
            return JSON.parse(m) as T;
          } catch {
            return m as unknown as T;
          }
        })
      );
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache smembers failed' });
      return new Set();
    }
  }

  async sismember(key: string, member: unknown): Promise<boolean> {
    this.checkConnection();

    try {
      const serialized = JSON.stringify(member);
      const result = await this.client!.sismember(this.makeKey(key), serialized);
      return result === 1;
    } catch (error) {
      logger.error({ err: error, key, msg: 'Cache sismember failed' });
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Utilities
  // -------------------------------------------------------------------------

  async flush(pattern?: string): Promise<void> {
    this.checkConnection();

    try {
      if (pattern) {
        const keys = await this.client!.keys(this.makeKey(pattern));
        if (keys.length > 0) {
          await this.client!.del(...keys);
        }
      } else {
        await this.client!.flushdb();
      }
    } catch (error) {
      logger.error({ err: error, pattern, msg: 'Cache flush failed' });
    }
  }

  async keys(pattern: string): Promise<string[]> {
    this.checkConnection();

    try {
      const prefix = config.get('redis').prefix;
      const keys = await this.client!.keys(this.makeKey(pattern));

      // Remove prefix from returned keys
      return keys.map((k) => k.substring(prefix.length));
    } catch (error) {
      logger.error({ err: error, pattern, msg: 'Cache keys failed' });
      return [];
    }
  }

  ping(): boolean {
    return this.isConnected;
  }
}

// -----------------------------------------------------------------------------
// Export Singleton
// ----------------------------------------------------------------------------

export const cacheService = new CacheService();
