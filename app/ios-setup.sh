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
put UIUserInterfaceStyle string Dark
put ITSAppUsesNonExemptEncryption bool false
/usr/libexec/PlistBuddy -c "Delete :UISupportedInterfaceOrientations" -c "Add :UISupportedInterfaceOrientations array" -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$P"
plutil -lint "$P"
# アイコンと、ひらいた瞬間の黒い画面（そのあとに、画面のほうのロゴの動きが出る）
A="$(dirname "$0")/ios/App/App/Assets.xcassets"
for f in "$A"/AppIcon.appiconset/*.png; do cp "$(dirname "$0")/icon-1024.png" "$f"; done
for f in "$A"/Splash.imageset/*.png; do cp "$(dirname "$0")/splash.png" "$f"; done
# iPhoneだけに出す（iPadの絵とiPadでの審査をいらなくする）
sed -i '' 's/TARGETED_DEVICE_FAMILY = "1,2"/TARGETED_DEVICE_FAMILY = 1/' "$(dirname "$0")/ios/App/App.xcodeproj/project.pbxproj"
grep -q 'TARGETED_DEVICE_FAMILY = 1;' "$(dirname "$0")/ios/App/App.xcodeproj/project.pbxproj"
# 画面は、時計とカメラの穴の下から始める（ホーム画面からひらくウェブ版と同じ）。下は端まで、キーボードでは縮めない
S="$(dirname "$0")/ios/App/App/App.swift"
sed -i '' 's/\.ignoresSafeArea()/.ignoresSafeArea(.container, edges: .bottom).ignoresSafeArea(.keyboard).background(Color.black.ignoresSafeArea())/' "$S"
grep -q 'edges: .bottom' "$S"
# 通知：Apple からもらった届け先を画面へ渡す行と、通知を使う印を入れる
D="$(dirname "$0")/ios/App/App/AppDelegate.swift"
python3 - "$D" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read().rstrip()
assert s.endswith('}')
s = s[:-1] + """
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
}
"""
open(p, 'w').write(s)
PY
E="$(dirname "$0")/ios/App/App/App.entitlements"
plutil -create xml1 "$E"
/usr/libexec/PlistBuddy -c "Add :aps-environment string development" "$E"
sed -i '' 's#INFOPLIST_FILE = App/Info.plist;#INFOPLIST_FILE = App/Info.plist; CODE_SIGN_ENTITLEMENTS = App/App.entitlements;#' "$(dirname "$0")/ios/App/App.xcodeproj/project.pbxproj"
grep -q 'CODE_SIGN_ENTITLEMENTS' "$(dirname "$0")/ios/App/App.xcodeproj/project.pbxproj"
# 下のタブ：Apple純正のガラスのタブを足す（DuariTabs.swift）。新しいファイルを足すと Xcode の一覧も直すことになるので、今あるファイルのうしろに付ける
V="$(dirname "$0")/ios/App/App/CapacitorView.swift"
sed -i '' 's/^\( *\)CAPBridgeViewController()$/\1DuariViewController()/' "$V"
grep -q ' DuariViewController()' "$V"
cat "$(dirname "$0")/DuariTabs.swift" >> "$V"
