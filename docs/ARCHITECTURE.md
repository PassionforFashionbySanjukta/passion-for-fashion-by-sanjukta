# Architecture — Passion for Fashion

```
┌───────────────────────────────────────────────────────────────────┐
│  CLIENTS (Shared Backend & Accounts)                              │
│  • Responsive Editorial Web App (EN + HI)                         │
│  • Installable PWA (Android Chrome / iOS Safari Add to Home)      │
│  • Native Android & iOS via Capacitor (mobile/capacitor.config)   │
└───────────────────────────────┬───────────────────────────────────┘
                                │ HTTPS REST API + Bearer HMAC Token
┌───────────────────────────────▼───────────────────────────────────┐
│  UNIFIED BACKEND API                                              │
│  • backend/server.js  (Node.js 18+ production, zero dependencies) │
│  • backend/server.ps1 (Windows zero-install PowerShell server)    │
│  • Strict RBAC: customer vs founder/admin + tenant isolation      │
│  • Sandbox-honest checkout (Razorpay IN / Stripe International)   │
│  • Media uploads (private /uploads/, swap to S3/R2 in production) │
└───────────────────────────────┬───────────────────────────────────┘
                                │
┌───────────────────────────────▼───────────────────────────────────┐
│  DATABASE                                                         │
│  • Local runtime: data/db.json (auto-seeded from database/seed)   │
│  • Cloud production: database/schema.sql (PostgreSQL + RLS)       │
└───────────────────────────────────────────────────────────────────┘
```

## Security & Privacy Matrix
| Resource | Guest | Customer | Founder / Admin |
|---|---|---|---|
| Public website, sample lookbooks, published reviews | Read | Read | Read / Edit CMS |
| Private feedback on reviews | Denied | Own only | All (never auto-published) |
| Digital wardrobe & collections | Denied | Own only | All (for styling review) |
| Styling requests & conversations | Denied | Own only | All |
| Studio boards (`POST /api/studio/boards`) | Denied | **403 Forbidden** | Full access |
| Admin endpoints (`/api/admin/*`) | Denied | **403 Forbidden** | Full access |
| Public marketing photo use | Never | Explicit revocable opt-in | Respects customer consent |

## Core Philosophy Safeguards
- **Zero AI Styling:** No automated outfit generation or styling decision code exists anywhere in the backend or frontend.
- **No Required Measurements:** Registration never asks for body measurements.
- **No Hardcoded Pricing:** All service & recharge plan prices come dynamically from the database per country and currency.
- **Expiry Preservation:** When a recharge expires, accounts, saved outfits, lookbooks, and purchase history stay accessible; only new paid styling requests are gated.
