# FRONTEND_DESIGN_AND_ARCHITECTURE_SPEC.md
# Master Frontend Specification for CampusBus / Where Is My Bus (Transport System)

> **MANDATORY INSTRUCTION FOR ALL AGENTS & DEVELOPERS:**
> Any and all frontend implementation (UI components, pages, design tokens, color palettes, layouts, state management, and Supabase integrations) for this project **MUST STRICTLY REFER TO AND ADHERE TO THIS DOCUMENT**. No arbitrary dark themes, off-palette colors, or generic unstyled templates are permitted.
>
> **CRITICAL COMPONENT RULE: STRICT USAGE OF SHADCN / RADIX UI**
> 1. All interactive dropdowns, selects, dialogs, sheets, popovers, tooltips, and tabs across the entire application **MUST STRICTLY USE SHADCN / RADIX UI PRIMITIVES** (`components/ui/*`). Do NOT use raw HTML `<select>` or ad-hoc custom dropdowns where a Radix/Shadcn primitive exists.
> 2. All database, auth, storage, and Edge Function calls **MUST** go through `src/lib/api.ts` and `lib/supabase/client.ts` (targeting the `transport` schema via `VITE_SUPABASE_SCHEMA`), paired with `hooks/use-realtime.ts` for live updates.

---

## 1. Design Philosophy & Visual Identity

The UI follows a **Modern Enterprise Soft-Pastel Light Theme** (matching the HMS reference architecture) with soft rounded geometry (`rounded-3xl`), clear visual hierarchy, rich dark-navy/teal hero banners (`#0B1437` → `#082925`), soft pastel metric cards, and spacious breathing room on a `#f0f4f8` canvas.

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│  (🚌) Where Is My Bus                                          [👤 User Role Badge Pill] │
├──────────────┬───────────────────────────────────────────────────────────────────────────┤
│ MAIN MENU    │  ┌─────────────────────────────────────────────────────────────────────┐ │
│ ┌──────────┐ │  │ Hi, Admin / Driver / Student!           [Primary Action] [Secondary]│ │
│ │📊Overview│ │  │ Live Campus Transit · Real-Time GPS     from-[#0B1437] to-[#082925] │ │
│ └──────────┘ │  └─────────────────────────────────────────────────────────────────────┘ │
│ 🚌 Fleet     │                                                                           │
│ 🔔 Alerts    │  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐     │
│ 👥 Attendance│  │  Blue Card   │ │ Indigo Card  │ │   Sky Card   │ │  Slate Card  │     │
│              │  │ Active Buses │ │ Today Rides  │ │Total Students│ │ Unread Alerts│     │
│ ACCOUNT      │  │   3 / 3      │ │     142      │ │     120      │ │      2       │     │
│ ⚙️ Profile   │  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘     │
│              │                                                                           │
│              │  ┌──────────────────────────────────┐ ┌────────────────────────────────┐ │
│              │  │ Live Fleet Map (Light Theme)     │ │ Recent Trips / Boarding Feed   │ │
│              │  │ BusMap (Google Light / SVG)      │ │ [Bus] [Route] [StatusBadge]    │ │
│              │  └──────────────────────────────────┘ └────────────────────────────────┘ │
└──────────────┴───────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Design Tokens & Styling Rules

### 2.1 Color Palette & Token Definitions
| Token Name | Hex / Tailwind Code | Purpose |
| :--- | :--- | :--- |
| **Canvas Background** | `#f0f4f8` (`bg-[#f0f4f8]` / `bg-slate-50`) | Main application background |
| **Surface White** | `bg-white` | White rounded panels, cards, modals (`rounded-3xl`) |
| **Primary Hero Navy** | `#0B1437` (`bg-[#0B1437]`) | Hero banner gradient start, primary action pill buttons |
| **Teal Deep Accent** | `#082925` (`to-[#082925]`) | Hero banner gradient end, secondary accent |
| **Sidebar Active Item** | `bg-[#0D3833] text-white shadow-sm` | Active pill navigation state in left sidebar |
| **Sidebar Inactive** | `text-slate-500 hover:bg-slate-100 hover:text-slate-900` | Inactive sidebar menu links |
| **Stat Card (`primary`)** | `bg-blue-50/90 text-[#0B1437] border-blue-200/80` | Active buses, primary operational count |
| **Stat Card (`secondary`)** | `bg-indigo-50/90 text-indigo-950 border-indigo-200/80` | Attendance, boarding metrics, route counts |
| **Stat Card (`accent`)** | `bg-sky-50/90 text-sky-950 border-sky-200/80` | Live speed, active riders, ETA status |
| **Stat Card (`muted`)** | `bg-slate-100/90 text-slate-900 border-slate-200/80` | Alerts, battery, secondary telemetry |
| **Critical / SOS Alert** | `bg-rose-50 text-rose-950 border-rose-200/80` | Emergency SOS & critical device/battery alerts |
| **Border Neutral** | `border-slate-200/80` | Card borders, dividers, table lines, header/sidebar borders |
| **Text Primary** | `text-slate-900` | High-contrast headings and bold values |
| **Text Secondary** | `text-slate-500` / `text-slate-400` | Subtitles, labels, timestamps |

---

### 2.2 Buttons & Interactive Elements
| Button Type | Tailwind Classes |
| :--- | :--- |
| **Primary Action Pill** | `bg-[#0B1437] text-white font-bold rounded-full px-5 py-2.5 hover:bg-[#111f54] shadow-sm transition-all` |
| **Secondary Emerald Pill** | `bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2.5 hover:bg-emerald-300 transition-all` |
| **Glass Hero Action** | `bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-5 py-2.5 transition-all` |
| **Danger / SOS Pill** | `bg-rose-600 text-white font-bold rounded-full px-5 py-2.5 hover:bg-rose-700 shadow-sm transition-all` |
| **Outline Action Button** | `bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl px-4 py-2 font-semibold transition-all` |

---

### 2.3 Geometry & Rounded Corners
* **Hero Banners & Main Panels:** `rounded-3xl` (`24px`) with `p-6` or `p-8`.
* **Stat & Content Cards:** `rounded-3xl` (`24px`) with `border border-slate-200/80 shadow-sm`.
* **Action Buttons & Badges:** Full rounded pills `rounded-full` (`9999px`) or `rounded-2xl` (`16px`).
* **Avatars & Icon Containers:** `rounded-2xl` (`16px`) or `rounded-full`.

---

### 2.4 Typography & CSS Setup
* **Primary Font:** `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
* **Heading Size Scale:**
  - Hero Header: `text-2xl sm:text-3xl font-bold tracking-tight text-white`
  - Page Title: `text-xl sm:text-2xl font-bold text-slate-900 tracking-tight`
  - Card Value / Metric: `text-2xl` / `text-3xl font-extrabold tracking-tight text-slate-900`
  - Section Title: `text-base font-bold text-slate-900`
  - Small Label / Badge: `text-xs font-semibold uppercase tracking-wider`
* **Theme Default:** Light theme (`#f0f4f8` background, `#1e293b` foreground) in `index.html` and `src/index.css` (no `dark` class on `<html>`).

---

## 3. Application Shell & Component Architecture

### 3.1 Shared Layout (`components/common/AppShell.tsx`)
All authenticated portals (`/admin`, `/driver`, `/student`, `/parent`, `/profile`) render inside `AppShell`:
- **`Sidebar.tsx`**: Fixed left navigation on desktop (`w-64 bg-white border-r border-slate-200/80`), slide-over drawer on mobile. Displays brand header (`Where Is My Bus`), role-specific navigation items (active pill `bg-[#0D3833] text-white`), and a Sign Out button with confirmation dialog.
- **`Header.tsx`**: Sticky top bar (`h-16 bg-white border-b border-slate-200/80`) with mobile hamburger menu button and right-aligned user avatar/role pill (`rounded-full bg-slate-50 border-slate-200/80`) linking to `/profile`.
- **Main Content Area**: Scrollable container (`bg-[#f0f4f8] p-4 sm:p-6 lg:p-8`) with `max-w-7xl mx-auto space-y-6`.

### 3.2 Shared UI Primitives
- **`components/common/StatCard.tsx`**: Pastel KPI card (`primary` | `secondary` | `accent` | `muted`) with icon badge, bold metric, bottom change/subtitle row, and 3-bar mini sparkline.
- **`components/common/StatusBadge.tsx`**: Semantic pill badges (`rounded-full text-xs font-semibold border`) for trip status (`active`, `completed`, `disconnected`), tracking (`connected`, `disconnected`), and alert severity (`critical`, `warning`, `info`).
- **`components/bus-map.tsx`**: Light-mode map styling matching `#f0f4f8` — clean light Google Maps style (or light slate SVG fallback with `#0B1437` / `#0D3833` / `#f59e0b` markers when no Google Maps key is present).

---

## 4. Role Portals & Pages

| Route | Page | Sidebar / Key Sections |
| :--- | :--- | :--- |
| `/` | `LoginPage.tsx` | Light `#f0f4f8` split/card layout, `#0B1437` hero panel, quick demo role pills, email/password form, forgot-password link |
| `/forgot-password` | `ForgotPasswordPage.tsx` | Centered `bg-white rounded-3xl` card with `#0B1437` primary pill CTA |
| `/reset-password` | `ResetPasswordPage.tsx` | Centered `bg-white rounded-3xl` card with password strength indicator |
| `/admin` | `AdminPage.tsx` | Hero banner + 4 pastel `StatCard`s + Sidebar/Tab views: **Overview** (Live Map + Area/Bar Charts + Recent Trips), **Fleet**, **Alerts**, **Attendance** (with CSV export) |
| `/driver` | `DriverPage.tsx` | Hero banner (Start/End Trip + SOS pill) + 4 `StatCard`s + Live Map + Rotating 2-minute QR Boarding Card + Checked-in Students table |
| `/student` | `StudentPage.tsx` | Hero banner (Scan QR Boarding pill) + `StatCard`s + Live Bus Map + Route Stops + Boarding History table + Radix `Dialog` QR Scanner |
| `/parent` | `ParentPage.tsx` | Hero banner (linked student selector) + `StatCard`s + Live Bus Map + Recent Boarding History + Alerts feed |
| `/profile` | `ProfilePage.tsx` | Account avatar upload, personal info (`name`, `phone`), password/email credentials, and student-parent linking |

---

## 5. Data & Realtime Architecture
- **Supabase Client**: `lib/supabase/client.ts` configured with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `db: { schema: VITE_SUPABASE_SCHEMA || 'transport' }`.
- **Service Layer**: `src/lib/api.ts` encapsulates all Supabase queries, auth, storage (`avatars` bucket), RPC (`link_parent_by_email`), and Edge Function calls (`qr-generate`, `qr-validate`).
- **Realtime**: `hooks/use-realtime.ts` (`useRealtime`, `useMultiRealtime`) subscribes to `transport` schema `postgres_changes` for instant UI updates.
