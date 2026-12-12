# FamilyTrack deployment notes

## Managed web deployment

The project is initialized as a managed Webdev Web App with the React/Express/tRPC/Drizzle starter. Server and database resources are enabled. The production container uses the root `Dockerfile`, listens on the managed `PORT`, and exposes unauthenticated readiness at `/api/health`.

The default development process is `pnpm dev` on port 3000. The project is already attached to its managed runtime. The route manifest is served from `client/public/manus-routes.json` and must be kept in sync when client routes change.

The current database migration is checked in under `drizzle/0001_cold_boomerang.sql`. Apply future migrations with `pnpm db:migrate` after reviewing them. Development and published environments use the same managed database, so avoid destructive schema changes and test writes against isolated accounts.

## Authentication and secrets

Authentication uses the platform Manus OAuth contract. The browser receives only public platform configuration from `/api/platform/config.js`. The server reads the database connection and JWT verification material from runtime environment variables. Do not put `DATABASE_URL`, signing keys, service credentials or any future Android secrets in client code.

## Compatibility choice

The requested architecture named Supabase and PostgreSQL. This managed project uses Manus OAuth with a MySQL-compatible managed database because those are the platform-supported resources available to the initialized Webdev project. The schema includes the requested application entities. The current tracking procedures enforce authenticated ownership; group invitation and member authorization procedures remain a separate implementation step before production use. A Supabase deployment would need a dedicated adapter, Postgres migrations and equivalent RLS policies before switching providers.

## Android companion requirements

A production Android app should share this project’s authenticated backend contract. It must request runtime location permission, explain the purpose before requesting it, use a foreground service with a persistent notification while background sharing is active, provide clear Start and Stop controls, and stop accepting coordinates immediately after revocation. It should register an `android` device row and call the same session and location ingestion procedures with authenticated device credentials.

Build and sign the Android APK and AAB outside this Webdev web project with the Android toolchain. Test screen lock, app switching, Doze/battery restrictions, network interruption and reconnection on supported Android versions before store submission. Do not hide the notification or bypass operating-system permission prompts.

## Privacy operations

Sharing is disabled by default. Location data should be retained only for the configured period and deleted through an authenticated owner-controlled path. Notifications should describe membership or sharing events without putting coordinates into message text. Account deletion must remove or anonymize the user’s profile, devices, sessions and history according to the chosen retention policy.
