# 삼국지 TD — Google Play app (`kr.samguktd.game`)

A WebView shell around the live web game: it opens `https://samguk-td.pages.dev/?app=play`, so the app is always the
room server's current build (no game files inside). Step 1: no ads, no billing.

- Portrait, edge to edge. The safe-area insets go to the page as `window.__insets` (css px); `src/game/stage.ts`
  reads them first.
- Back key: the page's own handlers (`window.__samgukBack`, `src/main.ts` with `?app=play`), or the same rules inline
  for an older live page; nothing open → "게임을 종료할까요?".
- The screen stays on while the app is in front. Links off the game's page (other sites, `privacy.html`) open in the
  browser. A load failure shows a Korean retry screen.
- The page knows the app by its user agent (`SamgukTD-Play/<version>`), `?app=play` and the tab's memory
  (`src/edition.ts` `APP_PLAY`).

## Tools (installed for this project only, nothing system-wide)

`D:\ai-game\_tools\android\`: `jdk17` (Eclipse Temurin 17), `sdk` (Android cmdline-tools, platform 36, build-tools 36 / 35,
platform-tools = adb), `gradle-8.14.3`. Gradle's own cache: `%USERPROFILE%\.gradle`.

## Build

```
cd android
set JAVA_HOME=D:\ai-game\_tools\android\jdk17
gradlew.bat assembleDebug bundleRelease
```

- Debug APK (install on a phone): `app/build/outputs/apk/debug/app-debug.apk`
- Release bundle for Play: `app/build/outputs/bundle/release/app-release.aab`, signed with the upload key.
- Every Play upload needs a higher `versionCode` (`app/build.gradle`).

## The upload key (never in git)

`D:\ai-game\samguk-td-private\keys\samguktd-upload.jks` + `upload.properties` (its passwords). Back up **both files**
offline (a USB stick, and a password manager for the properties). Play App Signing holds the real app signing key. If
the upload key is lost, Play Console can reset it, but only after a support request that takes days.
