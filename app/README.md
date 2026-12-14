# Expense Tracker — Android Mobile App (`app/`)

Standalone Capacitor + React + TypeScript + Vite mobile application wrapped as a native Android project (`com.expensetracker.mobile`).

## Included Mobile Capabilities

- **Full Feature Parity**: Dashboard (`9999 → live` roll metrics, Family Contribution tracking, Quick Log, Nature & Quote banners), Interactive Calendar, Daily Bus Fare / Expense Tracker (with blue → orange/red negative budget fade), Wallet & Savings, Analytics, Month History, To-Do Reminders, and Settings.
- **Native Android Plugins (Capacitor v6)**:
  - `@capacitor/status-bar`: Automatically adapts the Android status bar theme/color (`#f4f7ff` / `#050a18`) to light and dark mode.
  - `@capacitor/app`: Handles the Android hardware Back button (closes open drawers/modals/calendar, returns to Home, then exits cleanly).
  - `@capacitor/local-notifications`: Requests notification permission automatically on first launch and delivers branded Android alerts with custom small & large app logos (`ic_stat_expense` + `ic_notif_logo`), `InboxStyle`/`BigTextStyle` cards, budget-exceeded warnings, scheduled task alarms, and optional 8:30 PM daily check-ins.
  - `MobileLockPlugin` (`androidx.biometric:biometric`): Unlocks the app using the user's phone **Fingerprint, Face Unlock, or Device Screen Lock (PIN/Pattern/Password)** on launch and background return (`Settings → Mobile Lock`).
  - `@capacitor/filesystem` & `@capacitor/share`: Exports CSV and JSON backups natively via the Android Share / Save sheet.
  - `@capacitor/splash-screen`: Branded Android splash screen drawables and adaptive launcher icons (`com.expensetracker.mobile`).

## Android Target SDKs

- `minSdkVersion`: `22`
- `compileSdkVersion`: `34`
- `targetSdkVersion`: `34`

## Commands (run inside `app/`)

```bash
# Install dependencies (if fresh clone)
npm install

# Build web bundle & sync assets + plugins into android/
npm run mobile:sync

# Open the native Android Studio project
npm run mobile:open

# Or build a debug APK directly via Gradle (requires JDK 17 + Android SDK)
cd android
./gradlew assembleDebug
```

Output debug APK path (once built with Android SDK / Android Studio):
`app/android/app/build/outputs/apk/debug/app-debug.apk`
