#!/bin/sh
# cap add ios のあとに1回。許可を聞く文と、縦向きだけの設定を入れる
set -e
P="$(dirname "$0")/ios/App/App/Info.plist"
put() { /usr/libexec/PlistBuddy -c "Delete :$1" "$P" 2>/dev/null || true; /usr/libexec/PlistBuddy -c "Add :$1 $2 $3" "$P"; }
put CFBundleDevelopmentRegion string ja
put NSLocationWhenInUseUsageDescription string "みんなの日記で、近くの場所のノートをひらくために使います。"
put NSCameraUsageDescription string "手紙やノートに付ける写真を撮るために使います。"
put NSPhotoLibraryUsageDescription string "手紙やノートに付ける写真を選ぶために使います。"
put UIRequiresFullScreen bool true
put ITSAppUsesNonExemptEncryption bool false
/usr/libexec/PlistBuddy -c "Delete :UISupportedInterfaceOrientations" -c "Add :UISupportedInterfaceOrientations array" -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$P"
plutil -lint "$P"
