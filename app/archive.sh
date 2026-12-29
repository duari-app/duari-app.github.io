#!/bin/sh
# 使い方：sh archive.sh チームID 組み立ての番号　→ build/Duari.xcarchive
# 本物の署名は、Apple へ送るとき（.github/workflows/testflight.yml）に付ける。
# ここでは仮の署名だけを付け、通知を使う印（aps-environment）を中に残す。何も付けないと、送るときに印が消えて通知が届かない
set -e
cd "$(dirname "$0")"
TEAM="$1"; N="$2"; A=build/Duari.xcarchive; APP="$A/Products/Applications/App.app"
rm -rf "$A"; mkdir -p build
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$A" CURRENT_PROJECT_VERSION="$N" CODE_SIGNING_ALLOWED=NO archive > build/archive.log 2>&1 || { tail -40 build/archive.log; exit 1; }
E=build/sign.entitlements
rm -f "$E"; plutil -create xml1 "$E"
/usr/libexec/PlistBuddy -c "Add :application-identifier string $TEAM.app.duari.duari" -c "Add :com.apple.developer.team-identifier string $TEAM" \
  -c "Add :aps-environment string production" -c "Add :get-task-allow bool false" "$E" >/dev/null
for f in "$APP"/Frameworks/*; do if [ -e "$f" ]; then codesign --force --sign - "$f"; fi; done
codesign --force --sign - --entitlements "$E" "$APP"
codesign -d --entitlements - --xml "$APP" 2>/dev/null | plutil -convert xml1 -o - - | grep -A1 aps-environment | grep -q production
[ ! -e "$APP/public/probe.js" ] # 確かめ用の印が、出す版に入っていないこと
/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" -c "Print :CFBundleDisplayName" -c "Print :CFBundleShortVersionString" -c "Print :CFBundleVersion" "$APP/Info.plist"
