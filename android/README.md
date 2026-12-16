# Fidle for Android

The Android app launches the live Fidle site as a Trusted Web Activity. It uses the same accounts, posts, private groups, and database as the web app. The browser handles Google sign-in and opens other origins with browser controls.

## Build a preview

Open this `android` folder in Android Studio and let Gradle sync. Use Android SDK platform 36 and JDK 21. Select the `app` run configuration and a phone with USB debugging enabled or an emulator with Chrome installed. Press Run, then use `package:mine` in Logcat. The app supports Android 7.0 or newer.

From a terminal, run `./gradlew assembleDebug` on macOS or Linux, or `gradlew.bat assembleDebug` on Windows. The APK is at `app/build/outputs/apk/debug/app-debug.apk`.

A standard Android Studio debug build uses the `io.github.shaanali821.fidle.dev` package so it can install alongside the signed preview. It opens in a browser tab. To build the verified preview, set `FIDLE_ANDROID_KEYSTORE` to the PKCS#12 keystore with alias `fidle-preview` and `FIDLE_ANDROID_KEY_PASSWORD` to its password before building. The SHA-256 certificate fingerprint and preview package ID must match `public/.well-known/assetlinks.json` on the live Fidle host.

For Play distribution, sign the release package `io.github.shaanali821.fidle` and add the Play app signing certificate to the hosted Digital Asset Links file.
