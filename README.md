# PharmaSearch MVP 💊

PharmaSearch is a unified platform connecting pharmacists and medicine wholesalers across Uganda. It provides real-time medicine availability search with fuzzy matching, typo tolerance, and a streamlined wholesaler verification system.

## 🏗️ Repository Structure

This is a monorepo setup:
- `/frontend/drug-site`: React + Vite + TailwindCSS application.
- `/backend`: Node.js + Express API layer.
- `/supabase`: migrations and database tests (base schema in `supabase_schema.sql`).

## 🚀 Key Features

- **Autocomplete Search**: Typo-tolerant medicine search using PostgreSQL Trigrams.
- **Wholesaler Dashboard**: Inventory management and stock status updates.
- **Admin Command Center**: Business verification and license approval flow.
- **Mobile Responsive**: Fully optimized UI for pharmacists searching on mobile devices.

## 🛠️ Tech Stack

- **Frontend**: React, React Router, Lucide Icons, Axios.
- **Backend**: Node.js, Express, Helmet, Supabase-js.
- **Database**: Supabase (PostgreSQL) with Row Level Security (RLS).

## 🏁 Getting Started

### Prerequisites
- Node.js (v18+, CI uses v22)
- Supabase Account

### Setup

1. **Database** (Supabase SQL Editor), in this order:
   1. [supabase_schema.sql](./supabase_schema.sql)
   2. [buyer_features.sql](./buyer_features.sql)
   3. Every file in [supabase/migrations/](./supabase/migrations/), oldest first.
   4. Make your account the admin with the snippet at the top of [user_to_admin.sql](./user_to_admin.sql), then sign out and in again.

2. **Backend**:
   ```bash
   cd backend
   npm install
   cp .env.example .env   # then fill in your Supabase keys
   npm start
   ```

3. **Frontend**:
   ```bash
   cd frontend/drug-site
   npm install
   cp .env.example .env   # then fill in your Supabase URL and anon key
   npm run dev
   ```

### Tests

```bash
cd backend && npm test                    # API and validation tests
cd frontend/drug-site && npm test         # page and helper tests
PGURL=postgres://postgres@localhost:5432/postgres supabase/tests/run.sh   # database rules, needs Postgres 16
```

GitHub Actions runs all three on every pull request.

## 🔐 Roles and approval

- A person's role (`buyer`, `supplier` or `admin`) and a supplier's approval status (`pending`, `approved`, `rejected`) live in Supabase **app_metadata**. Only the backend's service role key can change it, so nobody can approve themselves from the browser.
- After sign-up, the app calls `POST /api/me/role` once. Buyers are approved straight away; suppliers start as `pending`.
- Only approved suppliers can add or edit listings. Listings of suppliers who are pending or rejected are hidden from search.
- Search never shows stock whose expiry date has passed (Kampala time).

## ⏰ Keeping the free tiers awake

`GET /api/health` checks the API and the database. Point a free uptime monitor (for example UptimeRobot or cron-job.org) at `https://<your-backend>/api/health` every 10 to 15 minutes. That keeps Render's free instance and the Supabase project from going to sleep.

The GitHub keepalive workflow also pings Supabase, but GitHub switches scheduled workflows off after 60 days with no commits. Re-enable it under **Actions → Supabase Keepalive** if that happens.

## 🌐 Deployment (Vercel)

Since this is a monorepo, you must tell Vercel which folder to build.

### 1. Frontend (React)
When creating a new project on Vercel:
- **Root Directory**: Set this to `frontend/drug-site`.
- **Build Command**: `npm run build` (Automatically detected).
- **Output Directory**: `dist` (Automatically detected).
- **Environment Variables**: Add your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- **Environment Variables**: Add `VITE_API_URL` and set it to your **backend URL** (e.g., `https://your-backend.onrender.com`).
- **Environment Variables** (optional): `VITE_SUPPORT_EMAIL` to show a "Need help?" link.

### 2. Backend (Express)
For the backend, we recommend a platform like **Railway**, **Render**, or **DigitalOcean** (since Vercel is primarily for frontend/serverless). 
- **Root Directory**: `backend`
- **Start Command**: `node index.js`
- **Environment Variables**: the three Supabase keys, plus `ALLOWED_ORIGINS` set to your frontend's address if it isn't `https://drug-site-three.vercel.app`.

## 📜 License
MVP Internal Use Only - PharmaSearch Team.
