#!/usr/bin/env bash
# Builds the Android app with the tools in phone/.toolchain (no change to PATH, JAVA_HOME or any setting of the laptop).
#   scripts/build-android.sh qa        "Kaaga QA", beside the real app, on the laptop's servers (adb reverse 8002 and 3005)
#   scripts/build-android.sh release   the real app, on api.kaaga.in
# Stop the web dev server first when memory is short (backend/: npm.cmd run up -- -Stop frontend).
# Gradle's cache is in second_brain/.g on purpose: Windows stops at 260 characters in a path, and React Native's own
# headers are over 210 below that folder. A longer name breaks the native build.
set -u
cd "$(dirname "$0")/.."
ROOT="$(pwd -W)"
export JAVA_HOME="$ROOT/.toolchain/jdk17.0.21_1" GRADLE_USER_HOME="${ROOT%/phone}/.g" ANDROID_HOME="$ROOT/.toolchain/sdk"
export NODE_ENV=production EXPO_NO_TELEMETRY=1
ARGS=()
if [ "${1:-qa}" = qa ]; then
  export EXPO_PUBLIC_API_URL=http://localhost:8002 EXPO_PUBLIC_WEB_URL=http://localhost:3005
  ARGS+=(-PkaagaQa)
else
  export EXPO_PUBLIC_API_URL=https://api.kaaga.in EXPO_PUBLIC_WEB_URL=https://kaaga.in
fi
cd android
../.toolchain/gradle-9.4.1/bin/gradle.bat :app:assembleRelease "${ARGS[@]}" -Pkotlin.compiler.execution.strategy=in-process --max-workers=3 --console=plain
code=$?
[ $code -eq 0 ] || exit $code
# The app must carry the servers it was built for, and no others.
apk=app/build/outputs/apk/release/app-release.apk
bundle=$(mktemp)
unzip -p "$apk" assets/index.android.bundle > "$bundle"
grep -a -q -F "$EXPO_PUBLIC_API_URL" "$bundle" || { echo "WRONG SERVER: $EXPO_PUBLIC_API_URL is not in the app"; rm -f "$bundle" "$apk"; exit 1; }
if [ "${1:-qa}" != qa ] && grep -a -q -F "localhost:8002" "$bundle"; then echo "WRONG SERVER: the release carries the laptop's address"; rm -f "$bundle" "$apk"; exit 1; fi
rm -f "$bundle"
echo "SERVER OK: $EXPO_PUBLIC_API_URL"
# The file and its description, ready for a server to offer.
if [ "${1:-qa}" != qa ]; then node ../scripts/pack-release.mjs || exit 1; fi
