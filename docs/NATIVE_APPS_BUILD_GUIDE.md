# FitBoat — Android APK/AAB & Windows EXE Build Guide

## Application Separation
- **Gym Owner Portal (`/` root Next.js app)**: Packaged into **Android (`com.fitboat.gym`)** via Capacitor and **Windows (`FitBoat`)** via Tauri v2.
- **Member Portal (`member-portal/`)**: Kept as an online web app (`https://members.fitboat.com`) opened in Chrome when members scan branch QR codes.
- **Super Admin Portal (`super-admin/`)**: Kept as a separate online web app.
- **Backend (`backend/`)**: Shared hosted Express + Prisma + Cloud PostgreSQL API (`https://api.fitboat.com/api/v1`).

---

## 1. Android APK & Signed AAB (Capacitor)

### Prerequisites
- **JDK 17+** (`JAVA_HOME` configured)
- **Android Studio / Android SDK** (`ANDROID_HOME` configured, Build Tools + Platform SDK installed)

### Environment Variables
Set `CAPACITOR_SERVER_URL` before syncing:
- **Production**: `CAPACITOR_SERVER_URL=https://app.fitboat.com`
- **Local Emulator Testing**: `CAPACITOR_SERVER_URL=http://10.0.2.2:3000`

```powershell
$env:CAPACITOR_SERVER_URL="https://app.fitboat.com"
npx cap sync android
```

### Build Test (Debug) APK
```powershell
cd android
.\gradlew.bat assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`

### Build Signed Release APK & Google Play AAB
1. Generate a release keystore (one-time):
   ```powershell
   keytool -genkey -v -keystore android/fitboat-release.keystore -alias fitboat -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your keystore password and alias.
3. Build Release APK and Play Store AAB:
   ```powershell
   cd android
   .\gradlew.bat assembleRelease
   .\gradlew.bat bundleRelease
   ```
Outputs:
- Release APK: `android/app/build/outputs/apk/release/app-release.apk`
- Signed Play Store AAB: `android/app/build/outputs/bundle/release/app-release.aab`

---

## 2. Windows EXE Desktop Installer (Tauri v2)

### Prerequisites
- **Rust (`rustup` + `cargo`)**: https://rustup.rs/
- **Microsoft C++ Build Tools** (Desktop development with C++ workload)
- **WebView2 Runtime** (pre-installed on Windows 10/11)

### Environment Variables
Set `FITBOAT_APP_URL` at compile time:
- **Production**: `FITBOAT_APP_URL=https://app.fitboat.com`
- **Local Testing**: `FITBOAT_APP_URL=http://localhost:3000`

### Build Production Windows Installer
```powershell
$env:FITBOAT_APP_URL="https://app.fitboat.com"
npm run desktop:build
```
Outputs:
- NSIS `.exe` Installer: `src-tauri/target/release/bundle/nsis/FitBoat_1.0.0_x64-setup.exe`
- MSI Installer: `src-tauri/target/release/bundle/msi/FitBoat_1.0.0_x64_en-US.msi`

---

## 3. Backend CORS Configuration
Ensure `backend/.env` includes the native app origins if needed alongside your hosted web URL (`https://app.fitboat.com`):
- `CORS_ORIGIN=https://app.fitboat.com,capacitor://localhost,http://localhost,tauri://localhost`
- `COOKIE_SECURE=true`
- `COOKIE_SAME_SITE=none`
