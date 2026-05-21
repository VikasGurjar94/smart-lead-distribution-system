# Prowider — Mini Lead Distribution System

A production-grade lead distribution system built with Next.js, MongoDB, and Socket.IO.

## Features

- **Fair Lead Allocation**: Round-robin distribution with mandatory provider rules
- **Database-Level Constraints**: Compound unique indexes prevent duplicate leads
- **Concurrency Safety**: MongoDB transactions ensure correct allocation under load
- **Real-Time Dashboard**: Socket.IO-powered live updates without page refresh
- **Webhook Idempotency**: Processed webhook IDs are stored to prevent duplicate effects
- **Persistent State**: Round-robin pointer survives server restarts

## Tech Stack

- **Frontend**: Next.js 16 (App Router)
- **Backend**: Next.js API Routes + Custom Server
- **Database**: MongoDB with Mongoose
- **Real-Time**: Socket.IO
- **Deployment**: Node.js server

## Setup Instructions

### Prerequisites

- Node.js 18+
- MongoDB Atlas account (free tier works — transactions require replica set)

### 1. Clone the repository

```bash
git clone https://github.com/VikasGurjar94/smart-lead-distribution-system.git
cd smart-lead-distribution-system
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` and add your MongoDB Atlas connection string:

```
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/lead-distribution?retryWrites=true&w=majority
```

### 4. Seed the database

```bash
node --env-file=.env.local scripts/seed.js
```

This inserts:
- 3 Services (Service 1, Service 2, Service 3)
- 8 Providers (each with monthly quota of 10)
- 3 Allocation States (round-robin pools)

### 5. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Pages

| Route | Description |
|---|---|
| `/` | Home page with navigation |
| `/request-service` | Customer lead submission form |
| `/dashboard` | Provider dashboard with real-time updates |
| `/test-tools` | Webhook simulation and concurrency testing |

## Allocation Algorithm

### Mandatory Rules

| Service | Mandatory Providers | Round-Robin Pool |
|---------|-------------------|-----------------|
| Service 1 | Provider 1 | Providers 2, 3, 4 |
| Service 2 | Provider 5 | Providers 6, 7, 8 |
| Service 3 | Provider 1, Provider 4 | Providers 2, 3, 5, 6, 7, 8 |

### How It Works

1. For each new lead, identify the **mandatory providers** for that service
2. Check if mandatory providers have remaining monthly quota
3. Calculate remaining slots (target: 3 total providers per lead)
4. Use **persistent round-robin** to fill remaining slots from the service's pool
5. Skip providers who are over quota
6. All operations wrapped in a **MongoDB transaction** for concurrency safety

### Why Round-Robin (Not Random)?

- **Fairness**: Every eligible provider gets leads in order
- **Deterministic**: Same sequence regardless of timing
- **Persistent**: Round-robin pointer stored in `allocationStates` collection
- **Restart-Safe**: Server restarts don't reset the rotation

## Concurrency Handling

1. **Lead Duplicate Prevention**: Compound unique index `{ phone, serviceId }` at database level — even concurrent identical requests can't create duplicates
2. **Allocation Atomicity**: MongoDB transactions wrap the entire allocation operation (read state → select providers → create assignments → update counters → advance pointer)
3. **Webhook Idempotency**: `processedWebhooks` collection with unique index on `webhookId` — duplicate webhook calls return cached result

## Webhook Idempotency

The `/api/webhook/reset-quota` endpoint requires a `webhookId` parameter:

1. Before processing, check `processedWebhooks` collection for the ID
2. If found → return cached result (no duplicate effect)
3. If not found → process and atomically insert the webhook ID
4. Concurrent duplicate calls are caught by the unique index (error code 11000)

## Database Collections

| Collection | Purpose |
|---|---|
| `services` | 3 service types |
| `providers` | 8 providers with quota tracking |
| `leads` | Customer enquiries |
| `assignments` | Lead-to-provider mappings |
| `allocationstates` | Persisted round-robin pointers |
| `processedwebhooks` | Webhook idempotency tracking |

## Key Design Decisions

- **Custom server.js**: Required for Socket.IO WebSocket support alongside Next.js
- **Global Socket.IO instance**: Stored on `global._io` for API route access
- **Compound indexes**: Database-enforced uniqueness for leads and assignments
- **Quota by month**: `quotaResetMonth` field tracks which month the count belongs to
- **Upsert seeding**: Seed script is safe to run multiple times

---

Built for the Prowider Full Stack Developer Assessment.
