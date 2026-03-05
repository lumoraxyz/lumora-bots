# Lumora Bots

> Multi-platform messaging bot services for the Lumora AI trading ecosystem

[![CI](https://github.com/lumoraxyz/lumora-bots/workflows/CI/badge.svg)](https://github.com/lumoraxyz/lumora-bots/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node Version](https://img.shields.io/node/v/%40lumora%2Fbots.svg)](https://github.com/lumoraxyz/lumora-bots)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue)](https://www.typescriptlang.org/)

## Overview

Lumora Bots provides a unified API for managing messaging bots across Telegram, WhatsApp, and Discord platforms. It serves as the conversational interface layer for the Lumora AI trading platform.

**Key Features:**

- 🤖 Multi-platform bot support (Telegram, WhatsApp, Discord)
- 🔐 API key authentication with rate limiting
- 📊 Prometheus metrics and health monitoring
- 💾 MongoDB & Redis for persistence and caching
- 🔄 Kafka integration for event-driven architecture
- 🎯 Type-safe TypeScript implementation

## Quick Start

### Prerequisites

- Node.js 20+
- Docker (for MongoDB, Redis, Kafka)

### Installation

```bash
# Clone the repository
git clone https://github.com/lumoraxyz/lumora-bots.git
cd lumora-bots

# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Edit .env with your configuration
nano .env
```

### Running Locally

```bash
# Start infrastructure services (MongoDB, Redis, Kafka)
docker-compose up -d

# Run in development mode
npm run dev

# Or build and run in production
npm run build
npm start
```

The API will be available at `http://localhost:8003`

## Configuration

Key environment variables (see `.env.example` for full list):

```env
# Application
NODE_ENV=development
API_PORT=8003

# Database
MONGODB_URI=mongodb://localhost:27017/lumora_bots
REDIS_URL=redis://localhost:6379/2

# Telegram Bot
TELEGRAM_ENABLED=true
TELEGRAM_BOT_TOKEN=your_bot_token_here

# WhatsApp Business API
WHATSAPP_ENABLED=false
WHATSAPP_ACCESS_TOKEN=your_access_token

# Discord Bot
DISCORD_ENABLED=false
DISCORD_BOT_TOKEN=your_discord_token

# AI Engine
AI_ENGINE_API_URL=http://localhost:8000
```

## API Documentation

### Authentication

Generate an API key:

```bash
curl -X POST http://localhost:8003/api/v1/auth/api-key \
  -H "Content-Type: application/json" \
  -d '{
    "telegramId": "user_123",
    "signature": "0x..."
  }'
```

Use the API key in subsequent requests:

```bash
curl -X GET http://localhost:8003/api/v1/auth/verify \
  -H "X-API-Key: lum_v1_your_api_key_here"
```

### Sending Messages

```bash
curl -X POST http://localhost:8003/api/v1/messages/send \
  -H "Content-Type: application/json" \
  -H "X-API-Key: lum_v1_your_api_key_here" \
  -d '{
    "platform": "telegram",
    "botId": "telegram-main",
    "userId": "user_123",
    "message": "Hello from Lumora!",
    "keyboard": {
      "inline_keyboard": [[
        { "text": "Analyze BTC", "callback_data": "analyze_btc" }
      ]]
    }
  }'
```

### Endpoints

| Route | Method | Description |
|-------|--------|-------------|
| `/health` | GET | Health check |
| `/ready` | GET | Readiness probe (K8s) |
| `/metrics` | GET | Prometheus metrics |
| `/api/v1/auth/api-key` | POST | Generate API key |
| `/api/v1/auth/verify` | GET | Verify API key |
| `/api/v1/bots/create` | POST | Create new bot |
| `/api/v1/bots/list` | GET | List bots |
| `/api/v1/bots/:botId` | GET | Get bot details |
| `/api/v1/messages/send` | POST | Send message |
| `/api/v1/messages/process` | POST | Process with AI |
| `/webhooks/telegram` | POST | Telegram webhook |
| `/webhooks/whatsapp` | POST | WhatsApp webhook |
| `/webhooks/discord` | POST | Discord interactions |

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Lumora Bots                         │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Telegram   │    │   WhatsApp   │    │   Discord    │  │
│  │     Bot      │    │     Bot      │    │     Bot      │  │
│  └──────┬───────┘    └──────┬───────┘    └──────┬───────┘  │
│         │                   │                   │           │
│         └───────────────────┼───────────────────┘           │
│                             ▼                               │
│                     ┌─────────────┐                         │
│                     │  Bot Manager│                         │
│                     └──────┬──────┘                         │
│                            ▼                                │
│  ┌──────────────────────────────────────────────────────┐  │
│  │                    Fastify API                       │  │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐   │  │
│  │  │   Auth   │  │   Bots   │  │     Messages     │   │  │
│  │  └──────────┘  └──────────┘  └──────────────────┘   │  │
│  └──────────────────────────────────────────────────────┘  │
│                            ▼                                │
│  ┌──────────────────────────────────────────────────────┐  │
│  │                    Services                          │  │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐   │  │
│  │  │   Cache  │  │ Database │  │   AI Engine      │   │  │
│  │  │ (Redis)  │  │(MongoDB) │  │  Integration     │   │  │
│  │  └──────────┘  └──────────┘  └──────────────────┘   │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Development

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Type checking
npm run typecheck

# Linting
npm run lint

# Format code
npm run format

# Build for production
npm run build
```

## Deployment

### Docker

```bash
# Build image
docker build -t lumora-bots .

# Run with docker-compose
docker-compose up -d

# Or run manually
docker run -p 8003:8003 \
  -e MONGODB_URI=mongodb://... \
  -e REDIS_URL=redis://... \
  lumora-bots
```

### Kubernetes

```bash
kubectl apply -f k8s/
```

## Monitoring

- **Health**: `GET /health`
- **Metrics**: `GET /metrics` (Prometheus format)
- **Logs**: Structured JSON via stdout

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

MIT © 2024 Lumora Team. See [LICENSE](LICENSE) for details.

---

**Lumora** - AI-Powered Crypto Trading Assistant

- Website: https://uselumora.xyz
- Twitter: [@lumoraxyz](https://twitter.com/lumoraxyz)
- Documentation: https://lumora-2.gitbook.io
