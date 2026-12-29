
// ↓ app/DuariTabs.swift（ios-setup.sh が、このファイルのうしろに足す）
// 下のタブを、Apple純正の UITabBar（本物の Liquid Glass）で出す。iOS 26 より前は何もせず、画面のほうのタブが出る。
// 何を出すか・いつ隠すかは、画面のほう（js/ui.js の natTabs）が決める
class DuariViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DuariTabs())
    }
}

@objc(DuariTabs)
class DuariTabs: CAPPlugin, CAPBridgedPlugin, UITabBarDelegate {
    let identifier = "DuariTabs"
    let jsName = "DuariTabs"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "make", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]
    private var bar: UITabBar?
    private var shown = false

    // items: [{ t: 名前, i: 絵（PNG を base64 にした物。3倍の大きさ） }]
    @objc func make(_ call: CAPPluginCall) {
        let list = (call.options["items"] as? [[String: Any]]) ?? []
        DispatchQueue.main.async {
            guard #available(iOS 26.0, *), let host = self.bridge?.viewController?.view else {
                call.resolve(["on": false])
                return
            }
            let b = self.bar ?? UITabBar()
            b.items = list.enumerated().map { n, x in
                let png = Data(base64Encoded: x["i"] as? String ?? "") ?? Data()
                let item = UITabBarItem(title: x["t"] as? String, image: UIImage(data: png, scale: 3)?.withRenderingMode(.alwaysTemplate), tag: n)
                item.badgeColor = UIColor(red: 0.769, green: 0.157, blue: 0.247, alpha: 1)
                return item
            }
            if self.bar == nil {
                b.delegate = self
                b.tintColor = UIColor(red: 0.961, green: 0.953, blue: 0.937, alpha: 1)
                b.isHidden = true
                b.translatesAutoresizingMaskIntoConstraints = false
                host.addSubview(b)
                NSLayoutConstraint.activate([
                    b.leadingAnchor.constraint(equalTo: host.leadingAnchor),
                    b.trailingAnchor.constraint(equalTo: host.trailingAnchor),
                    b.bottomAnchor.constraint(equalTo: host.bottomAnchor)
                ])
                self.bar = b
            }
            call.resolve(["on": true])
        }
    }

    // on: 選んでいるタブ（なければ -1） / show: 出すか / dim: 小窓の下にあるので押せなくするか / dot: 赤い点を付けるタブ（なければ -1）
    @objc func set(_ call: CAPPluginCall) {
        let on = call.options["on"] as? Int ?? -1
        let show = call.options["show"] as? Bool ?? false
        let dim = call.options["dim"] as? Bool ?? false
        let dot = call.options["dot"] as? Int ?? -1
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard let b = self.bar, let items = b.items else { return }
            if items.indices.contains(on), b.selectedItem !== items[on] { b.selectedItem = items[on] }
            for (n, x) in items.enumerated() { x.badgeValue = n == dot ? "" : nil }
            b.isUserInteractionEnabled = show && !dim
            b.tintAdjustmentMode = dim ? .dimmed : .automatic
            self.move(b, show)
        }
    }

    // ガラスは、うすくすると見た目がこわれるので、下へすべらせて出し入れする
    private func move(_ b: UITabBar, _ show: Bool) {
        if show == shown { return }
        shown = show
        let away = CGAffineTransform(translationX: 0, y: 140)
        if show && b.isHidden {
            b.transform = away
            b.isHidden = false
        }
        UIView.animate(withDuration: show ? 0.4 : 0.28, delay: 0, usingSpringWithDamping: 1, initialSpringVelocity: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
            b.transform = show ? .identity : away
        } completion: { _ in
            if !self.shown { b.isHidden = true }
        }
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        notifyListeners("tab", data: ["n": item.tag])
    }
}
