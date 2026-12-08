# WiFi Guard Backend (Phase 4)

Production-structured Node.js + Express + TypeScript backend for **WiFi Guard**.

## Architecture

- `src/config/` — Environment loading (`env.ts`) and server-only Supabase admin client (`supabase.ts`).
- `src/middleware/` — Server-side JWT verification & RBAC (`auth.ts`), rate limiters (`rateLimiters.ts`), centralized error handler (`errorHandler.ts`).
- `src/validators/` — Zod validation schemas for params, query strings, pagination, date ranges, and bodies (`schemas.ts`).
- `src/controllers/` — Request handlers for Auth, Devices, Network, Logs/Audit, and User role management.
- `src/services/` — Business logic, token/session verification (`authService.ts`), append-only audit logger (`auditService.ts`), device & network data access.
- `src/sockets/` — Authenticated Socket.IO hub with room-based authorization (`socketServer.ts`).
- `src/utils/` — Typed HTTP error classes (`errors.ts`) and secret-redacting logger (`logger.ts`).

## Setup & Commands

1. Copy `.env.example` to `.env` inside `backend/` and configure `SUPABASE_SECRET_KEY` locally.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run typecheck and build:
   ```bash
   npm run typecheck
   npm run build
   ```
4. Run automated Jest test suite:
   ```bash
   npm test
   ```
5. Start development server:
   ```bash
   npm run dev
   ```
