// =============================================================================
// Lumora Bots - WhatsApp Bot Implementation
// =============================================================================

import { EventEmitter } from 'events';
import makeWASocket, {
  type WASocket,
  type DisconnectReason,
  makeInMemoryStore,
  useMultiFileAuthState,
  BaileysEventMap,
  WAMessage,
  proto,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import { BaseBot, type BotMessageEvent, type SendMessageOptions } from '../base.js';
import { logger } from '../../utils/logger.js';
import type { Platform, User, MessageType } from '../../types/index.js';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

interface WhatsAppMessage {
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
  };
  message: {
    conversation?: string;
    extendedTextMessage?: { text: string };
    imageMessage?: { caption?: string };
    videoMessage?: { caption?: string };
    documentMessage?: { caption?: string; fileName?: string };
    audioMessage?: unknown;
    voiceMessage?: unknown;
    locationMessage?: { degreesLatitude: number; degreesLongitude: number };
    contactMessage?: { displayName: string; vcard?: string };
    extendedTextMessage?: { text: string };
  };
  messageTimestamp?: number;
  pushName?: string;
}

// -----------------------------------------------------------------------------
// WhatsApp Bot Class
// -----------------------------------------------------------------------------

export class WhatsAppBot extends BaseBot {
  private socket: WASocket | null = null;
  private store: ReturnType<typeof makeInMemoryStore> | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 5;

  constructor(botId: string, phoneNumberId: string, accessToken: string) {
    // For WhatsApp Cloud API, we use phoneNumberId as token
    super(botId, 'whatsapp' as Platform, accessToken);
  }

  // -------------------------------------------------------------------------
  // Lifecycle Methods
  // -------------------------------------------------------------------------

  async start(): Promise<void> {
    if (this._isStarted) {
      this.log.warn('WhatsApp bot already started');
      return;
    }

    try {
      // For WhatsApp Cloud API, we don't need to run a socket
      // Instead, we receive webhooks
      this._isStarted = true;
      this._isReady = true;

      this.log.info('WhatsApp bot started (Cloud API mode)');
    } catch (error) {
      this.handleError(error, 'start');
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this._isStarted) {
      return;
    }

    try {
      if (this.socket) {
        await this.socket.logout();
        this.socket = null;
      }

      this._isStarted = false;
      this._isReady = false;

      this.log.info('WhatsApp bot stopped');
    } catch (error) {
      this.handleError(error, 'stop');
    }
  }

  // -------------------------------------------------------------------------
  // Message Methods (WhatsApp Cloud API)
  // -------------------------------------------------------------------------

  async sendMessage(
    chatId: string,
    text: string,
    options: SendMessageOptions = {}
  ): Promise<string> {
    // WhatsApp Cloud API uses phone number format
    try {
      const phoneNumber = this.formatPhoneNumber(chatId);
      const response = await this.sendWhatsAppCloudAPI(phoneNumber, text);

      this.log.debug({
        type: 'message_sent',
        chatId,
        length: text.length,
        msg: 'WhatsApp message sent successfully',
      });

      recordBotMessage(this.platform, this.botId, 'text', true);

      return response.messages?.[0]?.id || Date.now().toString();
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
    // WhatsApp doesn't support editing messages natively
    this.log.warn({ messageId, msg: 'WhatsApp does not support editing messages' });
  }

  async deleteMessage(chatId: string, messageId: string): Promise<void> {
    // WhatsApp Cloud API delete
    try {
      await this.deleteWhatsAppCloudAPIMessage(chatId, messageId);

      this.log.debug({
        type: 'message_deleted',
        chatId,
        messageId,
        msg: 'WhatsApp message deleted',
      });
    } catch (error) {
      this.handleError(error, 'delete_message');
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Webhook Handler
  // -------------------------------------------------------------------------

  async handleWebhook(payload: unknown): Promise<void> {
    try {
      const data = payload as Record<string, unknown>;

      const entry = data.entry as Array<{ id: string; changes: unknown[] }>;
      if (!entry || entry.length === 0) {
        return;
      }

      for (const e of entry) {
        const changes = e.changes;
        if (!changes) continue;

        for (const change of changes) {
          const value = change.value as Record<string, unknown>;

          // Handle messages
          if (change.field === 'messages') {
            await this.handleIncomingMessage(value, e.id);
          }

          // Handle message status updates
          if (change.field === 'message_status') {
            // Could track delivery/read receipts here
          }
        }
      }
    } catch (error) {
      this.handleError(error, 'handle_webhook');
    }
  }

  private async handleIncomingMessage(
    value: Record<string, unknown>,
    phoneNumberId: string
  ): Promise<void> {
    const messages = value.messages as Array<{ from: string; id: string; timestamp: string; type: string; text?: Record<string, unknown>; image?: Record<string, unknown>; video?: Record<string, unknown>; document?: Record<string, unknown>; audio?: Record<string, unknown>; voice?: Record<string, unknown>; location?: Record<string, unknown>; contact?: Record<string, unknown> }>;

    if (!messages || messages.length === 0) {
      return;
    }

    for (const message of messages) {
      const messageType = this.parseWhatsAppMessageType(message.type);
      const content = this.extractWhatsAppContent(message);
      const userId = message.from;

      this.emitMessage({
        platform: 'whatsapp' as Platform,
        botId: this.botId,
        userId,
        messageId: message.id,
        chatId: message.from,
        type: messageType,
        content,
        metadata: {
          raw: message,
          phoneNumberId,
        },
        timestamp: new Date(parseInt(message.timestamp) * 1000),
      });
    }
  }

  // -------------------------------------------------------------------------
  // User Methods
  // -------------------------------------------------------------------------

  async getUserInfo(userId: string): Promise<User | null> {
    try {
      // For WhatsApp Cloud API, we would fetch user info from the API
      // For now, return minimal info
      return {
        id: userId,
        platform: 'whatsapp' as Platform,
        platformUserId: userId,
        phoneNumber: userId,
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

  private parseWhatsAppMessageType(type: string): MessageType {
    const typeMap: Record<string, MessageType> = {
      text: MessageType.TEXT,
      image: MessageType.PHOTO,
      video: MessageType.VIDEO,
      document: MessageType.DOCUMENT,
      audio: MessageType.AUDIO,
      voice: MessageType.VOICE,
      location: MessageType.LOCATION,
      contacts: MessageType.CONTACT,
    };

    return typeMap[type] || MessageType.TEXT;
  }

  private extractWhatsAppContent(message: Record<string, unknown>): string {
    if (message.text && typeof message.text === 'object') {
      return (message.text as { body?: string })?.body || '';
    }
    if (message.image && typeof message.image === 'object') {
      return (message.image as { caption?: string })?.caption || '[Image]';
    }
    if (message.video && typeof message.video === 'object') {
      return (message.video as { caption?: string })?.caption || '[Video]';
    }
    if (message.document && typeof message.document === 'object') {
      const doc = message.document as { caption?: string; filename?: string };
      return doc.caption || `[Document: ${doc.filename || 'file'}]`;
    }
    if (message.audio) return '[Audio]';
    if (message.voice) return '[Voice]';
    if (message.location && typeof message.location === 'object') {
      const loc = message.location as { latitude?: number; longitude?: number };
      return `[Location: ${loc.latitude}, ${loc.longitude}]`;
    }
    if (message.contact) return '[Contact]';
    return '[Unsupported message type]';
  }

  private formatPhoneNumber(phone: string): string {
    // Ensure phone number is in correct format for WhatsApp API
    return phone.replace(/[^0-9]/g, '');
  }

  // -------------------------------------------------------------------------
  // WhatsApp Cloud API Methods
  // -------------------------------------------------------------------------

  private async sendWhatsAppCloudAPI(
    to: string,
    text: string
  ): Promise<Record<string, unknown>> {
    const config = (await import('../../config/index.js')).config;
    const whatsappConfig = config.get('whatsapp');

    const url = `https://graph.facebook.com/v19.0/${whatsappConfig.phoneNumberId}/messages`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${whatsappConfig.accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: to.replace('+', ''),
        type: 'text',
        text: {
          body: text,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`WhatsApp API error: ${error}`);
    }

    return await response.json();
  }

  private async deleteWhatsAppCloudAPIMessage(
    chatId: string,
    messageId: string
  ): Promise<void> {
    const config = (await import('../../config/index.js')).config;
    const whatsappConfig = config.get('whatsapp');

    const url = `https://graph.facebook.com/v19.0/${messageId}`;

    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${whatsappConfig.accessToken}`,
      },
    });
  }

  // -------------------------------------------------------------------------
  // Health Check
  // -------------------------------------------------------------------------

  async healthCheck(): Promise<{ healthy: boolean; details?: Record<string, unknown> }> {
    return {
      healthy: this._isStarted,
      details: {
        isStarted: this._isStarted,
        isReady: this._isReady,
        mode: 'cloud-api',
      },
    };
  }
}
