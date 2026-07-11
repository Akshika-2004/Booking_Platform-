# Booking Platform API

A REST API built with **NestJS** and **TypeORM** for managing services and customer bookings — built as the technical assessment for the EN2H Software Engineer Intern (NestJS) role.

## Project Overview

The API lets authenticated staff manage a catalog of bookable **services**, while customers can create **bookings** against those services without needing an account. It covers JWT authentication, full CRUD for services, booking lifecycle management, and the business rules described in the assessment brief (past-date prevention, duplicate-slot prevention, status-transition enforcement).

The project is designed to run against **either PostgreSQL or SQLite**, toggled entirely through environment variables, so it's easy to run locally without installing Postgres, while still being production-ready against Postgres.

### Tech stack

- **Framework:** NestJS + TypeScript
- **ORM:** TypeORM (migrations, not `synchronize`)
- **Auth:** Passport.js + JWT, bcrypt password hashing
- **Validation:** class-validator / class-transformer, global `ValidationPipe`
- **Docs:** Swagger / OpenAPI at `/api/docs`
- **Databases:** PostgreSQL (preferred/production) or SQLite (dev/testing)
- **Testing:** Jest (unit tests for all service layers)
- **Containerization:** Docker + docker-compose (API + Postgres)

## Project Structure

```
src/
├── auth/                # Register/login, JWT strategy, guards
│   ├── decorators/
│   ├── dto/
│   ├── guards/
│   └── strategies/
├── users/                # User entity + module
│   └── entities/
├── services/             # Service CRUD (JWT-protected)
│   ├── dto/
│   └── entities/
├── bookings/              # Booking creation + management + business rules
│   ├── dto/
│   └── entities/
├── common/                # Shared DTOs and the global exception filter
│   ├── dto/
│   └── filters/
├── config/                 # Environment-driven TypeORM config
├── database/
│   ├── data-source.ts      # CLI data source used for migrations
│   └── migrations/
├── app.module.ts
└── main.ts
```

## Installation Steps

**Prerequisites:** Node.js 18+ and npm. PostgreSQL is only required if you choose `DB_TYPE=postgres`.

```bash
# 1. Clone the repository
git clone <repo-url>
cd booking-platform

# 2. Install dependencies
npm install

# 3. Copy the example environment file and adjust as needed
cp .env.example .env
```

## Environment Variables

All configuration lives in `.env` (see `.env.example`):

| Variable          | Description                                            | Default                          |
| ----------------- | -------------------------------------------------------| --------------------------------- |
| `PORT`            | Port the API listens on                                | `3000`                            |
| `NODE_ENV`        | Environment name                                       | `development`                     |
| `DB_TYPE`         | `postgres` or `sqlite`                                 | `sqlite`                          |
| `DB_HOST`         | Postgres host (used when `DB_TYPE=postgres`)           | `localhost`                       |
| `DB_PORT`         | Postgres port                                          | `5432`                            |
| `DB_USERNAME`     | Postgres username                                      | `postgres`                        |
| `DB_PASSWORD`     | Postgres password                                      | `postgres`                        |
| `DB_DATABASE`     | Postgres database name                                 | `booking_platform`                |
| `DB_SQLITE_PATH`  | SQLite file path (used when `DB_TYPE=sqlite`)          | `db/booking-platform.sqlite`      |
| `JWT_SECRET`      | Secret used to sign access JWTs                         | *(change in production)*          |
| `JWT_EXPIRES_IN`  | Access JWT expiry                                       | `1d`                               |
| `JWT_REFRESH_SECRET` | Secret used to sign refresh tokens                   | *(change in production)*          |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token expiry                            | `7d`                               |

## Database Setup

### Option A — SQLite (fastest, no setup)

Leave `DB_TYPE=sqlite` in `.env`. A file-based database will be created automatically at the path in `DB_SQLITE_PATH` the first time migrations run.

### Option B — PostgreSQL

1. Create a database matching `DB_DATABASE`.
2. Set `DB_TYPE=postgres` in `.env` and fill in your Postgres credentials.

Both paths use the same TypeORM entities and the same codebase — nothing else changes. Cross-database compatibility was a deliberate design choice: raw queries use `LOWER()`/`LIKE` for case-insensitive search instead of Postgres-only `ILIKE`, so search/filtering behaves identically on both databases.

## Running Migrations

Migrations are the source of truth for the schema (no `synchronize: true` in any environment).

```bash
# Apply all pending migrations
npm run migration:run

# Revert the most recent migration
npm run migration:revert

# Generate a new migration after changing an entity
npm run migration:generate -- src/database/migrations/YourMigrationName
```

The migration CLI reads the same `.env` file as the app, so it automatically targets whichever database `DB_TYPE` points to.

## Running the Application

```bash
# Development (watch mode)
npm run start:dev

# Production build + run
npm run build
npm run start:prod
```

The API will be available at `http://localhost:3000` and Swagger docs at `http://localhost:3000/api/docs`.

## Running with Docker

`docker-compose.yml` spins up the API alongside a PostgreSQL container, runs migrations automatically on startup, then starts the server.

```bash
docker compose up --build
```

Environment variables can be overridden via a `.env` file in the project root (docker-compose reads it automatically) or exported in your shell before running `docker compose up`.

## Running Tests

```bash
# Unit tests
npm run test

# Unit tests with coverage
npm run test:cov

# End-to-end tests
npm run test:e2e
```

Unit tests cover the service layer for auth, services, and bookings — including all the business rules (past-date rejection, duplicate-slot rejection, status-transition enforcement). The project also includes end-to-end tests covering the core HTTP flows for authentication, service management, booking creation, duplicate-slot rejection, and booking cancellation/status enforcement.

## API Documentation

Interactive Swagger docs (with a "try it out" console and JWT bearer auth support) are served at:

```
GET /api/docs
```

### Endpoint summary

**Auth**
- `POST /auth/register` — create an account
- `POST /auth/login` — get an access token + refresh token
- `POST /auth/refresh` — rotate and get a new access token + refresh token
- `POST /auth/logout` — revoke refresh token (logout)

**Services** *(all require a Bearer token)*
- `POST /services` — create a service
- `GET /services` — list services (paginated, searchable)
- `GET /services/:id` — get a service
- `PATCH /services/:id` — update a service
- `DELETE /services/:id` — delete a service

**Bookings**
- `POST /bookings` — create a booking (**public**, no auth required)
- `GET /bookings` — list bookings (auth required, paginated, filterable by `status`, searchable)
- `GET /bookings/:id` — get a booking (auth required)
- `PATCH /bookings/:id/status` — update booking status (auth required)
- `PATCH /bookings/:id/cancel` — cancel a booking (auth required)

## Business Rules Implemented

- A booking must belong to an existing service (`404` otherwise).
- Booking dates/times cannot be in the past (`400`).
- Cancelled or completed bookings are terminal — they cannot transition to any other status (`400`).
- A booking can only be marked `COMPLETED` once it has been `CONFIRMED` (see Assumptions below).
- Only authenticated users can manage services (create/update/delete/list/get).
- Customers can create bookings without authentication.
- Duplicate bookings for the same service, date, and time are rejected with `409`, unless the existing booking at that slot was cancelled.

## Assumptions Made

- **`COMPLETED` status:** The assignment's enum only lists `PENDING`, `CONFIRMED`, `CANCELLED`, but the business rule "cancelled bookings cannot be marked as completed" implies a `COMPLETED` state exists. I added `COMPLETED` to the enum and enforced that a booking must be `CONFIRMED` before it can become `COMPLETED`, and that both `CANCELLED` and `COMPLETED` are terminal states.
- **Service management scope:** "Get All Services" and "Get Service by ID" are listed under the block that says *"Authenticated users should be able to..."*, so all five service endpoints require a JWT, rather than making reads public.
- **Duplicate-slot detection:** A cancelled booking at a given service/date/time no longer blocks that slot — cancelling frees it up for a new booking.
- **UUIDs:** All entity primary keys are UUIDs rather than auto-incrementing integers, for safer public exposure (especially given `bookings` are creatable without auth).
- **Pagination:** All list endpoints (`GET /services`, `GET /bookings`) return `{ data, meta: { total, page, limit, totalPages, hasNextPage, hasPreviousPage, nextPage, previousPage } }`, defaulting to `page=1`, `limit=10`.

## Future Improvements

- Multi-device refresh session management (per-device refresh tokens)
- Role-based access control (e.g. distinguishing staff roles)
- Rate limiting on the public booking-creation endpoint to prevent abuse
- Postman collection export alongside the Swagger docs
- Soft deletes for services with existing bookings, instead of hard deletes
