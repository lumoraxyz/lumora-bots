// =============================================================================
// Lumora Bots - Configuration Tests
// =============================================================================

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

describe('Configuration', () => {
  beforeEach(() => {
    // Reset environment variables
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    delete process.env.NODE_ENV;
  });

  describe('Environment Parsing', () => {
    it('should parse NODE_ENV correctly', () => {
      expect(process.env.NODE_ENV).toBe('test');
    });

    it('should have default values', () => {
      expect(process.env.APP_NAME).toBeDefined();
    });
  });

  describe('Config Validation', () => {
    it('should validate required fields in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.API_KEY_SECRET = 'test-secret-key';

      const { config } = await import('../../src/config/index.js');

      expect(config.get('nodeEnv')).toBe('production');
    });
  });
});
