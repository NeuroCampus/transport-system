# Concepts Brief: HMS-Style UI Redesign for Transport System

## 1. Goal
Redesign the entire `transport-system` frontend to match the **Modern Enterprise Soft-Pastel Light Theme** and layout architecture of `/Users/pannagaja/Desktop/AMC/HMS` (documented in `HMS/FRONTEND_DESIGN_AND_ARCHITECTURE_SPEC.md` and `HMS/frontend/src/`).

## 2. HMS Visual Identity & Design Tokens
- **Canvas & Surfaces**:
  - Background: `#f0f4f8` / `bg-slate-50`
  - Cards & Panels: `bg-white rounded-3xl border border-slate-200/80 shadow-sm`
  - Typography: `Inter` (`text-slate-900` primary, `text-slate-500` / `text-slate-400` secondary)
- **Brand & Navigation Colors**:
  - Primary Hero Navy: `#0B1437`
  - Hero Gradient: `bg-gradient-to-r from-[#0B1437] to-[#082925]`
  - Sidebar Active Pill: `bg-[#0D3833] text-white`
  - Sidebar Inactive: `text-slate-500 hover:bg-slate-100`
- **Pastel `StatCard` Variants**:
  - `primary`: `bg-blue-50/90 text-[#0B1437] border-blue-200/80`
  - `secondary`: `bg-indigo-50/90 text-indigo-950 border-indigo-200/80`
  - `accent`: `bg-sky-50/90 text-sky-950 border-sky-200/80`
  - `muted`: `bg-slate-100/90 text-slate-900 border-slate-200/80`
- **Buttons**:
  - Primary Pill: `bg-[#0B1437] text-white font-bold rounded-full px-5 py-2.5 hover:bg-[#111f54]`
  - Secondary Emerald Pill: `bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 hover:bg-emerald-300`
  - Glass Hero Action: `bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full`
  - Outline Action: `bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl`

## 3. Structural Mapping (HMS → Transport System)

| HMS Component / Pattern | Transport System Target |
| :--- | :--- |
| `Sidebar.tsx` + `Header.tsx` + `AppShell` | Role-aware `AppShell` (`Sidebar` + `Header`) wrapping `/admin`, `/driver`, `/student`, `/parent`, `/profile` |
| `StatCard.tsx` | Shared `StatCard` component with mini bar-sparkline & pastel variants |
| `Login.tsx` (light split/card + forgot-password flow) | `LoginPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx` in HMS light theme |
| `AdminDashboard.tsx` (hero banner + 4 stat cards + charts/tables) | `AdminPage.tsx` (Overview, Fleet, Alerts, Attendance via sidebar nav or tabs) |
| `StudentDashboard.tsx` (hero banner + status cards + QR/actions) | `StudentPage.tsx` (Live Bus Map, QR Scanner modal, Check-in, Boarding History) |
| `WardenDashboard.tsx` / `GatePassScanner.tsx` | `DriverPage.tsx` (Trip Controls, Live GPS Map, Rotating QR Card, SOS, Boarding List) |
| `ParentPage.tsx` & `ProfilePage.tsx` | Redesigned with `rounded-3xl` white cards, `#0B1437` hero/buttons, and `StatusBadge` |
| `BusMap.tsx` | Updated to a clean light map style (Google Maps light / light slate SVG fallback) matching `bg-slate-50` |

## 4. Technical Rules Adopted from HMS
1. **Light Theme Default**: Remove `class="dark"` and `defaultTheme="dark"` so the app renders in the `#f0f4f8` light theme by default.
2. **Shadcn / Radix Primitives**: Use Radix/Shadcn UI components (`Dialog`, `Select`, `Tabs`, `Badge`) for overlays and controls rather than raw HTML `<select>` where applicable.
3. **Optional TanStack Query**: Can optionally adopt `@tanstack/react-query` or keep the existing `src/lib/api.ts` + `useMultiRealtime` hooks (lighter diff, zero extra dependencies unless requested).

## 5. Open Questions
1. Should we adopt HMS's **Left Sidebar + Top Header** shell across all portals (with role-based sidebar links switching views/tabs), or keep a top navbar?
2. Should **BusMap** be switched to a **light map theme** (Google Maps standard/light + light slate SVG fallback) to match HMS's `#f0f4f8` aesthetic?
3. Do you also want **TanStack React Query** (`@tanstack/react-query`) added like HMS, or keep the current `src/lib/api.ts` + Realtime hooks?
