# Prowider — Smart Lead Distribution System Documentation

This document provides a comprehensive analysis and technical walkthrough of the setup, allocation algorithm, concurrency mechanisms, and webhook idempotency design of the Mini Lead Distribution System.

---

## 1. Setup Instructions

To get the application up and running locally, follow these steps:

### Prerequisites
- **Node.js**: Version 18 or higher.
- **MongoDB**: A MongoDB cluster (such as MongoDB Atlas). *Note: A replica set is required to support multi-document transactions. Standalone MongoDB connections will fall back to a non-transactional mode.*

### Step 1: Clone the Repository & Navigate
Clone the source code repository and change your current working directory to the project root:
```bash
git clone https://github.com/VikasGurjar94/smart-lead-distribution-system.git
cd smart-lead-distribution-system
```

### Step 2: Install Dependencies
Install all required Node.js packages using npm:
```bash
npm install
```

### Step 3: Configure Environment Variables
Copy the template environment file to create your local environment configuration:
```bash
cp .env.example .env.local
```
Open the `.env.local` file and replace the placeholder connection string with your active MongoDB Atlas connection URI:
```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/lead-distribution?retryWrites=true&w=majority
```

### Step 4: Seed the Database
Initialize the database with services, providers, and allocation pools by running the seed script:
```bash
node --env-file=.env.local scripts/seed.js
```
This script populates the database with:
- **3 Services**: (Service 1, Service 2, and Service 3)
- **8 Providers**: Initialized with a default monthly quota of `10` leads.
- **3 Allocation States**: Round-robin pools and pointers mapped to each service.

### Step 5: Start the Development Server
Launch the custom Next.js server with integrated Socket.IO support:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your web browser to access the application.

---

## 2. Explanation of the Allocation Algorithm

The system distributes leads in a structured, deterministic, and fair manner. The core engine is located in `lib/services/allocationService.js` and targets exactly **3 providers per lead** (or fewer if eligibility quotas are exhausted).

### Rules Matrix
The system dictates specific rules for mandatory providers and round-robin pools:

| Service ID | Service Name | Mandatory Providers | Round-Robin Pool Candidates |
| :---: | :--- | :--- | :--- |
| **1** | Service 1 | Provider 1 | Providers 2, 3, 4 |
| **2** | Service 2 | Provider 5 | Providers 6, 7, 8 |
| **3** | Service 3 | Providers 1, 4 | Providers 2, 3, 5, 6, 7, 8 |

### Step-by-Step Allocation Logic

```mermaid
graph TD
    A[New Lead Received] --> B[Retrieve Service ID]
    B --> C[Assign Mandatory Providers if under quota]
    C --> D{Total Assigned == 3?}
    D -- Yes --> H[Save Assignments & Update Quotas]
    D -- No --> E[Access Service Round-Robin State]
    E --> F[Select next candidates starting from currentIndex]
    F --> G[Assign eligible pool candidates until quota or pool exhausted]
    G --> I[Advance round-robin pointer by positions traversed]
    I --> H
    H --> J[Emit Real-time Update via Socket.IO]
```

1. **Evaluate Mandatory Providers**:
   - For the chosen service, retrieve its mandatory providers.
   - Check if their current monthly usage is strictly less than their monthly limit (`currentMonthLeadsCount < monthlyQuota`). If eligible, assign them to the lead.
2. **Calculate Remaining Slots**:
   - Set the remaining slots: `slots = 3 - assignedCount`.
3. **Select from Pool via Round-Robin**:
   - If slots are still open, read the service's current index (`currentIndex`) and candidate pool from the `allocationStates` collection.
   - Iterate through the pool list beginning at `currentIndex`.
   - **Verification Checks**: For each candidate provider, verify:
     1. They are not already assigned as a mandatory provider.
     2. They have remaining monthly quota (`currentMonthLeadsCount < monthlyQuota`).
   - If both checks pass, assign the provider and decrement the remaining slots.
4. **Advance the Rotation Pointer**:
   - The round-robin pointer is shifted forward by the number of elements checked (`attempts`) rather than just the number of successful picks:
     $$\text{newIndex} = (\text{currentIndex} + \text{attempts}) \bmod \text{poolLength}$$
   - This ensures fairness—if a provider is skipped because they are out of quota or already assigned, the index passes them so they do not block the rotation next time.
5. **Persist State & Increments**:
   - Update the `allocationStates` document with the `newIndex`.
   - For each assigned provider, insert a document into the `assignments` collection and increment their monthly assignment counter (`currentMonthLeadsCount`). If a new month has started, the system resets their count to `1` and updates `quotaResetMonth` to `"YYYY-MM"`.

---

## 3. Concurrency Handling

Concurrency safety is implemented at multiple levels to guarantee data consistency under heavy parallel loads.

### A. Database-Level Unique Indexes
Even if concurrent API requests bypass application checks, MongoDB enforces strict uniqueness at the write level:
- **Lead Duplicate Prevention**:
  A compound unique index on the `leads` collection ensures a client cannot submit duplicate leads:
  ```javascript
  LeadSchema.index({ phone: 1, serviceId: 1 }, { unique: true });
  ```
  If identical concurrent submissions occur, the database rejects the second write with a duplicate key error (code `11000`), which is caught by the API route to return a clean `409 Conflict` response.
- **Assignment Duplication Prevention**:
  A compound unique index on the `assignments` collection ensures a lead is never assigned to the same provider twice:
  ```javascript
  AssignmentSchema.index({ leadId: 1, providerId: 1 }, { unique: true });
  ```

### B. Transactional Atomicity
To prevent race conditions where two concurrent requests read the same round-robin index or allocate a lead to a provider whose quota is exactly at its limit, the system employs **MongoDB Transactions**:
- The allocation process is wrapped in `session.withTransaction(...)` in `lib/services/allocationService.js`.
- All operations (reading the provider's quota, fetching the round-robin index, creating assignment logs, updating provider counts, and moving the index pointer) occur as a single atomic unit.
- If a write conflict is detected (e.g., another thread modifies a provider or allocation state during the transaction), MongoDB aborts the transaction, preventing quota over-allocation or out-of-order pointer jumps.

---

## 4. Webhook Idempotency

Webhooks from payment gateways or external systems are prone to network retries, which leads to duplicate HTTP requests. The system secures the `/api/webhook/reset-quota` route using an **Idempotency Key / Unique Index Pattern**:

### Execution Workflow

```
[Webhook Request]
        │
        ▼
[Check processedWebhooks Collection]
        │
        ├─► (Exists) ──► [Return Cached Result]
        │
        └─► (Not Exists) 
                 │
                 ▼
     [Execute Quota Reset]
                 │
                 ▼
     [Insert processedWebhooks Document]
                 │
                 ├─► Success ──► [Return Result]
                 │
                 └─► Duplicate Key Error (11000) ──► [Return Cached Result]
```

1. **Unique Payload Key**:
   The webhook requires a unique `webhookId` parameter in the payload (acting as the idempotency key).
2. **Pre-Execution Check**:
   Before running the quota reset, the application queries the `processedWebhooks` collection for the provided `webhookId`:
   - If found, it returns the previously stored response object immediately without executing the reset logic.
3. **Execution & Atomic Record Creation**:
   - If not found, the system performs the reset: it updates all providers' `currentMonthLeadsCount` to `0` and sets their `monthlyQuota` to `10`.
   - Upon completion, it attempts to insert a record into the `processedWebhooks` collection containing the `webhookId`, the timestamp, and the action result.
4. **Handling Concurrent Webhook Collisions**:
   The `processedWebhooks` collection enforces a unique index on `webhookId`:
   ```javascript
   webhookId: { type: String, required: true, unique: true }
   ```
   If two duplicate webhook requests arrive at the exact same millisecond and bypass the pre-execution check simultaneously, both will execute the reset. However, when trying to insert the record, one will fail with a duplicate key error (`11000`). The service catches this exception and returns the cached result of the successful operation, maintaining safety and preventing side-effects.
