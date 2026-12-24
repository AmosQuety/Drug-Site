# PharmaSearch Backend

A Node.js/Express API serving as the orchestration layer between the frontend and Supabase.

## 🛡️ Core Responsibilities

### 1. API Services
*   **Search Engine**: The `search_drugs` database function: full-text plus typo-tolerant (trigram) matching on brand and generic names, leaving out expired stock and hidden suppliers.
*   **Management API**: CRUD operations for medicine listings.
*   **Profile Management**: Handling user records and verification status.

### 2. Security & Verification
*   **Auth Middleware**: Token validation via Supabase JWTs. Writes run as the signed-in user, so Row Level Security applies.
*   **RBAC (Role Based Access Control)**: Roles and approval status come from `app_metadata`, which users cannot edit.
*   **Verification Gates**: Logic to restrict medicine posting to `approved` wholesalers only.
*   **Data Integrity**: Automatic timestamping and cleanup.

### 3. Database Management (Supabase)
*   **Remote Database**: PostgreSQL via Supabase.
*   **RLS Policies**: Row Level Security to ensure wholesalers only manage their own data.
*   **FTS Vector**: Custom search vector including Brand, Generic, and Manufacturer fields.

## 🛠️ Tech Stack
*   **Runtime**: Node.js
*   **Framework**: Express.js
*   **Database**: Supabase (PostgreSQL)
*   **Security**: Helmet, CORS, JWT
*   **Environment**: Dotenv

## 📦 Setup & Installation
1.  `cd backend`
2.  `npm install`
3.  Configure `.env`:
    *   `SUPABASE_URL`
    *   `SUPABASE_ANON_KEY`
    *   `SUPABASE_SERVICE_ROLE_KEY` (for admin operations)
4.  `node index.js`
5.  `npm test` runs the API tests (no Supabase needed).

## 🧭 Code layout
*   `index.js`: loads `.env` and starts the server.
*   `src/app.js`: all routes and middleware (`createApp()`).
*   `src/validation.js`: listing, search and CSV checks.
*   `scripts/import_drugs.js`: CSV bulk import, `node scripts/import_drugs.js <file.csv> <supplier_user_id>`.
