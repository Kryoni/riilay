import UIKit
import WebKit
import AVKit

// Native pixels sit over the DOM poster. The surface does not receive touches:
// WebKit keeps scrolling, second-tap and long-press ownership. Only Pause is a
// native hit target, so this cannot turn a message into an unscrollable island.
@MainActor
final class InlineVideo: NSObject {
    private weak var webView: WKWebView?
    private let surface = InlineVideoSurface()
    private let pauseButton = UIButton(type: .system)
    private var frames: [String: CGRect] = [:]
    private var lastLayout: [String: Any] = [:]
    private var task: Task<Void, Never>?
    private var generation = UUID()
    private var player: AVPlayer?
    private var itemStatus: NSKeyValueObservation?
    private var ended: NSObjectProtocol?
    private weak var fullscreen: UIViewController?
    private(set) var id: String?
    private(set) var loading = false
    var changed: (() -> Void)?
    var failure: ((String) -> Void)?

    init(webView: WKWebView) {
        self.webView = webView
        super.init()
        surface.isUserInteractionEnabled = false
        surface.isHidden = true
        pauseButton.isHidden = true
        pauseButton.tintColor = .white
        pauseButton.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        pauseButton.layer.cornerRadius = 20
        pauseButton.addTarget(self, action: #selector(togglePause), for: .touchUpInside)
        // Install before the native bars so the bars can sample the video.
        webView.addSubview(surface)
        webView.addSubview(pauseButton)
        NotificationCenter.default.addObserver(self, selector: #selector(backgrounded), name: UIApplication.willResignActiveNotification, object: nil)
    }

    func apply(_ layout: [String: Any]) {
        lastLayout = layout
        frames = [:]
        for entry in (layout["videos"] as? [[String: Any]] ?? []).prefix(250) {
            guard let id = entry["id"] as? String, let r = entry["rect"] as? [String: Double],
                  let x = r["x"], let y = r["y"], let w = r["width"], let h = r["height"],
                  [x,y,w,h].allSatisfy({ $0.isFinite }), w > 0, h > 0 else { continue }
            frames[id] = CGRect(x: x, y: y, width: w, height: h)
        }
        guard let id else { return }
        guard let frame = frames[id], let webView else { stop(); return }
        // No implicit Core Animation tween while the conversation is moving.
        CATransaction.begin(); CATransaction.setDisableActions(true)
        surface.frame = frame
        surface.setNeedsLayout(); surface.layoutIfNeeded()
        // Web notices/menus paint through here. The jump arrow is a native
        // foreground control and must never punch a rectangle in the movie.
        let maskPath = UIBezierPath(rect: surface.bounds)
        for object in layout["videoOcclusions"] as? [[String: Double]] ?? [] {
            guard let x = object["x"], let y = object["y"], let w = object["width"], let h = object["height"],
                  [x,y,w,h].allSatisfy({ $0.isFinite }), w > 0, h > 0 else { continue }
            let hole = CGRect(x: x - frame.minX - 2, y: y - frame.minY - 2, width: w + 4, height: h + 4).intersection(surface.bounds)
            if !hole.isNull { maskPath.append(UIBezierPath(rect: hole)) }
        }
        let mask = CAShapeLayer(); mask.frame = surface.bounds
        mask.path = maskPath.cgPath; mask.fillRule = .evenOdd
        surface.layer.mask = mask
        CATransaction.commit()
        let visible = frame.intersection(webView.bounds)
        let shown = !visible.isNull && visible.width > 0 && visible.height > 0
        surface.isHidden = !shown || player == nil || fullscreen != nil
        let pauseFrame = CGRect(x: frame.minX + 10, y: frame.maxY - 50, width: 40, height: 40)
        let composerTop = (layout["composerSurface"] as? [String: Double])?["y"] ?? Double(webView.bounds.maxY)
        let header = layout["header"] as? [String: Double]
        let headerBottom = (header?["y"] ?? 0) + (header?["height"] ?? 0)
        pauseButton.frame = pauseFrame
        pauseButton.isHidden = surface.isHidden || pauseFrame.minY < headerBottom + 4 || pauseFrame.maxY > composerTop - 4
        if !shown { pause() }
    }

    func tap(id: String, resolve: @escaping () async throws -> URL) {
        if self.id == id {
            if player != nil { expand() }
            return
        }
        stop()
        self.id = id; loading = true
        let token = generation
        changed?()
        task = Task { [weak self] in
            do {
                let url = try await resolve()
                try Task.checkCancellation()
                guard let self, self.generation == token, self.id == id else { return }
                let player = AVPlayer(url: url)
                self.player = player; self.surface.playerLayer.player = player
                self.loading = false
                self.itemStatus = player.currentItem?.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
                    guard item.status == .failed else { return }
                    Task { @MainActor [weak self] in
                        guard let self, self.generation == token else { return }
                        self.stop(); self.failure?("This video could not be played. You can still save or share the original.")
                    }
                }
                if let item = player.currentItem {
                    self.ended = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                        Task { @MainActor [weak self] in self?.refreshPause() }
                    }
                }
                self.apply(self.lastLayout)
                if !self.surface.isHidden { player.play() }
                self.refreshPause(); self.changed?()
            } catch {
                guard let self, self.generation == token else { return }
                self.stop()
                if !(error is CancellationError) { self.failure?(error.localizedDescription) }
            }
        }
    }

    func pause() { player?.pause(); refreshPause() }
    @objc private func backgrounded() { pause() }
    @objc private func togglePause() {
        guard let player else { return }
        if player.timeControlStatus == .paused {
            if let item = player.currentItem, item.duration.isNumeric, CMTimeCompare(player.currentTime(), item.duration) >= 0 { player.seek(to: .zero) }
            player.play()
        } else { player.pause() }
        refreshPause()
    }
    private func refreshPause() {
        let paused = player?.rate == 0
        pauseButton.setImage(UIImage(systemName: paused ? "play.fill" : "pause.fill"), for: .normal)
        pauseButton.accessibilityLabel = paused ? "Resume video" : "Pause video"
    }
    private func expand() {
        guard let player, fullscreen == nil, let webView else { return }
        var responder: UIResponder? = webView
        while responder != nil && !(responder is UIViewController) { responder = responder?.next }
        guard let host = responder as? UIViewController, host.presentedViewController == nil else { return }
        let controller = InlineFullscreenVideo()
        controller.player = player
        controller.showsPlaybackControls = true
        controller.allowsPictureInPicturePlayback = true
        // Present AVKit itself so its own Close/playback controls are the only
        // chrome. A navigation wrapper adds a second X and a redundant Share.
        controller.modalPresentationStyle = .fullScreen
        controller.view.backgroundColor = .black
        let token = generation
        controller.didClose = { [weak self] in
            self?.restoreInline(token: token)
        }
        fullscreen = controller
        surface.playerLayer.player = nil
        surface.isHidden = true; pauseButton.isHidden = true
        host.present(controller, animated: true)
    }
    private func restoreInline(token: UUID) {
        guard generation == token else { return }
        fullscreen = nil
        surface.playerLayer.player = player
        apply(lastLayout)
        refreshPause(); changed?()
    }
    func stop() {
        generation = UUID(); task?.cancel(); task = nil
        player?.pause(); surface.playerLayer.player = nil; player = nil
        itemStatus = nil
        if let ended { NotificationCenter.default.removeObserver(ended) }; ended = nil
        fullscreen?.dismiss(animated: false); fullscreen = nil
        surface.isHidden = true; pauseButton.isHidden = true
        let hadVideo = id != nil
        id = nil; loading = false
        if hadVideo { changed?() }
    }
    func remove() {
        changed = nil; failure = nil; stop()
        NotificationCenter.default.removeObserver(self)
        surface.removeFromSuperview(); pauseButton.removeFromSuperview()
    }
}

private final class InlineVideoSurface: UIView {
    let playerLayer = AVPlayerLayer()
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .black; clipsToBounds = true; layer.cornerRadius = 18
        playerLayer.videoGravity = .resizeAspect
        layer.addSublayer(playerLayer)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func layoutSubviews() { super.layoutSubviews(); playerLayer.frame = bounds }
}

private final class InlineFullscreenVideo: AVPlayerViewController {
    var didClose: (() -> Void)?
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed || navigationController?.isBeingDismissed == true { didClose?(); didClose = nil }
    }
}
