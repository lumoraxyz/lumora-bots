# Contributing to Lumora Bots

Thank you for your interest in contributing to Lumora Bots! This document provides guidelines and instructions for contributing.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Coding Standards](#coding-standards)
- [Testing Guidelines](#testing-guidelines)
- [Commit Conventions](#commit-conventions)
- [Pull Request Process](#pull-request-process)

## Code of Conduct

- Be respectful and inclusive
- Provide constructive feedback
- Focus on what is best for the community
- Show empathy towards other community members

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+ or pnpm 8+
- Docker (for local MongoDB, Redis, Kafka)
- Git

### Setup Development Environment

1. Fork the repository
2. Clone your fork:
   ```bash
   git clone https://github.com/your-username/lumora-bots.git
   cd lumora-bots
   ```

3. Install dependencies:
   ```bash
   npm install
   ```

4. Copy environment template:
   ```bash
   cp .env.example .env
   ```

5. Start local services:
   ```bash
   docker-compose up -d
   ```

6. Run the development server:
   ```bash
   npm run dev
   ```

## Development Workflow

1. Create a new branch for your feature:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. Make your changes following our coding standards

3. Test your changes:
   ```bash
   npm run test
   npm run typecheck
   npm run lint
   ```

4. Commit your changes following our commit conventions

5. Push to your fork:
   ```bash
   git push origin feature/your-feature-name
   ```

6. Create a pull request

## Coding Standards

### TypeScript

- Use strict TypeScript settings
- Avoid `any` types
- Use proper type definitions
- Add JSDoc comments for public APIs

### Code Style

- Use 2 spaces for indentation
- Use single quotes for strings
- Use semicolons
- Follow functional programming patterns where appropriate

### File Organization

```
src/
├── api/v1/           # API route handlers
├── bots/             # Platform bot implementations
├── core/             # Core business logic
├── middleware/       # Express/Fastify middleware
├── services/         # Service layer
├── types/            # TypeScript type definitions
├── utils/            # Utility functions
└── config/           # Configuration
```

### Naming Conventions

- Files: `kebab-case.ts`
- Classes: `PascalCase`
- Functions/Variables: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- Private members: prefixed with `_`

## Testing Guidelines

### Unit Tests

- Write unit tests for all public functions
- Use Jest as the test framework
- Mock external dependencies
- Aim for >80% code coverage

### Integration Tests

- Test API endpoints
- Test bot interactions
- Use test database

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage

# Run only unit tests
npm run test:unit

# Run only integration tests
npm run test:integration
```

## Commit Conventions

We use conventional commits format:

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Build process or auxiliary tool changes

### Examples

```
feat(telegram): add support for inline keyboards

fix(webhook): handle WhatsApp webhook verification errors

docs(readme): update installation instructions

test(bots): add unit tests for Discord bot
```

## Pull Request Process

1. Ensure your code passes all tests
2. Update documentation if needed
3. Add tests for new features
4. Ensure your commit messages follow our conventions
5. Squash commits if necessary
6. Provide a clear description of changes

### PR Title Format

Use the same format as commits:

```
feat(telegram): add support for inline keyboards
fix(webhook): handle WhatsApp webhook verification errors
```

### PR Description

Include:
- Summary of changes
- Motivation for the change
- Related issues
- Breaking changes (if any)
- Screenshots (for UI changes)
- Testing instructions

## Review Process

1. Automated checks must pass
2. At least one maintainer approval required
3. Address all review comments
4. Squash commits on final approval

## Questions?

Feel free to open an issue or reach out to the maintainers.
