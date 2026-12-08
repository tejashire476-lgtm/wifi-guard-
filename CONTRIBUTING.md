# Contributing to WiFi Guard

Thank you for contributing to **WiFi Guard**. Because this platform handles network infrastructure, user authentication, and consent-gated Android screen sharing, all contributions must adhere strictly to authorized, non-covert security design principles.

## Development Principles
1. **No Covert Access or Surveillance:** Every monitoring or screen-sharing feature must present transparent UI disclosure, explicit user approval, and visible active indicators.
2. **Never Commit Secrets:** Never commit `.env`, `.env.local`, `keystore.properties`, `.jks`/`.keystore`, private SSH keys, or Supabase `service_role` keys.
3. **Preserve Strict Boundaries:**
   - Do not weaken Row Level Security (`database/policies/`).
   - Keep `requireAuth`, RBAC (`requireRole`/`requirePermission`), and Zod `.strict()` schema validation intact.
   - Maintain Android `cleartextTrafficPermitted="false"` and mandatory `MediaProjection` permission flows.

## Pull Request Workflow
1. Create a focused feature/fix branch from `main`.
2. Run verification locally before submitting:
   - `cd backend && npm run typecheck && npm run build && npm test -- --forceExit`
   - `cd frontend && npm run typecheck && npm run build`
   - `cd android && .\gradlew.bat testDebugUnitTest` (when Android SDK 34 is available)
3. Update relevant documentation under `docs/` and record user-visible changes in `CHANGELOG.md`.
