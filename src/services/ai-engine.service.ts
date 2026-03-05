// =============================================================================
// Lumora Bots - AI Engine Service
// =============================================================================

import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { aiEngineRequests, aiEngineDuration } from '../utils/metrics.js';
import { Errors } from '../utils/errors.js';
import type { AIEngineRequest, AIEngineResponse } from '../types/index.js';

// -----------------------------------------------------------------------------
// Service Class
// -----------------------------------------------------------------------------

class AIEngineService {
  private readonly baseUrl: string;
  private readonly timeout: number;
  private readonly maxRetries: number;
  private readonly retryDelay: number;
  private readonly enabled: boolean;
  private readonly mockResponses: boolean;

  constructor() {
    const aiConfig = config.get('aiEngine');
    const devConfig = config.get('development');

    this.baseUrl = aiConfig.apiUrl;
    this.timeout = aiConfig.timeout;
    this.maxRetries = aiConfig.maxRetries;
    this.retryDelay = aiConfig.retryDelay;
    this.enabled = aiConfig.enabled;
    this.mockResponses = devConfig.mockAiResponses;
  }

  // -------------------------------------------------------------------------
  // Public Methods
  // -------------------------------------------------------------------------

  /**
   * Send a message to the AI Engine for processing
   */
  async processMessage(request: AIEngineRequest): Promise<AIEngineResponse> {
    if (!this.enabled) {
      throw Errors.serviceUnavailable('AI Engine');
    }

    if (this.mockResponses) {
      return this.getMockResponse(request);
    }

    const startTime = Date.now();

    try {
      const response = await this.withRetry(() =>
        this.fetchWithTimeout('/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            session_id: request.sessionId,
            platform: request.platform,
            user_id: request.userId,
            message: request.message,
            context: request.context,
            message_history: request.messageHistory.slice(-10), // Last 10 messages
            stream: false,
          }),
        })
      );

      const duration = Date.now() - startTime;
      aiEngineDuration.labels({ endpoint: 'chat', status: 'success' }).observe(duration / 1000);
      aiEngineRequests.labels({ endpoint: 'chat', status: 'success' }).inc();

      return await this.parseResponse(response);
    } catch (error) {
      const duration = Date.now() - startTime;
      aiEngineDuration.labels({ endpoint: 'chat', status: 'error' }).observe(duration / 1000);
      aiEngineRequests.labels({ endpoint: 'chat', status: 'error' }).inc();

      logger.error({
        err: error,
        userId: request.userId,
        platform: request.platform,
        msg: 'AI Engine request failed',
      });

      throw Errors.serviceUnavailable('AI Engine');
    }
  }

  /**
   * Stream a response from the AI Engine (for real-time responses)
   */
  async *streamMessage(request: AIEngineRequest): AsyncGenerator<string, void, unknown> {
    if (!this.enabled) {
      throw Errors.serviceUnavailable('AI Engine');
    }

    if (this.mockResponses) {
      const mock = this.getMockResponse(request);
      const words = mock.response.split(' ');
      for (const word of words) {
        yield word + ' ';
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return;
    }

    const startTime = Date.now();

    try {
      const response = await this.withRetry(() =>
        this.fetchWithTimeout('/v1/chat/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            session_id: request.sessionId,
            platform: request.platform,
            user_id: request.userId,
            message: request.message,
            context: request.context,
            message_history: request.messageHistory.slice(-10),
            stream: true,
          }),
        })
      );

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;

          const data = trimmed.slice(5); // Remove 'data:' prefix

          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data);
            if (parsed.content) {
              yield parsed.content;
            }
          } catch {
            // Skip invalid JSON lines
          }
        }
      }

      const duration = Date.now() - startTime;
      aiEngineDuration.labels({ endpoint: 'stream', status: 'success' }).observe(duration / 1000);
      aiEngineRequests.labels({ endpoint: 'stream', status: 'success' }).inc();
    } catch (error) {
      const duration = Date.now() - startTime;
      aiEngineDuration.labels({ endpoint: 'stream', status: 'error' }).observe(duration / 1000);
      aiEngineRequests.labels({ endpoint: 'stream', status: 'error' }).inc();

      logger.error({
        err: error,
        userId: request.userId,
        msg: 'AI Engine stream failed',
      });

      throw Errors.serviceUnavailable('AI Engine');
    }
  }

  /**
   * Analyze market data for a given token/pair
   */
  async analyzeMarket(params: {
    token?: string;
    pair?: string;
    timeframe?: string;
    indicators?: string[];
  }): Promise<{
    analysis: string;
    sentiment: 'bullish' | 'bearish' | 'neutral';
    signals: string[];
    riskLevel: 'low' | 'medium' | 'high';
  }> {
    if (!this.enabled) {
      throw Errors.serviceUnavailable('AI Engine');
    }

    try {
      const response = await this.fetchWithTimeout('/v1/analyze/market', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      return await response.json();
    } catch (error) {
      logger.error({ err: error, params, msg: 'Market analysis failed' });
      throw Errors.serviceUnavailable('AI Engine');
    }
  }

  /**
   * Check if the AI Engine is available
   */
  async healthCheck(): Promise<boolean> {
    if (!this.enabled) {
      return false;
    }

    try {
      const response = await this.fetchWithTimeout('/health', {
        method: 'GET',
      });

      return response.ok;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Private Methods
  // -------------------------------------------------------------------------

  private async fetchWithTimeout(
    path: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;

        if (attempt < this.maxRetries) {
          const delay = this.retryDelay * Math.pow(2, attempt);
          logger.debug({ attempt, delay, msg: 'Retrying AI Engine request' });
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError;
  }

  private async parseResponse(response: Response): Promise<AIEngineResponse> {
    const data = await response.json();

    return {
      response: data.response || data.content || data.message || '',
      intent: data.intent,
      entities: data.entities,
      actions: data.actions || [],
      suggestedReplies: data.suggestedReplies || [],
    };
  }

  private getMockResponse(request: AIEngineRequest): AIEngineResponse {
    const message = request.message.toLowerCase();

    // Greeting responses
    if (message.match(/^(hi|hello|hey|halo|hai)/)) {
      return {
        response: `Hello! I'm Lumora, your AI trading assistant. How can I help you today? I can assist with:\n\n• Market analysis\n• Trading signals\n• Portfolio insights\n• Price alerts\n• Strategy configuration`,
        intent: 'greeting',
        entities: {},
        suggestedReplies: [
          'Analyze BTC/USDT',
          'What are the top gainers today?',
          'Set a price alert for ETH',
        ],
      };
    }

    // Market analysis
    if (message.includes('analyze') || message.includes('analysis') || message.includes('outlook')) {
      const tokenMatch = message.match(/([A-Z]{2,10})/);
      const token = tokenMatch ? tokenMatch[1] : 'BTC';

      return {
        response: `**${token}/USDT Analysis**\n\nBased on current market data:\n\n• **Trend**: Bullish momentum building\n• **Support**: $${(Math.random() * 50000 + 20000).toFixed(2)}\n• **Resistance**: $${(Math.random() * 50000 + 60000).toFixed(2)}\n• **Volume**: ${Math.floor(Math.random() * 2 + 0.5).toFixed(1)}B (24h)\n\nThe RSI indicates ${Math.random() > 0.5 ? 'oversold conditions - potential bounce' : 'overbought conditions - consolidation possible'}.\n\nWould you like me to set up alerts or execute a trade?`,
        intent: 'market_analysis',
        entities: { token },
        actions: [
          {
            type: 'analysis',
            params: { token },
          },
        ],
        suggestedReplies: [
          `Set alert when ${token} drops 5%`,
          `What's the entry point?`,
          `Show me trading signals`,
        ],
      };
    }

    // Price queries
    if (message.includes('price') || message.includes('how much')) {
      const tokenMatch = message.match(/([A-Z]{2,10})/);
      const token = tokenMatch ? tokenMatch[1] : 'BTC';
      const price = (Math.random() * 50000 + 20000).toFixed(2);

      return {
        response: `Current ${token} Price: $${price}\n\n24h Change: ${Math.random() > 0.5 ? '+' : '-'}${(Math.random() * 10).toFixed(2)}%\n24h Volume: $${(Math.random() * 5 + 0.5).toFixed(2)}B\n\nWould you like detailed analysis or trading signals?`,
        intent: 'price_query',
        entities: { token },
        suggestedReplies: [
          `Analyze ${token}`,
          `Show trading signals`,
          `Set price alert`,
        ],
      };
    }

    // Trading signals
    if (message.includes('signal') || message.includes('trade')) {
      return {
        response: `**Latest Trading Signals**\n\n🟢 **BTC/USDT** - LONG\nEntry: $68,500\nTarget: $72,000\nStop: $67,200\n\n🟡 **ETH/USDT** - WAIT\nConsolidation zone. Wait for breakout.\n\n🔴 **SOL/USDT** - SHORT\nEntry: $145\nTarget: $138\nStop: $148\n\n*Risk Level: Medium*`,
        intent: 'trading_signals',
        entities: {},
        actions: [
          { type: 'trade', params: { pair: 'BTC/USDT', side: 'LONG' } },
        ],
        suggestedReplies: [
          'Execute BTC trade',
          'Show more signals',
          'What\'s the risk level?',
        ],
      };
    }

    // Alert related
    if (message.includes('alert') || message.includes('notify')) {
      return {
        response: `I can set up price alerts for you. Here's how:\n\n**Price Alert**\n\"Alert me when BTC drops below $65,000\"\n\n**Percentage Alert**\n\"Notify if ETH rises 10%\"\n\n**Volume Alert**\n\"Tell me when SOL volume doubles\"\n\nWhat alert would you like me to set?`,
        intent: 'alert_setup',
        entities: {},
        suggestedReplies: [
          'Alert when BTC drops 5%',
          'Notify if ETH breaks $4,000',
          'Set volume alert for SOL',
        ],
      };
    }

    // Portfolio queries
    if (message.includes('portfolio') || message.includes('holdings') || message.includes('balance')) {
      return {
        response: `**Your Portfolio Summary**\n\nTotal Value: $12,450.32\n24h PnL: +$234.50 (+1.92%)\n\n**Holdings:**\n• BTC: 0.0521 ($3,567.45)\n• ETH: 1.245 ($3,218.90)\n• USDT: 5,664.97\n\n**Allocation:**\n• 29% BTC\n• 26% ETH\n• 45% USDT\n\nYour portfolio is ${Math.random() > 0.5 ? 'well-diversified' : 'concentrated in stablecoins'}. Would you like rebalancing suggestions?`,
        intent: 'portfolio_query',
        entities: {},
        suggestedReplies: [
          'Rebalance portfolio',
          'Show performance history',
          'What should I buy?',
        ],
      };
    }

    // Help
    if (message.includes('help') || message.includes('what can you')) {
      return {
        response: `**Lumora Trading Assistant**\n\nI can help you with:\n\n📊 **Market Analysis**\n• Token price and trends\n• Technical indicators\n• Market sentiment\n\n💱 **Trading**\n• Execute trades\n• Trading signals\n• Stop-loss/take-profit\n\n🔔 **Alerts**\n• Price alerts\n• Percentage moves\n• Volume spikes\n\n💼 **Portfolio**\n• View holdings\n• Track performance\n• Rebalancing\n\nJust ask me anything! Example: \"Analyze BTC\" or \"What's the ETH price?\"`,
        intent: 'help',
        entities: {},
        suggestedReplies: [
          'Analyze BTC',
          'Show my portfolio',
          'Give me trading signals',
        ],
      };
    }

    // Default response
    return {
      response: `I understand you're asking about: "${request.message}"\n\nI can help you with:\n• Market analysis and price queries\n• Trading signals and execution\n• Price alerts\n• Portfolio management\n\nCould you rephrase your request? For example:\n• "What's the BTC price?"\n• "Analyze ETH/USDT"`,
      intent: 'unknown',
      entities: {},
      suggestedReplies: [
        'Analyze BTC',
        'Show trading signals',
        'Help',
      ],
    };
  }
}

// -----------------------------------------------------------------------------
// Export Singleton
// ----------------------------------------------------------------------------

export const aiEngineService = new AIEngineService();
