// =============================================================================
// Lumora Bots - Database Service (MongoDB)
// =============================================================================

import mongoose, { type Model, type Schema, type FilterQuery } from 'mongoose';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { Errors } from '../utils/errors.js';
import { dbConnections, dbQueryDuration } from '../utils/metrics.js';

// -----------------------------------------------------------------------------
// Connection State
// -----------------------------------------------------------------------------

class DatabaseService {
  private isConnected = false;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 10;

  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    const mongoConfig = config.get('mongodb');

    try {
      await mongoose.connect(mongoConfig.uri, {
        dbName: mongoConfig.dbName,
        minPoolSize: mongoConfig.poolMin,
        maxPoolSize: mongoConfig.poolMax,
        serverSelectionTimeoutMS: mongoConfig.timeoutMs,
        socketTimeoutMS: mongoConfig.timeoutMs,
        bufferCommands: true,
        bufferMaxEntries: 0,
      });

      this.isConnected = true;
      this.reconnectAttempts = 0;

      logger.info({
        host: mongoConfig.uri,
        database: mongoConfig.dbName,
        msg: 'MongoDB connected successfully',
      });

      // Set up event handlers
      mongoose.connection.on('error', (err) => {
        logger.error({ err, msg: 'MongoDB connection error' });
      });

      mongoose.connection.on('disconnected', () => {
        this.isConnected = false;
        logger.warn('MongoDB disconnected');
      });

      mongoose.connection.on('reconnected', () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        logger.info('MongoDB reconnected');
      });
    } catch (error) {
      this.isConnected = false;
      logger.error({ err: error, msg: 'Failed to connect to MongoDB' });
      throw Errors.serviceUnavailable('Database service');
    }
  }

  async disconnect(): Promise<void> {
    await mongoose.disconnect();
    this.isConnected = false;
    logger.info('MongoDB disconnected');
  }

  getConnection() {
    if (!this.isConnected) {
      throw Errors.serviceUnavailable('Database service');
    }
    return mongoose.connection;
  }

  // -------------------------------------------------------------------------
  // Model Helpers
  // -------------------------------------------------------------------------

  createModel<T>(name: string, schema: Schema): Model<T> {
    return mongoose.model<T>(name, schema);
  }

  getModel<T>(name: string): Model<T> {
    return mongoose.model<T>(name);
  }

  // -------------------------------------------------------------------------
  // Query Helpers with Metrics
  // -------------------------------------------------------------------------

  async findById<T>(model: Model<T>, id: string): Promise<T | null> {
    const startTime = Date.now();

    try {
      const result = await model.findById(id).lean().exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findById', collection: model.modelName }, duration / 1000);

      return result as T | null;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findById', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async findOne<T>(model: Model<T>, filter: FilterQuery<T>): Promise<T | null> {
    const startTime = Date.now();

    try {
      const result = await model.findOne(filter).lean().exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findOne', collection: model.modelName }, duration / 1000);

      return result as T | null;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findOne', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async findMany<T>(
    model: Model<T>,
    filter: FilterQuery<T>,
    options: {
      skip?: number;
      limit?: number;
      sort?: Record<string, 1 | -1>;
      projection?: Record<string, 1 | 0>;
    } = {}
  ): Promise<T[]> {
    const startTime = Date.now();

    try {
      let query = model.find(filter);

      if (options.projection) {
        query = query.select(options.projection);
      }

      if (options.sort) {
        query = query.sort(options.sort);
      }

      if (options.skip) {
        query = query.skip(options.skip);
      }

      if (options.limit) {
        query = query.limit(options.limit);
      }

      const result = await query.lean().exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findMany', collection: model.modelName }, duration / 1000);

      return result as T[];
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'findMany', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async create<T>(model: Model<T>, data: Partial<T>): Promise<T> {
    const startTime = Date.now();

    try {
      const result = await model.create(data);

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'create', collection: model.modelName }, duration / 1000);

      return result.toObject() as T;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'create', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async updateOne<T>(
    model: Model<T>,
    filter: FilterQuery<T>,
    update: Partial<T>,
    options: { upsert?: boolean; returnDocument?: 'before' | 'after' } = {}
  ): Promise<T | null> {
    const startTime = Date.now();

    try {
      let query = model.findOneAndUpdate(filter, { $set: update }, { new: options.returnDocument === 'after' });

      if (options.upsert) {
        query = query.upsert();
      }

      const result = await query.lean().exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'updateOne', collection: model.modelName }, duration / 1000);

      return result as T | null;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'updateOne', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async updateMany<T>(model: Model<T>, filter: FilterQuery<T>, update: Partial<T>): Promise<number> {
    const startTime = Date.now();

    try {
      const result = await model.updateMany(filter, { $set: update }).exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'updateMany', collection: model.modelName }, duration / 1000);

      return result.modifiedCount;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'updateMany', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async deleteOne<T>(model: Model<T>, filter: FilterQuery<T>): Promise<boolean> {
    const startTime = Date.now();

    try {
      const result = await model.deleteOne(filter).exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'deleteOne', collection: model.modelName }, duration / 1000);

      return result.deletedCount > 0;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'deleteOne', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async deleteMany<T>(model: Model<T>, filter: FilterQuery<T>): Promise<number> {
    const startTime = Date.now();

    try {
      const result = await model.deleteMany(filter).exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'deleteMany', collection: model.modelName }, duration / 1000);

      return result.deletedCount;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'deleteMany', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  async count<T>(model: Model<T>, filter: FilterQuery<T>): Promise<number> {
    const startTime = Date.now();

    try {
      const result = await model.countDocuments(filter).exec();

      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'count', collection: model.modelName }, duration / 1000);

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      dbQueryDuration.observe({ operation: 'count', collection: model.modelName }, duration / 1000);
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Transaction Support
  // -------------------------------------------------------------------------

  async withTransaction<T>(
    fn: (session: mongoose.ClientSession) => Promise<T>
  ): Promise<T> {
    const session = await mongoose.startSession();

    try {
      session.startTransaction();

      const result = await fn(session);

      await session.commitTransaction();

      return result;
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  // -------------------------------------------------------------------------
  // Health Check
  // -------------------------------------------------------------------------

  async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    connections: number;
    databases: string[];
  }> {
    const status = this.isConnected ? 'healthy' : 'unhealthy';

    const connections = {
      active: mongoose.connections.length,
      ready: mongoose.connections[0]?.readyState === mongoose.ConnectionStates.connected ? 1 : 0,
    };

    return {
      status,
      connections: connections.active,
      databases: mongoose.connections.map((c) => c.name),
    };
  }

  ping(): boolean {
    return this.isConnected && mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  }
}

// -----------------------------------------------------------------------------
// Export Singleton
// ----------------------------------------------------------------------------

export const databaseService = new DatabaseService();

// -----------------------------------------------------------------------------
// Mongodb Schemas
// ----------------------------------------------------------------------------

export const UserSchema = new Schema(
  {
    platform: { type: String, required: true, enum: ['telegram', 'whatsapp', 'discord'] },
    platformUserId: { type: String, required: true },
    username: { type: String },
    firstName: { type: String },
    lastName: { type: String },
    languageCode: { type: String },
    phoneNumber: { type: String },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    indexes: [
      { platform: 1, platformUserId: 1 }, // Unique constraint for platform + user
      { username: 1 },
      { createdAt: -1 },
    ],
  }
);

// Compound index for platform + platformUserId
UserSchema.index({ platform: 1, platformUserId: 1 }, { unique: true });

export const BotSchema = new Schema(
  {
    name: { type: String, required: true },
    platform: { type: String, required: true, enum: ['telegram', 'whatsapp', 'discord'] },
    status: { type: String, required: true, enum: ['active', 'inactive', 'maintenance', 'suspended'], default: 'inactive' },
    token: { type: String, required: true },
    config: {
      webhookUrl: String,
      webhookSecret: String,
      maxMessageLength: Number,
      allowedFileTypes: [String],
      enableCommands: { type: Boolean, default: true },
      enableAnalytics: { type: Boolean, default: false },
      customWelcomeMessage: String,
      rateLimit: {
        maxRequests: Number,
        windowMs: Number,
      },
    },
    ownerId: { type: String, required: true },
  },
  {
    timestamps: true,
    indexes: [
      { ownerId: 1 },
      { platform: 1 },
      { status: 1 },
      { ownerId: 1, platform: 1 },
    ],
  }
);

export const SessionSchema = new Schema(
  {
    userId: { type: String, required: true },
    platform: { type: String, required: true, enum: ['telegram', 'whatsapp', 'discord'] },
    state: { type: String, required: true, enum: ['active', 'expired', 'terminated'], default: 'active' },
    context: {
      currentIntent: String,
      entities: Schema.Types.Mixed,
      flags: Schema.Types.Mixed,
      data: Schema.Types.Mixed,
    },
    messageHistory: [
      {
        role: { type: String, enum: ['user', 'assistant', 'system'] },
        content: String,
        timestamp: Date,
        metadata: Schema.Types.Mixed,
      },
    ],
    expiresAt: { type: Date, required: true },
    lastActivityAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    indexes: [
      { userId: 1, platform: 1 },
      { expiresAt: 1 },
      { state: 1 },
      { lastActivityAt: -1 },
    ],
  }
);

// TTL index for auto-expiration of sessions
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ApiKeySchema = new Schema(
  {
    keyHash: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    name: { type: String, required: true },
    scopes: [{ type: String }],
    expiresAt: { type: Date, required: true },
    lastUsedAt: Date,
    revokedAt: Date,
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    indexes: [
      { keyHash: 1 },
      { userId: 1 },
      { isActive: 1 },
      { expiresAt: 1 },
    ],
  }
);

export const MessageSchema = new Schema(
  {
    platform: { type: String, required: true, enum: ['telegram', 'whatsapp', 'discord'] },
    botId: { type: String, required: true },
    userId: { type: String, required: true },
    type: { type: String, required: true },
    content: {
      text: String,
      fileId: String,
      fileName: String,
      fileSize: Number,
      mimeType: String,
      caption: String,
      latitude: Number,
      longitude: Number,
      contact: {
        phoneNumber: String,
        firstName: String,
        lastName: String,
      },
    },
    status: { type: String, required: true, enum: ['pending', 'processing', 'sent', 'delivered', 'failed'], default: 'pending' },
    metadata: {
      messageId: String,
      replyToMessageId: String,
      forwardFrom: String,
      editDate: Date,
      raw: Schema.Types.Mixed,
    },
    processedAt: Date,
  },
  {
    timestamps: true,
    indexes: [
      { userId: 1, platform: 1 },
      { botId: 1 },
      { status: 1 },
      { createdAt: -1 },
      { userId: 1, createdAt: -1 },
    ],
  }
);
