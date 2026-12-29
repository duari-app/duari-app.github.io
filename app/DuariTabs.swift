
// ↓ app/DuariTabs.swift（ios-setup.sh が、このファイルのうしろに足す）
// 下のタブと上の丸いボタンを、Apple純正の部品（本物の Liquid Glass）で出す。iOS 26 より前は何もせず、画面のほうのタブが出る。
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
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beads", returnType: CAPPluginReturnPromise)
    ]
    private var bar: UITabBar?
    private var shown = false
    private var beadViews: [String: UIButton] = [:]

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
                let pic = UIImage(data: png, scale: 3)
                let item = UITabBarItem(title: x["t"] as? String, image: pic?.withRenderingMode(.alwaysTemplate), tag: n)
                // 選んだタブは、色をまかせると灰色に沈むので、白のまま出す（絵はもとから白）
                item.selectedImage = pic?.withRenderingMode(.alwaysOriginal)
                item.setTitleTextAttributes([.foregroundColor: UIColor.white], for: .selected)
                item.badgeColor = UIColor(red: 0.769, green: 0.157, blue: 0.247, alpha: 1)
                return item
            }
            if self.bar == nil {
                b.delegate = self
                b.tintColor = .white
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

    // 上の丸いボタン。list: [{ k: 場所の名前, x, y, page: 中身といっしょに動くか, dot: 赤い点, c: 色 [r, g, b], i: 絵 }]
    @objc func beads(_ call: CAPPluginCall) {
        let list = (call.options["list"] as? [[String: Any]]) ?? []
        let dim = call.options["dim"] as? Bool ?? false
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard #available(iOS 26.0, *), let host = self.bridge?.webView else { return }
            let num = { (v: Any?) -> CGFloat in CGFloat((v as? NSNumber)?.doubleValue ?? 0) }
            var keep = Set<String>()
            for x in list {
                guard let k = x["k"] as? String, let png = Data(base64Encoded: x["i"] as? String ?? "") else { continue }
                keep.insert(k)
                let old = self.beadViews[k]
                let b = old ?? UIButton(type: .system)
                let rgb = (x["c"] as? [Any] ?? []).map { num($0) / 255 }
                var look = UIButton.Configuration.glass()
                look.cornerStyle = .capsule
                look.contentInsets = .zero
                look.image = UIImage(data: png, scale: 3)?.withRenderingMode(.alwaysTemplate)
                look.baseForegroundColor = rgb.count == 3 ? UIColor(red: rgb[0], green: rgb[1], blue: rgb[2], alpha: 1) : .white
                b.configuration = look
                b.isUserInteractionEnabled = !dim
                b.tintAdjustmentMode = dim ? .dimmed : .automatic
                b.frame = CGRect(x: num(x["x"]), y: num(x["y"]), width: 44, height: 44)
                b.viewWithTag(77)?.isHidden = !(x["dot"] as? Bool ?? false)
                if old == nil {
                    // 読み上げは、画面のほうのボタンがする
                    b.isAccessibilityElement = false
                    let dot = UIView(frame: CGRect(x: 33, y: 2, width: 9, height: 9))
                    dot.tag = 77
                    dot.layer.cornerRadius = 4.5
                    dot.backgroundColor = UIColor(red: 0.769, green: 0.157, blue: 0.247, alpha: 1)
                    dot.isUserInteractionEnabled = false
                    dot.isHidden = !(x["dot"] as? Bool ?? false)
                    b.addSubview(dot)
                    b.addAction(UIAction { [weak self] _ in self?.notifyListeners("bead", data: ["k": k]) }, for: .touchUpInside)
                    if x["page"] as? Bool ?? false { host.scrollView.addSubview(b) } else { host.addSubview(b) }
                    self.beadViews[k] = b
                }
                if let dot = b.viewWithTag(77) { b.bringSubviewToFront(dot) }
            }
            for (k, b) in self.beadViews where !keep.contains(k) {
                self.beadViews[k] = nil
                b.isUserInteractionEnabled = false
                UIView.animate(withDuration: 0.16) {
                    b.transform = CGAffineTransform(scaleX: 0.6, y: 0.6)
                    b.alpha = 0
                } completion: { _ in b.removeFromSuperview() }
            }
        }
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        notifyListeners("tab", data: ["n": item.tag])
    }
}
