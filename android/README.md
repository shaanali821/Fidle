# Fidle for Android

The Android app launches the live Fidle site as a Trusted Web Activity. It uses the same accounts, posts, private groups, and database as the web app. The browser handles Google sign-in and opens other origins with browser controls.

## Build a preview

Use JDK 21, Gradle 8.13, and Android SDK platform 36. From this directory, run `gradle assembleDebug`. The APK is at `app/build/outputs/apk/debug/app-debug.apk`. Android 7.0 or newer is required.

A build signed with a standard local debug key opens in a browser tab. To build the verified preview, set `FIDLE_ANDROID_KEYSTORE` to the PKCS#12 keystore with alias `fidle-preview` and `FIDLE_ANDROID_KEY_PASSWORD` to its password before building. The SHA-256 certificate fingerprint and preview package ID must match `public/.well-known/assetlinks.json` on the live Fidle host.

For Play distribution, sign the release package `io.github.shaanali821.fidle` and add the Play app signing certificate to the hosted Digital Asset Links file.
