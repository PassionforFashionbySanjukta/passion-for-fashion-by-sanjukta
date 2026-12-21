# Setup, Local Running & Required Credentials

## Running Locally Right Now
- **With Node.js 18+ (Linux / macOS / Windows):**
  ```bash
  node backend/server.js
  ```
  Opens at `http://localhost:3000`.
- **On Windows WITHOUT Node.js installed:**
  Double-click `backend/start-windows.bat`, or run:
  ```powershell
  powershell -ExecutionPolicy Bypass -File backend/server.ps1
  ```
  Both servers implement the **exact same REST API contract**, authentication, role-based access control, file uploads, and persistent `data/db.json` database.

## Admin Account
The public source contains no seeded admin account or password. For the first startup, set `INITIAL_FOUNDER_NAME`, `INITIAL_FOUNDER_EMAIL`, and `INITIAL_FOUNDER_PASSWORD` in the hosting provider's private environment settings. The password must be at least 12 characters; it is salted and hashed before storage. Do not put credentials in `database/seed.json` or commit them to source control. The founder signs in with the configured email.

The Render blueprint uses a paid Starter web service and a persistent disk for the app database and uploads. Set the three `INITIAL_FOUNDER_*` variables when creating the service. Render also generates `TOKEN_SECRET`; keep all environment values private.

## Third-Party Integrations & Credentials Needed for Production
All integrations are modularly configured in `backend/config.example.env`. Nothing pretends a disconnected third-party service is live:

| Feature | Local / Built-in Behavior | Production Provider Credentials |
|---|---|---|
| **Database** | Persistent `data/db.json` (requires a persistent disk when hosted) | `DATABASE_URL` (PostgreSQL / Supabase using `database/schema.sql`) |
| **Image & Voice Storage** | Private `data/uploads/` served only through authenticated endpoints | `STORAGE_PROVIDER`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` (S3 / R2 / Supabase Storage) |
| **Garment Background Removal** | **Working local Canvas chroma/edge-flood remover + manual eraser brush + edge refinement!** | Optional: `REMOVE_BG_API_KEY` (remove.bg / Clipdrop) for complex textured photos |
| **India Payments (UPI, Cards, Netbanking)** | Explicit sandbox checkout confirmation notice — never simulates live capture | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **International Payments (Cards, regional)** | Explicit sandbox checkout confirmation notice — never simulates live capture | `STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| **Phone OTP** | Clear configuration notice inside auth modal | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` (or Firebase Auth) |
| **Google / Apple OAuth** | Clear configuration notice inside auth modal | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_SERVICE_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |
| **Email & Push Notifications** | Real persistent in-app notifications | `RESEND_API_KEY`, `EMAIL_FROM`, `FCM_SERVER_KEY` |
