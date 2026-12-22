import UIKit
import WebKit

// Real system material above the WKWebView, with controls in contentView.
// Hiding the matching HTML paint avoids glass over glass and refracted text.
@MainActor
final class NativeGlassBars {
    let header = GlassBarSurface()
    let composer = GlassBarSurface()
    private let statusBackdrop = StatusBarBackdrop()
    private weak var webView: WKWebView?
    private let mark = UIImageView(image: UIImage(named: "RiilayMark"))
    private let wordmark = UIImageView(image: UIImage(named: "RiilayWordmark"))
    private let search = UIButton(type: .system)
    private let settings = UIButton(type: .system)
    private let recent = UIButton(type: .system)
    private let closeSearch = UIButton(type: .system)
    private let jumpHost = UIView()
    private let jumpSurface = GlassBarSurface(cornerRadius: 22)
    private let jump = UIButton(type: .system)
    private var jumpWanted = false
    private var jumpShown = false
    var action: ((String) -> Void)?

    init(webView: WKWebView) {
        self.webView = webView
        header.isHidden = true; composer.isHidden = true
        mark.contentMode = .scaleAspectFit; wordmark.contentMode = .scaleAspectFit
        mark.isAccessibilityElement = false
        wordmark.isAccessibilityElement = true; wordmark.accessibilityLabel = "riilay"
        header.contentView.addSubview(mark); header.contentView.addSubview(wordmark)
        for (button, symbol, label, name) in [
            (search, "magnifyingglass", "Search transfers", "search"),
            (recent, "doc.on.doc", "Recent files", "recent"),
            (settings, "gearshape", "Settings", "settings"),
            (closeSearch, "xmark", "Clear and close search", "closeSearch")
        ] {
            button.setImage(UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 19)), for: .normal)
            button.tintColor = .label; button.accessibilityLabel = label
            button.accessibilityIdentifier = "riilay.native." + name
            button.addAction(UIAction { [weak self] _ in self?.action?(name) }, for: .touchUpInside)
            header.contentView.addSubview(button)
        }
        jump.setImage(UIImage(systemName: "arrow.down", withConfiguration: UIImage.SymbolConfiguration(pointSize: 21)), for: .normal)
        jump.tintColor = .label; jump.accessibilityLabel = "Scroll to latest messages"
        jump.accessibilityIdentifier = "riilay.native.jump"
        jump.addAction(UIAction { [weak self] _ in
            guard let self else { return }
            self.action?("jump")
            self.setJumpVisible(false, force: true)
        }, for: .touchUpInside)
        jump.addAction(UIAction { [weak self] _ in
            guard let self, !self.jumpWanted else { return }
            self.setJumpVisible(false, force: true)
        }, for: [.touchCancel, .touchUpOutside])
        jumpHost.addSubview(jumpSurface); jumpSurface.contentView.addSubview(jump)
        jumpHost.isHidden = true
        // A real foreground control above AVPlayerLayer; never cut a hole in
        // the movie to reveal a stale web thumbnail behind the arrow.
        webView.addSubview(statusBackdrop); webView.addSubview(header); webView.addSubview(composer); webView.addSubview(jumpHost)
    }

    private func setJumpVisible(_ visible: Bool, force: Bool = false) {
        if !visible && jump.isTracking && !force { return }
        guard jumpShown != visible else { return }
        jumpShown = visible
        jumpHost.isUserInteractionEnabled = visible
        if visible {
            jumpHost.isHidden = false
            jumpHost.alpha = 0; jumpHost.transform = CGAffineTransform(scaleX: 0.7, y: 0.7)
        }
        UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.18, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
            self.jumpHost.alpha = visible ? 1 : 0
            self.jumpHost.transform = visible ? .identity : CGAffineTransform(translationX: 0, y: 4).scaledBy(x: 0.7, y: 0.7)
        } completion: { _ in
            if !self.jumpShown { self.jumpHost.isHidden = true }
        }
    }

    private func rectangle(_ value: Any?) -> CGRect? {
        guard let data = value as? [String: Any],
              let x = data["x"] as? Double, let y = data["y"] as? Double,
              let width = data["width"] as? Double, let height = data["height"] as? Double,
              [x,y,width,height].allSatisfy({ $0.isFinite }), width > 1, height > 1 else { return nil }
        return CGRect(x: x, y: y, width: width, height: height)
    }

    func apply(_ layout: [String: Any]) {
        guard let webView else { return }
        jumpWanted = layout["jumpVisible"] as? Bool == true
        if let frame = rectangle(layout["jump"]) {
            // Changing bounds/center avoids resetting the exit animation's transform.
            jumpHost.bounds = CGRect(origin: .zero, size: frame.size)
            jumpHost.center = CGPoint(x: frame.midX, y: frame.midY)
            jumpSurface.frame = jumpHost.bounds; jump.frame = jumpHost.bounds
            jumpSurface.layoutIfNeeded()
        } else { jumpWanted = false }
        setJumpVisible(jumpWanted)
        for (surface, key) in [(header, "header"), (composer, "composerSurface")] {
            if let reported = rectangle(layout[key]) {
                let frame = key == "composerSurface" ? reported.insetBy(dx: -4, dy: -4) : reported
                if surface.frame != frame { surface.frame = frame; surface.layoutIfNeeded() }
                surface.isHidden = false
            } else { surface.isHidden = true }
        }
        // Ease the status blur all the way behind and below the header. The
        // feed keeps drawing to the window bottom behind the home indicator.
        let statusHeight = max(0,min(webView.bounds.height,header.frame.maxY + 24))
        statusBackdrop.frame = CGRect(x: 0, y: 0, width: webView.bounds.width, height: statusHeight)
        statusBackdrop.isHidden = header.isHidden || statusHeight < 1
        for (control, key) in [(mark as UIView,"brandMark"), (wordmark as UIView,"wordmark"),
                               (search as UIView,"searchButton"), (settings as UIView,"settingsButton"),
                               (recent as UIView,"recentButton"), (closeSearch as UIView,"searchClose")] {
            if let frame = rectangle(layout[key]) {
                control.frame = header.contentView.convert(frame, from: webView); control.isHidden = false
            } else { control.isHidden = true }
        }
        search.accessibilityLabel = layout["searching"] as? Bool == true ? "Close search" : "Search transfers"
    }

    func refresh(dark: Bool, enabled: Bool) {
        for surface in [header, composer, jumpSurface] { surface.overrideUserInterfaceStyle = dark ? .dark : .light }
        statusBackdrop.overrideUserInterfaceStyle = dark ? .dark : .light
        for button in [search,settings,recent,closeSearch,jump] { button.isEnabled = enabled }
    }

    func remove() { statusBackdrop.removeFromSuperview(); header.removeFromSuperview(); composer.removeFromSuperview(); jumpHost.removeFromSuperview() }
}

// Public UIKit blur, masked on the effect view itself (not on its ancestor).
// The view stays at alpha 1 and never intercepts touches or status-bar content.
@MainActor
private final class StatusBarBackdrop: UIVisualEffectView {
    private let fade = UIView()
    private let gradient = CAGradientLayer()
    private var maskSize = CGSize.zero
    private var reducedTransparency: Bool?
    init(fadeStart: CGFloat = 0.22) {
        super.init(effect: nil)
        isUserInteractionEnabled = false; accessibilityElementsHidden = true
        // A long, eased fade continues behind the header instead of losing
        // the entire blur in the last few points above it.
        let strengths: [CGFloat] = [1,1,0.9,0.65,0.3,0]
        gradient.colors = strengths.map { UIColor.black.withAlphaComponent($0).cgColor }
        gradient.locations = [0,NSNumber(value: Double(fadeStart)),0.4,0.62,0.82,1]
        fade.layer.addSublayer(gradient)
        NotificationCenter.default.addObserver(self, selector: #selector(updateMaterial), name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(updateMaterial), name: UIApplication.didBecomeActiveNotification, object: nil)
        updateMaterial()
    }
    required init?(coder: NSCoder) { return nil }
    override func layoutSubviews() {
        super.layoutSubviews()
        if maskSize != bounds.size {
            maskSize = bounds.size
            updateMask()
        }
    }
    private func updateMask() {
        mask = nil
        fade.frame = bounds; gradient.frame = fade.bounds
        if reducedTransparency != true { mask = fade }
    }
    @objc private func updateMaterial() {
        let reduced = UIAccessibility.isReduceTransparencyEnabled
        guard reducedTransparency != reduced else { return }
        reducedTransparency = reduced
        if reduced { effect = nil; backgroundColor = .systemBackground }
        else { backgroundColor = .clear; effect = UIBlurEffect(style: .systemThinMaterial) }
        updateMask()
    }
}

@MainActor
final class GlassBarSurface: UIVisualEffectView {
    private var reducedTransparency: Bool?
    init(cornerRadius: CGFloat = 24) {
        super.init(effect: nil)
        if #available(iOS 26.0, *) {
            cornerConfiguration = .corners(radius: .fixed(Double(cornerRadius)))
        } else {
            layer.cornerRadius = cornerRadius; layer.cornerCurve = .continuous; clipsToBounds = true
        }
        NotificationCenter.default.addObserver(self, selector: #selector(updateMaterial), name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(updateMaterial), name: UIApplication.didBecomeActiveNotification, object: nil)
        updateMaterial()
    }
    required init?(coder: NSCoder) { return nil }
    override func didMoveToWindow() { super.didMoveToWindow(); updateMaterial() }
    @objc private func updateMaterial() {
        let reduced = UIAccessibility.isReduceTransparencyEnabled
        guard reduced != reducedTransparency else { return }
        reducedTransparency = reduced
        // Keep alpha at 1. UIKit owns the glass optics; Reduce Transparency
        // replaces the effect with an opaque system surface, never a CSS tint.
        if reduced {
            effect = nil; backgroundColor = .systemBackground
        } else {
            backgroundColor = .clear
            if #available(iOS 26.0, *) {
                let glass = UIGlassEffect(style: .clear)
                glass.isInteractive = true; effect = glass
            } else { effect = UIBlurEffect(style: .systemThinMaterial) }
        }
    }
}
