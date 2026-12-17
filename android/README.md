# Fidle for Android

Fidle opens its live HTTPS interface in an Android WebView inside FidleLauncherActivity. Accounts, posts, messages, and private groups use the same backend as the web app. Update Android System WebView on the device before testing.

Password sign-in stays in the app. Selecting a social provider uses a secure Custom Tab for authorization. The provider returns to Fidle's server, which issues a single-use code bound to a short-lived HttpOnly proof cookie in the original app. The app receives the code via its sign-in link and exchanges it for its own session. Browser and app sessions are separate. After updating from version 0.2, sign in again with the same account.

## Build a preview

Open this `android` folder in Android Studio and let Gradle sync. Use Android SDK platform 36 and JDK 21. Select the `app` run configuration and a phone with USB debugging enabled or an emulator with an up-to-date WebView. Press Run, then use `package:mine` in Logcat. The app supports Android 7.0 or newer.

From a terminal, run `./gradlew assembleDebug` on macOS or Linux, or `gradlew.bat assembleDebug` on Windows. The APK is at `app/build/outputs/apk/debug/app-debug.apk`.

A standard Android Studio debug build uses the `io.github.shaanali821.fidle.dev` package so it can install alongside the signed preview. To build the verified preview, set `FIDLE_ANDROID_KEYSTORE` to the PKCS#12 keystore with alias `fidle-preview` and `FIDLE_ANDROID_KEY_PASSWORD` to its password before building. The SHA-256 certificate fingerprint and preview package ID must match `public/.well-known/assetlinks.json` on the live Fidle host.

For Play distribution, sign the release package `io.github.shaanali821.fidle` and add the Play app signing certificate to the hosted Digital Asset Links file.
