# Android & iOS Publishing Guide — Passion for Fashion

The web platform is built as an **installable Progressive Web App (PWA)** backed by a unified REST API so mobile apps share the exact same customer accounts, wardrobes, lookbooks, recharge plans, and messages.

## Option A — Immediate Mobile Installation (PWA)
1. Deploy the platform over HTTPS (Render, Railway, Fly.io, AWS, or VPS).
2. Open the site on **Android Chrome** → menu → **Add to Home Screen**.
3. Open the site on **iOS Safari** → Share icon → **Add to Home Screen**.

## Option B — Native Android & iOS Apps via Capacitor
Prerequisites: **Node.js 18+**, **Android Studio** (for Android), **Xcode on macOS** (for iOS).

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios @capacitor/camera @capacitor/push-notifications
npm run mobile:android
npm run mobile:ios
npx cap open android
npx cap open ios
```

### Checklist Before Store Submission
1. Point `public/js/api.js` `API_BASE` to your live HTTPS backend URL.
2. Add your app icons and splash screens (`1024x1024` master icon in warm ivory `#FAF7F2` + espresso `#1E1B18` monogram).
3. Configure **Google Sign-In**, **Apple Sign-In** (required by Apple App Store when offering third-party social login), and **FCM / APNs** push certificates.
4. Configure **Razorpay** (India) and **Stripe** (International) production keys and webhook endpoints.
   - Note: review App Store / Play Store digital-goods billing rules for in-app subscriptions vs human styling services (one-to-one human services generally qualify for external payment processing under both store guidelines; confirm current store policy before release).
5. Publish Privacy Policy, Terms & Conditions, Account Deletion flow, and Age/Guardian safeguard documentation URLs in Play Console & App Store Connect.
