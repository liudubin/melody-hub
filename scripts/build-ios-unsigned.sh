#!/usr/bin/env bash
# Builds a MelodyHub IPA WITHOUT any Apple certificate.
#
#   1. `expo prebuild` generates ios/ (CNG — the folder is never committed)
#   2. xcodebuild for a generic iOS device with code signing disabled
#   3. ad-hoc signature (`codesign -s -`), which AppSync Unified and re-signing tools accept
#   4. asserts the bundle is re-signable: no paid entitlements, no app extensions
#   5. zips Payload/ into dist/MelodyHub-<profile>-<sha>.ipa
#
# Usage: scripts/build-ios-unsigned.sh [dev|release]   (macOS only)
set -euo pipefail

PROFILE="${1:-dev}"
case "$PROFILE" in
  dev) CONFIGURATION="Debug" ;;
  release) CONFIGURATION="Release" ;;
  *) echo "unknown profile: $PROFILE (expected dev|release)" >&2; exit 2 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/apps/mobile"
BUILD_DIR="$APP_DIR/.build/xcode"
STAGE_DIR="$ROOT/.build/ipa"
OUT_DIR="$ROOT/dist"
SCHEME="MelodyHub"

command -v xcodebuild >/dev/null || { echo "xcodebuild not found — run this on macOS" >&2; exit 1; }

echo "[build] expo prebuild ($PROFILE, CNG)"
cd "$APP_DIR"
npx expo prebuild --platform ios --clean

WORKSPACE="$(ls -d "$APP_DIR"/ios/*.xcworkspace | head -n 1)"
echo "[build] workspace: $WORKSPACE"

echo "[build] xcodebuild $CONFIGURATION (unsigned)"
xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration "$CONFIGURATION" \
  -sdk iphoneos \
  -destination "generic/platform=iOS" \
  -derivedDataPath "$BUILD_DIR" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  DEVELOPMENT_TEAM="" \
  -quiet \
  build

APP_PATH="$(find "$BUILD_DIR/Build/Products" -maxdepth 2 -name "MelodyHub.app" | head -n 1)"
[ -n "$APP_PATH" ] || { echo "MelodyHub.app not found under $BUILD_DIR/Build/Products" >&2; exit 1; }
echo "[build] app: $APP_PATH"

echo "[build] ad-hoc signature"
codesign --force --deep --sign - "$APP_PATH"
codesign -dv "$APP_PATH" 2>&1 | grep -E "Identifier|Signature|TeamIdentifier" || true

echo "[check] re-signability"
if [ -d "$APP_PATH/PlugIns" ]; then
  echo "FAIL: app contains extensions (PlugIns/) — not expected for MelodyHub" >&2; exit 1
fi
ENTITLEMENTS="$(codesign -d --entitlements :- "$APP_PATH" 2>/dev/null || true)"
if echo "$ENTITLEMENTS" | grep -Eq "application-groups|aps-environment|com\.apple\.developer|associated-domains|healthkit"; then
  echo "FAIL: entitlements require a paid program / break re-signing:" >&2
  echo "$ENTITLEMENTS" >&2
  exit 1
fi
echo "[check] ok — no extensions, no restricted entitlements"

echo "[build] package"
SHA="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo local)"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/Payload" "$OUT_DIR"
cp -R "$APP_PATH" "$STAGE_DIR/Payload/"
IPA="$OUT_DIR/MelodyHub-$PROFILE-$SHA.ipa"
rm -f "$IPA"
(cd "$STAGE_DIR" && zip -qry "$IPA" Payload)
ls -lh "$IPA"
echo "[build] done: $IPA"
