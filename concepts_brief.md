# Concepts Brief: Migrate Transport System to Vite + React + TypeScript SPA

## 1. Goal
Convert the `transport-system` application from **Next.js 16 (App Router + API Routes)** into a standalone **Vite + React + TypeScript** Single Page Application (SPA), backed by **Supabase** (`transport` schema, **RLS policies**, and **Supabase Edge Functions**).

## 2. Current State vs. Target State

| Layer | Current (Next.js) | Target (Vite SPA + Supabase) |
| :--- | :--- | :--- |
| **Build & Entry** | `next dev` / `next build`, `app/layout.tsx` | `vite` (`index.html`, `src/main.tsx`, `src/App.tsx`) |
| **Routing** | `app/*/page.tsx` + `useRouter` (`next/navigation`) | `react-router-dom` (`BrowserRouter`, `useNavigate`) |
| **Env Vars** | `NEXT_PUBLIC_SUPABASE_*`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_SCHEMA`, `VITE_GOOGLE_MAPS_API_KEY` |
| **Supabase Client** | `@supabase/ssr` (`client.ts`, `server.ts`) + `service.ts` | Single browser client `@supabase/supabase-js` with `db: { schema: import.meta.env.VITE_SUPABASE_SCHEMA \|\| 'transport' }` |
| **Auth & Session** | Cookie-based via `/api/auth/*` + `middleware.ts` | Client-side Supabase Auth (`signInWithPassword`, `signOut`, `onAuthStateChange`) |
| **Data Access** | 20 Next.js `app/api/**` routes using `SUPABASE_SERVICE_ROLE_KEY` | Direct Supabase client queries protected by **RLS policies** on `transport.*` |
| **Secret Operations** | `/api/qr/generate`, `/api/qr/validate` (`QR_SECRET` HMAC) | **Supabase Edge Functions** (`qr-generate`, `qr-validate`) with `QR_SECRET` in Edge secrets |
| **Password Reset Email** | `/api/auth/forgot-password` (`nodemailer` SMTP) | `supabase.auth.resetPasswordForEmail()` (or Edge Function if custom SMTP is required) |

## 3. Scope of Pages & Components
All 8 pages are already `'use client'` React + TypeScript components:
- `/` (`app/page.tsx`) — Login / role redirect
- `/admin` (`app/admin/page.tsx`) — Admin & Transport Head dashboard
- `/driver` (`app/driver/page.tsx`) — Driver trip & GPS console
- `/student` (`app/student/page.tsx`) — Student bus tracker & QR boarding
- `/parent` (`app/parent/page.tsx`) — Parent dashboard
- `/profile` (`app/profile/page.tsx`) — Profile, avatar upload, credentials
- `/forgot-password` & `/reset-password` — Password recovery

## 4. Key Architectural Decisions & Trade-offs
1. **RLS Policies Required**: Removing Next.js API routes means the browser queries `transport.*` tables directly with the user's JWT. Every table (`profiles`, `routes`, `stops`, `buses`, `trips`, `locations`, `attendance`, `alerts`, `parent_students`) must have `ENABLE ROW LEVEL SECURITY` and role-based `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies.
2. **No `SUPABASE_SERVICE_ROLE_KEY` in Frontend**: `service_role` keys must never be bundled in Vite (`VITE_*`). Admin actions (e.g., creating users/drivers) must either go through an Edge Function that verifies the caller's `admin` role or be done via Supabase Dashboard/scripts.
3. **QR Token Signing**: `QR_SECRET` stays server-side inside Supabase Edge Functions (`qr-generate` and `qr-validate`), called from the SPA via `supabase.functions.invoke(...)`.
4. **Pre-existing Issues to Clean Up**: Two unused/broken API files (`app/api/attendance/export/route.ts` and `app/api/sos/route.ts`) currently have syntax errors; their logic will be cleanly ported to client-side Supabase queries / CSV export.

## 5. Open Questions
1. For **forgot-password**, is Supabase's built-in `resetPasswordForEmail` acceptable, or do you specifically need custom `nodemailer` SMTP?
2. Should **admin user creation** (creating new drivers/students from `/admin`) be supported via an Edge Function, or only via Supabase Dashboard / seed scripts?
