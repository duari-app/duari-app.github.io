#!/bin/sh
# iPhoneのシミュレーターで、5枚に使う画面を撮る。app/ で動かす。できた絵は /tmp/g/shots
set -e
O=/tmp/g/shots; mkdir -p $O
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];print([x['udid'] for k in sorted(d) if 'iOS' in k for x in d[k] if 'Pro Max' in x['name']][-1])")
# 日本語・24時間の時計にしてから起動する
G="$HOME/Library/Developer/CoreSimulator/Devices/$ID/data/Library/Preferences/.GlobalPreferences"
mkdir -p "$(dirname "$G")"
defaults write "$G" AppleLocale -string ja_JP; defaults write "$G" AppleLanguages -array ja; defaults write "$G" AppleICUForce24HourTime -bool YES
date
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b > /dev/null
xcrun simctl ui "$ID" appearance dark
xcrun simctl install "$ID" ios/App/build/Build/Products/Debug-iphonesimulator/App.app
(xcrun simctl launch --console-pty "$ID" app.duari.duari -AppleLanguages '(ja)' -AppleLocale ja_JP > $O/log.txt 2>&1 &)
# 上の時計と電波は frame.js が描く（status_bar override は時刻を受け取らないことがある）
for k in h1 op-a letter today noteA noteB lm; do
  n=0; until grep -q "SCENE-$k {" $O/log.txt; do n=$((n+1)); [ $n -gt 300 ] && { tail -40 $O/log.txt; exit 1; }; sleep 2; done
  sleep 2; xcrun simctl io "$ID" screenshot $O/$k.png
  grep -q "SCENE-NEXT $k" $O/log.txt && { echo "$k は次の画面に進んだあとに撮れた"; exit 1; }
  sips -g pixelWidth -g pixelHeight $O/$k.png | tail -2
done
grep SCENE- $O/log.txt
