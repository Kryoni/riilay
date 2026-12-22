import SwiftUI
import WebKit
import ImageIO
import UIKit
import UniformTypeIdentifiers

final class MainScreenWebView: WKWebView {
    var viewportChanged: (() -> Void)?
    private var lastPhysicalInsets: UIEdgeInsets?
    var physicalInsets: UIEdgeInsets {
        guard let window else { return .zero }
        let frame = convert(bounds, to: window)
        let safe = window.safeAreaInsets
        // Once the keyboard lifts this view, its bottom is already above the
        // home-indicator region. Do not reserve that space a second time.
        return UIEdgeInsets(top: max(0, safe.top - frame.minY),
                            left: max(0, safe.left - frame.minX),
                            bottom: max(0, frame.maxY - (window.bounds.maxY - safe.bottom)),
                            right: max(0, frame.maxX - (window.bounds.maxX - safe.right)))
    }
    private func updateViewport() {
        let value = physicalInsets
        guard lastPhysicalInsets != value else { return }
        lastPhysicalInsets = value
        viewportChanged?()
    }
    override func safeAreaInsetsDidChange() { super.safeAreaInsetsDidChange(); updateViewport() }
    override func layoutSubviews() { super.layoutSubviews(); updateViewport() }
    override func didMoveToWindow() { super.didMoveToWindow(); updateViewport() }
}

// Only the main screen is shared with the website. Google authentication,
// persistence, uploads, pickers, Photos, Settings and Recent Files stay native.
@MainActor
struct NativeMainScreen: UIViewRepresentable {
    @Environment(\.scenePhase) private var scene
    @ObservedObject var store: RelayStore
    var dark: Bool
    var busy: Bool
    var notice: String?
    var action: (String, [String: Any]) async throws -> Any?
    @AppStorage("riilay-link-previews") private var previews = true
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "riilay")
        configuration.setURLSchemeHandler(context.coordinator, forURLScheme: "riilay-media")
        let view = MainScreenWebView(frame: .zero, configuration: configuration)
        view.viewportChanged = { [weak coordinator = context.coordinator] in coordinator?.publish() }
        view.navigationDelegate = context.coordinator
        view.isOpaque = false; view.backgroundColor = .clear
        // The document cannot pan; only its measured conversation scrolls.
        view.scrollView.isScrollEnabled = false
        view.scrollView.bounces = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.backgroundColor = .clear
        view.scrollView.pinchGestureRecognizer?.isEnabled = false
        view.inputAssistantItem.leadingBarButtonGroups = []
        view.inputAssistantItem.trailingBarButtonGroups = []
        context.coordinator.view = view
        context.coordinator.installVideo(on: view)
        context.coordinator.installInputs(on: view)
        context.coordinator.installMenus(on: view)
        if let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "WebUI") {
            view.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        } else { store.error = "The main screen resources are missing. Rebuild using the latest source ZIP." }
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.parent = self
        context.coordinator.publish()
    }
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "riilay", contentWorld: .page)
        coordinator.cancel()
    }
    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply, WKURLSchemeHandler {
        var parent: NativeMainScreen
        weak var view: WKWebView?
        private var ready = false
        private var draftSequence = 0
        private var lastState: Data?
        private var mediaTasks: [ObjectIdentifier: Task<Void, Never>] = [:]
        private let videoPosters = NSCache<NSString, NSData>()
        private var posterOwner: String?
        private var inputs: NativeInputs?
        private var menus: NativeMenus?
        private var inlineVideo: InlineVideo?
        init(_ parent: NativeMainScreen) {
            self.parent = parent
            super.init()
            NotificationCenter.default.addObserver(self, selector: #selector(transparencyChanged), name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
        }
        @objc private func transparencyChanged() { publish(force: true) }
        func cancel() { NotificationCenter.default.removeObserver(self); for task in mediaTasks.values { task.cancel() }; mediaTasks.removeAll(); inlineVideo?.remove(); inlineVideo = nil; inputs?.remove(); menus?.remove(); inputs = nil; menus = nil; view = nil }
        func installVideo(on view: WKWebView) {
            view.clipsToBounds = true
            let video = InlineVideo(webView: view)
            video.changed = { [weak self] in self?.publish(force: true) }
            video.failure = { [weak self] reason in self?.parent.store.error = reason }
            inlineVideo = video
        }
        func installMenus(on view: WKWebView) {
            let controller = NativeMenus(view: view)
            controller.records = { [weak self] in self?.parent.store.messages ?? [] }
            controller.pending = { [weak self] record in self?.parent.store.pending(record) != nil }
            controller.perform = { [weak self] action, arguments in
                Task { @MainActor [weak self] in
                    guard let self, self.parent.store.connected else { return }
                    self.inlineVideo?.pause()
                    do { _ = try await self.parent.action(action, arguments); self.publish() }
                    catch { self.parent.store.error = error.localizedDescription }
                }
            }
            menus = controller
        }
        func installInputs(on webView: WKWebView) {
            let editor = NativeInputs(webView: webView)
            editor.onDraft = { [weak self] text in
                guard let self else { return }
                self.parent.store.active(); self.parent.store.setDraft(text); self.draftSequence += 1; self.publish()
            }
            editor.onSearch = { [weak self] query in
                guard let self, let view = self.view else { return }
                Task { @MainActor [weak view] in
                    guard let view else { return }
                    _ = try? await view.callAsyncJavaScript("window.riilaySearch?.(query)", arguments: ["query": query], in: nil, contentWorld: .page)
                }
            }
            editor.onSend = { [weak self] in
                guard let self, self.parent.store.connected, !self.parent.store.restoring, !self.parent.busy else { return }
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    // Keep the existing animated jump when sending while reading
                    // older messages, without a WebKit button stealing focus.
                    _ = try? await self.view?.callAsyncJavaScript("window.riilayScrollToLatest?.()", arguments: [:], in: nil, contentWorld: .page)
                    do { _ = try await self.parent.action("send", [:]); self.publish() }
                    catch { self.parent.store.error = error.localizedDescription }
                }
            }
            editor.onBarAction = { [weak self] name in
                Task { @MainActor [weak self] in
                    guard let self, self.parent.store.connected else { return }
                    if name == "jump" {
                        _ = try? await self.view?.callAsyncJavaScript("window.riilayScrollToLatest?.()", arguments: [:], in: nil, contentWorld: .page)
                    } else if name == "search" || name == "closeSearch" {
                        _ = try? await self.view?.callAsyncJavaScript("window.riilayToggleSearch?.()", arguments: [:], in: nil, contentWorld: .page)
                    } else {
                        self.inputs?.blur(); self.inlineVideo?.pause()
                        do { _ = try await self.parent.action(name, [:]); self.publish() }
                        catch { self.parent.store.error = error.localizedDescription }
                    }
                }
            }
            editor.onPaste = { [weak self] data in
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    do { try await self.parent.store.addPhoto(data, type: .png); self.publish() }
                    catch { self.parent.store.error = error.localizedDescription }
                }
            }
            editor.onPasteFailure = { [weak self] reason in self?.parent.store.error = reason }
            editor.onPasteItems = { [weak self] providers in
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    let directory = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-keyboard-paste-" + UUID().uuidString)
                    defer { try? FileManager.default.removeItem(at: directory) }
                    do {
                        let (text, files) = try await PastedItems.read(providers, into: directory)
                        if !text.isEmpty { self.parent.store.setDraft(boundedText(self.parent.store.snapshot.draft + text, utf16Limit: 32000)); self.draftSequence += 1 }
                        try await self.parent.store.addFiles(files)
                        if !files.isEmpty { self.parent.store.notice = files.count == 1 ? "Attachment added" : "\(files.count) attachments added" }
                        self.publish()
                    } catch { self.parent.store.error = error.localizedDescription }
                }
            }
            inputs = editor
        }
        private func object<T: Encodable>(_ value: T) throws -> Any { try JSONSerialization.jsonObject(with: JSONEncoder().encode(value)) }
        func publish(force: Bool = false) {
            guard ready, let view else { return }
            do {
                let store = parent.store
                if let id = inlineVideo?.id, !store.connected || !store.messages.flatMap(\.attachments).contains(where: { $0.id == id }) || posterOwner != store.profile?.sub { inlineVideo?.stop() }
                if parent.scene != .active { inlineVideo?.pause() }
                if posterOwner != store.profile?.sub { videoPosters.removeAllObjects(); posterOwner = store.profile?.sub }
                inputs?.refresh(draft: store.snapshot.draft, dark: parent.dark, enabled: store.connected && !store.restoring,
                                sendEnabled: !parent.busy && (!store.snapshot.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !store.snapshot.staged.isEmpty), busy: parent.busy)
                menus?.enabled(!store.restoring && !parent.busy)
                let insets = (view as? MainScreenWebView)?.physicalInsets ?? .zero
                let messages: [[String: Any]] = try store.messages.map { record in
                    var value = try object(record) as! [String: Any]
                    let pending = store.pending(record)
                    value["status"] = pending == nil ? "sent" : pending?.error == nil ? "queued" : "failed"
                    if let error = pending?.error { value["error"] = error }
                    if pending != nil, let progress = store.progress[record.id] { value["progress"] = progress; value["status"] = "uploading" }
                    return value
                }
                var state: [String: Any] = ["messages": messages, "deviceID": store.deviceID,
                    "viewport": ["top": insets.top, "bottom": insets.bottom, "left": insets.left, "right": insets.right],
                    "draft": store.snapshot.draft, "draftSequence": draftSequence,
                    "nativeInputs": true, "nativeMenus": true, "nativeBars": true, "composerHeight": inputs?.composerHeight ?? 36,
                    "reduceTransparency": UIAccessibility.isReduceTransparencyEnabled,
                    "staged": store.snapshot.staged.map { ["id": $0.id, "name": $0.name, "size": $0.size, "mimeType": $0.mimeType] as [String: Any] },
                    "dark": parent.dark, "previews": parent.previews, "foreground": parent.scene == .active,
                    "hasOlder": store.hasOlder, "loadingHistory": store.loadingHistory,
                    "syncing": store.syncing, "restoring": store.restoring, "online": store.online,
                    "busy": parent.busy, "revision": store.historyRevision]
                if let id = inlineVideo?.id { state["inlineVideoID"] = id; state["inlineVideoLoading"] = inlineVideo?.loading ?? false }
                if let error = store.error { state["error"] = error }
                if let notice = parent.notice { state["notice"] = notice }
                let data = try JSONSerialization.data(withJSONObject: state, options: [.sortedKeys])
                guard force || data != lastState else { return }
                lastState = data
                // Argument binding handles quotes, Unicode and script-like message
                // text as data, without interpolating it into executable JavaScript.
                Task { @MainActor [weak view] in
                    guard let view else { return }
                    _ = try? await view.callAsyncJavaScript("window.riilayReceive?.(state)", arguments: ["state": state], in: nil, contentWorld: .page)
                }
            } catch { parent.store.error = "Could not display the latest transfers: " + error.localizedDescription }
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { ready = true; publish(force: true) }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            parent.store.error = "Could not load the main screen: " + error.localizedDescription
        }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { inlineVideo?.stop(); ready = false; lastState = nil; webView.reload() }
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
            let root = Bundle.main.bundleURL.appendingPathComponent("WebUI").standardizedFileURL.path + "/"
            if url.isFileURL && url.standardizedFileURL.path.hasPrefix(root) { decisionHandler(.allow) }
            else { decisionHandler(.cancel) }
        }
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
                  let body = message.body as? [String: Any], let action = body["action"] as? String,
                  parent.store.connected else { replyHandler(nil, "Sign in to continue."); return }
            if action == "ready" { ready = true; publish(force: true); replyHandler(nil, nil); return }
            if action == "inputLayout" {
                let resized = inputs?.apply(body) == true
                menus?.apply(body)
                inlineVideo?.apply(body)
                if resized { publish() }
                replyHandler(nil, nil); return
            }
            if action == "blurInputs" { inputs?.blur(); replyHandler(nil, nil); return }
            if action == "itemActions" { inlineVideo?.pause(); menus?.show(body); replyHandler(nil, nil); return }
            if action == "videoInline" {
                guard let id = body["id"] as? String,
                      let file = parent.store.messages.flatMap(\.attachments).first(where: { $0.id == id && $0.mimeType.hasPrefix("video/") }) else {
                    replyHandler(nil, "This video is no longer available."); return
                }
                let store = parent.store, owner = store.profile?.sub
                store.active()
                inlineVideo?.tap(id: id) {
                    let url = try await store.fileURL(file)
                    guard store.profile?.sub == owner, store.connected else { throw RelayFailure("The account changed.") }
                    return url
                }
                replyHandler(nil, nil); return
            }
            if ["preview", "settings", "recent", "camera", "photos", "files", "shareFile", "download", "shareText"].contains(action) { inlineVideo?.pause() }
            // Apply typed drafts atomically on the main actor. An older bridge
            // request cannot overwrite text from a later keystroke.
            if action == "draft" {
                if let sequence = body["sequence"] as? Int, sequence >= draftSequence {
                    draftSequence = sequence
                    parent.store.setDraft(body["text"] as? String ?? "")
                }
                publish(); replyHandler(parent.store.snapshot.draft, nil); return
            }
            Task {
                do {
                    let result = try await parent.action(action, body)
                    publish()
                    replyHandler(result, nil)
                } catch { replyHandler(nil, error.localizedDescription) }
            }
        }
        func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
            let key = ObjectIdentifier(urlSchemeTask as AnyObject)
            guard let url = urlSchemeTask.request.url, url.host == "preview",
                  let id = url.path.split(separator: "/").last.map(String.init),
                  let file = parent.store.messages.flatMap(\.attachments).first(where: { $0.id == id }),
                  (file.mimeType.hasPrefix("image/") && file.size <= 20 * 1024 * 1024) || file.mimeType.hasPrefix("video/") else {
                urlSchemeTask.didFailWithError(RelayFailure("Preview unavailable. Tap the file to open it.")); return
            }
            let owner = parent.store.profile?.sub
            mediaTasks[key] = Task {
                do {
                    let data: Data?
                    if file.mimeType.hasPrefix("video/") {
                        if let cached = videoPosters.object(forKey: id as NSString) { data = cached as Data }
                        else {
                            let poster: Data
                            if let local = parent.store.localURL(file) { poster = try await VideoPoster.png(local: local) }
                            else {
                                let original = try await parent.store.drive.videoThumbnail(id)
                                guard let png = await Task.detached(priority: .utility, operation: { UIImage(data: original)?.pngData() }).value else { throw RelayFailure("Video preview unavailable.") }
                                poster = png
                            }
                            guard parent.store.profile?.sub == owner else { throw RelayFailure("The account changed.") }
                            videoPosters.totalCostLimit = 8 * 1024 * 1024
                            videoPosters.setObject(poster as NSData, forKey: id as NSString, cost: poster.count)
                            data = poster
                        }
                    } else {
                    let local = try await parent.store.fileURL(file)
                    data = await Task.detached(priority: .utility) { () -> Data? in
                        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 800, kCGImageSourceCreateThumbnailWithTransform: true]
                        guard let source = CGImageSourceCreateWithURL(local as CFURL, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
                        return UIImage(cgImage: image).pngData()
                    }.value
                    }
                    try Task.checkCancellation()
                    guard parent.store.profile?.sub == owner else { throw RelayFailure("The account changed.") }
                    guard mediaTasks.removeValue(forKey: key) != nil else { return }
                    guard let data else { urlSchemeTask.didFailWithError(RelayFailure("Preview unavailable.")); return }
                    urlSchemeTask.didReceive(URLResponse(url: url, mimeType: "image/png", expectedContentLength: data.count, textEncodingName: nil))
                    urlSchemeTask.didReceive(data); urlSchemeTask.didFinish()
                } catch {
                    if mediaTasks.removeValue(forKey: key) != nil { urlSchemeTask.didFailWithError(error) }
                }
            }
        }
        func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) { mediaTasks.removeValue(forKey: ObjectIdentifier(urlSchemeTask as AnyObject))?.cancel() }
    }
}
