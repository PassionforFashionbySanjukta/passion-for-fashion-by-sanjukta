# PassionforFashionbySanjukta

Human-led personal styling with a digital wardrobe, lookbooks, and customer accounts.

## Run locally

Requires Node.js 18 or later:

```sh
node backend/server.js
```

Open `http://localhost:3000`.

## Deploy on Render

Create a new Blueprint from this repository and use `render.yaml`. The blueprint uses a paid Starter web service with a persistent disk for the app database and uploads. During setup, provide `INITIAL_FOUNDER_NAME`, `INITIAL_FOUNDER_EMAIL`, and a unique `INITIAL_FOUNDER_PASSWORD` of at least 12 characters as private environment variables. Render generates `TOKEN_SECRET`.

The app starts in payment sandbox mode. Configure and verify production storage, email, authentication, and payment providers before using those features with customers. See [`docs/SETUP_AND_CREDENTIALS.md`](docs/SETUP_AND_CREDENTIALS.md).
