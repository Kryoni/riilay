import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import UIKit
import ImageIO
import QuickLook

struct SharePayload: Identifiable {
    let id = UUID()
    var items: [Any]
    var export = false
    var preview = false
    var imagePreview = false
    var videoPreview = false
}
struct ShareController: UIViewControllerRepresentable {
    var payload: SharePayload
    func makeUIViewController(context: Context) -> UIViewController {
        if payload.preview { let view = QLPreviewController(); view.dataSource = context.coordinator; return view }
        if payload.export, let url = payload.items.first as? URL { return UIDocumentPickerViewController(forExporting: [url], asCopy: true) }
        let controller = UIActivityViewController(activityItems: payload.items, applicationActivities: nil)
        controller.sheetPresentationController?.detents = [.medium(), .large()]
        controller.sheetPresentationController?.selectedDetentIdentifier = .medium
        controller.sheetPresentationController?.prefersGrabberVisible = true
        return controller
    }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(payload.items.compactMap { $0 as? URL }) }
    final class Coordinator: NSObject, QLPreviewControllerDataSource {
        let urls: [URL]
        init(_ urls: [URL]) { self.urls = urls }
        func numberOfPreviewItems(in controller: QLPreviewController) -> Int { urls.count }
        func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { urls[index] as NSURL }
    }
}
enum RelayPalette {
    static func color(_ hex: UInt32) -> Color { Color(red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255) }
    static func background(_ scheme: ColorScheme) -> Color { color(scheme == .dark ? 0x141413 : 0xf7f5f0) }
    static func accent(_ scheme: ColorScheme) -> Color { color(scheme == .dark ? 0xe8896a : 0xc15f3c) }
    static func frost(_ scheme: ColorScheme) -> Color { scheme == .dark ? color(0x232220).opacity(0.88) : Color.white.opacity(0.78) }
}
struct AuroraBackground: View {
    @Environment(\.colorScheme) var scheme
    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height, phone = w < 760
            let a = w * (phone ? 1 : 0.46), b = w * (phone ? 0.8 : 0.38), c = w * (phone ? 0.9 : 0.4)
            ZStack {
                RelayPalette.background(scheme)
                Ellipse().fill(RelayPalette.color(scheme == .dark ? 0xb5532f : 0xf0a27c)).frame(width: a, height: a).position(x: a / 2 - w * 0.08, y: a / 2 - w * 0.10)
                Ellipse().fill(RelayPalette.color(scheme == .dark ? 0x6b2f1b : 0xffd9c2)).frame(width: b, height: b).position(x: w * 1.06 - b / 2, y: h * 0.2 + b / 2)
                Ellipse().fill(RelayPalette.color(scheme == .dark ? 0x3a3935 : 0xe3ddd0)).frame(width: c, height: c).position(x: w * 0.3 + c / 2, y: h + w * 0.18 - c / 2)
            }.blur(radius: 65).opacity(0.75).background(RelayPalette.background(scheme))
        }.ignoresSafeArea().allowsHitTesting(false)
    }
}
struct WebsiteGlass: ViewModifier {
    @Environment(\.colorScheme) var scheme
    var radius: CGFloat
    func body(content: Content) -> some View {
        content.background(RelayPalette.frost(scheme), in: RoundedRectangle(cornerRadius: radius))
            .overlay(RoundedRectangle(cornerRadius: radius).stroke(Color.white.opacity(scheme == .dark ? 0.14 : 0.8), lineWidth: 1))
            .shadow(color: .black.opacity(scheme == .dark ? 0.18 : 0.06), radius: 14, y: 6)
    }
}
struct FeedRows: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue(), uniquingKeysWith: { _, new in new })
    }
}
private extension View {
    @ViewBuilder
    func latestOnOpen() -> some View {
        if #available(iOS 17.0, *) { defaultScrollAnchor(.bottom) } else { self }
    }
    func glass(_ radius: CGFloat = 22) -> some View {
        modifier(WebsiteGlass(radius: radius))
    }
}
@MainActor
struct ContentView: View {
    @EnvironmentObject private var store: RelayStore
    @Environment(\.scenePhase) private var scene
    @Environment(\.colorScheme) private var scheme
    @State private var settings = false
    @State private var recent = false
    @State private var importing = false
    @State private var choosingPhotos = false
    @State private var takingPhoto = false
    @State private var photos: [PhotosPickerItem] = []
    @State private var sharing: SharePayload?
    @State private var deletion: DeleteRequest?
    @State private var legal: LegalPage?
    @State private var fileBusy = false
    @State private var toast: String?
    @State private var toastGeneration = 0
    private var accent: Color { RelayPalette.accent(scheme) }
    var body: some View {
        ZStack {
            AuroraBackground()
            if store.connected {
                NativeMainScreen(store: store, dark: scheme == .dark, busy: fileBusy, notice: toast, action: perform)
            } else { signInGate }
            if let toast, !store.connected {
                Text(toast).font(.system(size: 12)).padding(12).glass()
                    .frame(maxHeight: .infinity, alignment: .top).padding(.top, 80).allowsHitTesting(false)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity)
        .tint(accent)
        .sheet(isPresented: $settings) { SettingsView().environmentObject(store) }
        .sheet(isPresented: $recent) { RecentFilesPanel().environmentObject(store) }
        .sheet(item: $deletion) { DeleteTransferView(request: $0).environmentObject(store) }
        .sheet(item: $sharing) { ShareSheet(payload: $0) }
        .sheet(item: $legal) { LegalSheet(page: $0) }
        .fullScreenCover(isPresented: $takingPhoto) { CameraCapture { image in
            Task { fileBusy = true; defer { fileBusy = false }; do {
                guard let data = await Task.detached(priority: .userInitiated, operation: { image.jpegData(compressionQuality: 1) }).value else { throw RelayFailure("Could not prepare this photo.") }
                try await store.addPhoto(data, type: .jpeg)
            } catch { store.error = error.localizedDescription } }
        }.ignoresSafeArea() }
        .photosPicker(isPresented: $choosingPhotos, selection: $photos, maxSelectionCount: nil, matching: .any(of: [.images, .videos]), preferredItemEncoding: .current)
        .fileImporter(isPresented: $importing, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            Task { fileBusy = true; defer { fileBusy = false }; do { try await store.addFiles(result.get()) } catch { store.error = error.localizedDescription } }
        }
        .onChange(of: photos) { items in
            guard !items.isEmpty else { return }
            Task {
                fileBusy = true; defer { fileBusy = false; photos = [] }
                do {
                    for item in items {
                        guard let media = try await item.loadTransferable(type: PickedMedia.self) else { throw RelayFailure("Could not read the selected photo or video.") }
                        defer { try? FileManager.default.removeItem(at: media.url.deletingLastPathComponent()) }
                        try await store.addFiles([media.url])
                    }
                } catch { store.error = error.localizedDescription }
            }
        }
        .task {
            store.foreground = scene == .active
            await store.restore()
            while !Task.isCancelled {
                if scene == .active { await store.sync() }
                do { try await Task.sleep(nanoseconds: store.pollDelay) } catch { break }
            }
        }
        .onChange(of: scene) { value in store.foreground = value == .active; if value == .active { store.active(); Task { await store.receiveShares(); await store.sync() } } else { store.flushDraft() } }
        .onChange(of: store.notice) { value in if let value { notify(value); store.notice = nil } }
        .onChange(of: store.profile?.sub) { _ in PreviewService.shared.clear() }
        .onDrop(of: [UTType.fileURL, .url, .image, .movie, .plainText], isTargeted: nil) { providers in
            guard store.connected else { return false }
            Task {
                fileBusy = true; defer { fileBusy = false }
                let directory = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-drop-" + UUID().uuidString)
                defer { try? FileManager.default.removeItem(at: directory) }
                do { let (text, files) = try await IncomingItems.read(providers, into: directory); if !text.isEmpty { store.setDraft(boundedText(store.snapshot.draft + "\n" + text, utf16Limit: 32000)) }; try await store.addFiles(files) }
                catch { store.error = error.localizedDescription }
            }; return true
        }
    }
    private var signInGate: some View {
        // No scroll container: the signed-out screen cannot pan or rubber-band.
        ViewThatFits(in: .vertical) {
            signInCard(compact: false)
            signInCard(compact: true)
        }.frame(maxWidth: .infinity, maxHeight: .infinity).padding(20)
    }
    private func signInCard(compact: Bool) -> some View {
        VStack(spacing: compact ? 10 : 20) {
            if !compact { Image("RiilayIcon").renderingMode(.original).resizable().scaledToFit().frame(width: 58, height: 58).clipShape(RoundedRectangle(cornerRadius: 14)) }
            Image("RiilayWordmark").renderingMode(.original).resizable().scaledToFit().frame(height: compact ? 26 : 40).accessibilityLabel("riilay")
            Text("Send text, photos, and files between your iPhone and Windows PC.").font(.system(size: compact ? 12 : 14)).multilineTextAlignment(.center)
            Button { Task { await store.connect() } } label: { Image("GoogleSignIn").renderingMode(.original).resizable().scaledToFit().frame(width: 180, height: 40) }.buttonStyle(.plain).disabled(store.signingIn || store.restoring).accessibilityLabel("Sign in with Google")
            if store.signingIn || store.restoring { ProgressView(store.restoring ? "Checking your sign-in…" : "Opening Google…").font(.footnote) }
            if let error = store.error { Text(error).font(.footnote).foregroundStyle(.red).lineLimit(3) }
            Text("Google sign-in identifies your account. Drive access saves and retrieves your transfers, limited to files riilay creates or you authorize.").font(.system(size: compact ? 9 : 11)).foregroundStyle(.secondary).multilineTextAlignment(.center)
            HStack { Button("Privacy Policy") { legal = .privacy }; Text("·"); Button("Terms") { legal = .terms } }.font(.system(size: 12))
        }.padding(compact ? 18 : 28).frame(maxWidth: 380).glass(26)
    }
    private func attachment(_ args: [String: Any]) throws -> Attachment {
        guard let id = args["id"] as? String, let file = store.messages.flatMap(\.attachments).first(where: { $0.id == id }) else { throw RelayFailure("This file is no longer in the loaded transfers.") }
        return file
    }
    private func record(_ args: [String: Any], key: String = "id") throws -> Record {
        guard let id = args[key] as? String, let record = store.messages.first(where: { $0.id == id }) else { throw RelayFailure("This transfer is no longer available.") }
        return record
    }
    private func perform(_ action: String, _ args: [String: Any]) async throws -> Any? {
        guard store.connected else { throw RelayFailure("Sign in to continue.") }
        store.active()
        switch action {
        case "active": break
        case "settings": settings = true
        case "recent": recent = true
        case "camera":
            guard UIImagePickerController.isSourceTypeAvailable(.camera) else { throw RelayFailure("A camera is not available on this device.") }
            takingPhoto = true
        case "photos": choosingPhotos = true
        case "files": importing = true
        case "draft": store.setDraft(args["text"] as? String ?? ""); return store.snapshot.draft
        case "send": await store.send()
        case "older": await store.loadOlder()
        case "retrySave": await store.retrySave()
        case "retry": await store.retry(try record(args))
        case "unstage": if let id = args["id"] as? String, let file = store.snapshot.staged.first(where: { $0.id == id }) { store.removeStaged(file) }
        case "copyText": UIPasteboard.general.string = boundedText(args["text"] as? String ?? "", utf16Limit: 32000); notify("Copied")
        case "shareText": sharing = SharePayload(items: [boundedText(args["text"] as? String ?? "", utf16Limit: 32000)])
        case "preview", "download", "shareFile", "savePhoto", "copyImage":
            let file = try attachment(args)
            if action == "copyImage" && (!file.mimeType.hasPrefix("image/") || file.size > 20 * 1024 * 1024) { throw RelayFailure("Use Save to Photos for this image.") }
            let url = try await store.fileURL(file)
            switch action {
            case "preview": sharing = SharePayload(items: [url], preview: true, imagePreview: file.mimeType.hasPrefix("image/"), videoPreview: file.mimeType.hasPrefix("video/"))
            case "download": sharing = SharePayload(items: [url], export: true)
            case "shareFile": sharing = SharePayload(items: [url])
            case "savePhoto": try await PhotoSaver.save(url); notify("Saved to Photos")
            default:
                guard file.mimeType.hasPrefix("image/"), file.size <= 20 * 1024 * 1024,
                      let image = UIImage(contentsOfFile: url.path) else { throw RelayFailure("Use Save to Photos for this image.") }
                UIPasteboard.general.image = image
                notify("Image copied")
            }
        case "requestDelete":
            let transfer = try record(args, key: "recordID")
            guard store.pending(transfer) == nil else { throw RelayFailure("Wait for this transfer to finish uploading.") }
            let fileID = args["fileID"] as? String
            if let fileID, !transfer.attachments.contains(where: { $0.id == fileID }) { throw RelayFailure("This file no longer belongs to the transfer.") }
            let name = fileID.flatMap { id in transfer.attachments.first(where: { $0.id == id })?.name } ?? "this message and its files"
            deletion = DeleteRequest(recordID: transfer.id, fileID: fileID, name: name, mode: store.snapshot.cleanupPolicy?.deletionMode ?? .trash)
        case "openDrive":
            let file = try attachment(args)
            try await AppLinks.drive(URL(string: "https://drive.google.com/file/d/" + file.id + "/view")!)
        case "openURL":
            guard let text = args["url"] as? String, text.utf8.count <= 4096, let url = URL(string: text), ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.user == nil, url.password == nil else { throw RelayFailure("Invalid website address.") }
            await UIApplication.shared.open(url)
        case "linkPreview":
            guard let text = args["url"] as? String, text.utf8.count <= 4096, let url = URL(string: text), ["https", "http"].contains(url.scheme ?? ""), url.user == nil, url.password == nil else { throw RelayFailure("Preview unavailable.") }
            let preview = try await PreviewService.shared.fetch(url)
            var value: [String: Any] = ["title": preview.title, "site": preview.site, "description": preview.description, "provider": preview.provider]
            let origin = "https://dawn-feather-b084.ethan-831.workers.dev"
            if let image = preview.image { value["image"] = URL(string: image, relativeTo: URL(string: origin))?.absoluteString }
            if let favicon = preview.favicon { value["favicon"] = URL(string: favicon, relativeTo: URL(string: origin))?.absoluteString }
            return value
        case "paste":
            guard let encoded = args["data"] as? String, encoded.utf8.count <= 28 * 1024 * 1024,
                  let data = Data(base64Encoded: encoded), data.count <= 20 * 1024 * 1024 else { throw RelayFailure("Use + to choose this original file.") }
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-paste-" + UUID().uuidString)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            defer { try? FileManager.default.removeItem(at: directory) }
            let url = directory.appendingPathComponent(safeName(args["name"] as? String ?? "image.png"))
            try data.write(to: url, options: .atomic); try await store.addFiles([url])
        default: throw RelayFailure("Unknown screen action.")
        }
        return nil
    }
    private func notify(_ value: String) {
        toast = value; toastGeneration += 1
        let generation = toastGeneration
        Task { try? await Task.sleep(nanoseconds: 1_600_000_000); if toastGeneration == generation { toast = nil } }
    }
}

struct AttachmentCard: View {
    @EnvironmentObject var store: RelayStore
    var file: Attachment
    var recordID: String
    var share: (SharePayload) -> Void
    var remove: (DeleteRequest) -> Void
    var notify: (String) -> Void
    @State private var image: UIImage?
    @State private var busy = false
    @State private var copied = false
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: file.mimeType.hasPrefix("image/") ? "photo" : file.mimeType.hasPrefix("video/") ? "film" : "doc")
                Button { perform { share(SharePayload(items: [$0], preview: true, imagePreview: file.mimeType.hasPrefix("image/"), videoPreview: file.mimeType.hasPrefix("video/"))) } } label: { Text(file.name).font(.system(size: 11)).lineLimit(2) }.buttonStyle(.plain).accessibilityLabel("Preview " + file.name)
                Spacer(minLength: 0)
            }
            HStack(spacing: 0) {
                Text(bytesLabel(file.size)).font(.system(size: 9)).opacity(0.7)
                Spacer(minLength: 0)
                if file.mimeType.hasPrefix("image/"), file.size <= 20 * 1024 * 1024 {
                    Button { perform { url in guard let image = UIImage(contentsOfFile: url.path) else { throw RelayFailure("Could not copy this image.") }; UIPasteboard.general.image = image; copied = true; notify("Copied image") } } label: { Image(systemName: copied ? "checkmark" : "doc.on.doc").frame(width: 36, height: 36) }.accessibilityLabel("Copy image \(file.name)")
                }
                if file.mimeType.hasPrefix("image/") {
                    Button { saveImage() } label: { Label("Save", systemImage: "square.and.arrow.down").font(.caption).padding(6) }.accessibilityLabel("Save image to Photos")
                } else {
                Button { perform { share(SharePayload(items: [$0], export: true)) } } label: { Image(systemName: "arrow.down.to.line").frame(width: 36, height: 36) }.accessibilityLabel("Download \(file.name)")
                }
                Button { perform { share(SharePayload(items: [$0])) } } label: { Image(systemName: "square.and.arrow.up").frame(width: 36, height: 36) }.accessibilityLabel("Share \(file.name)")
                Menu {
                    if let url = URL(string: "https://drive.google.com/file/d/" + file.id + "/view") { Button("Open in Google Drive") { Task { do { try await AppLinks.drive(url) } catch { store.error = error.localizedDescription } } } }
                    if store.connected && !store.snapshot.outbox.contains(where: { $0.id == recordID }) {
                        Button("Delete file", role: .destructive) { remove(DeleteRequest(recordID: recordID, fileID: file.id, name: file.name, mode: store.snapshot.cleanupPolicy?.deletionMode ?? .trash)) }
                    }
                    Button("Save to Files") { perform { share(SharePayload(items: [$0], export: true)) } }
                } label: { Image(systemName: "ellipsis").frame(width: 36, height: 36) }.accessibilityLabel("File actions")
            }.disabled(busy)
            if let image { Button { perform { share(SharePayload(items: [$0], preview: true, imagePreview: file.mimeType.hasPrefix("image/"), videoPreview: file.mimeType.hasPrefix("video/"))) } } label: {
                ZStack {
                    Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 300).clipShape(RoundedRectangle(cornerRadius: 12))
                    if file.mimeType.hasPrefix("video/") { Image(systemName: "play.circle.fill").font(.system(size: 40)).foregroundStyle(.white).shadow(radius: 4) }
                }
            }.accessibilityLabel((file.mimeType.hasPrefix("video/") ? "Play " : "View ") + file.name) }
            if busy { ProgressView() }
        }.padding(10).background(Color.primary.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
        .task(id: file.id) {
            guard (file.mimeType.hasPrefix("image/") && file.size <= 20 * 1024 * 1024) || file.mimeType.hasPrefix("video/") else { return }
            do {
                if file.mimeType.hasPrefix("video/") {
                    let data: Data
                    if let local = store.localURL(file) { data = try await VideoPoster.png(local: local) }
                    else { data = try await store.drive.videoThumbnail(file.id) }
                    try Task.checkCancellation()
                    image = UIImage(data: data)
                    return
                }
                let url = try await store.fileURL(file)
                image = await Task.detached(priority: .utility) {
                    let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 600, kCGImageSourceCreateThumbnailWithTransform: true]
                    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil as UIImage? }
                    return UIImage(cgImage: thumbnail)
                }.value
            } catch { /* File actions can retry a failed preview on demand. */ }
        }
    }
    private func saveImage() {
        busy = true
        Task { defer { busy = false }; do { let url = try await store.fileURL(file); try await PhotoSaver.save(url); notify("Saved to Photos") } catch { store.error = error.localizedDescription } }
    }
    private func perform(_ action: @escaping (URL) throws -> Void) {
        busy = true
        Task { defer { busy = false }; do { let url = try await store.fileURL(file); try action(url) } catch { store.error = error.localizedDescription } }
    }
}
final class RelayTextView: UITextView {
    var imagePaste: ((Data) -> Void)?
    override func paste(_ sender: Any?) {
        if let image = UIPasteboard.general.image, let data = image.pngData(), let imagePaste { imagePaste(data) }
        else { super.paste(sender) }
    }
}
struct NativeComposer: UIViewRepresentable {
    @Binding var text: String
    @Binding var height: CGFloat
    var enabled: Bool
    var dark: Bool
    var pasteImage: (Data) -> Void
    func makeUIView(context: Context) -> UITextView {
        let view = RelayTextView()
        view.imagePaste = pasteImage
        view.delegate = context.coordinator
        view.backgroundColor = .clear
        view.font = .systemFont(ofSize: 17)
        view.keyboardType = .default; view.returnKeyType = .default
        view.autocapitalizationType = .sentences; view.autocorrectionType = .yes
        view.inputAccessoryView = nil
        view.inputAssistantItem.leadingBarButtonGroups = []
        view.inputAssistantItem.trailingBarButtonGroups = []
        view.textContainerInset = UIEdgeInsets(top: 9, left: 0, bottom: 9, right: 0)
        view.textContainer.lineFragmentPadding = 2
        view.accessibilityLabel = "Message"
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }
    func updateUIView(_ view: UITextView, context: Context) {
        context.coordinator.parent = self
        (view as? RelayTextView)?.imagePaste = pasteImage
        if view.text != text { view.text = text }
        view.isEditable = enabled; view.keyboardAppearance = dark ? .dark : .light
        view.textColor = .label
        context.coordinator.resize(view)
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: NativeComposer
        init(_ parent: NativeComposer) { self.parent = parent }
        func textViewDidChange(_ view: UITextView) { parent.text = view.text; resize(view) }
        func textView(_ view: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool { ((view.text ?? "") as NSString).replacingCharacters(in: range, with: text).utf16.count <= 32000 }
        func resize(_ view: UITextView) {
            guard view.bounds.width > 0 else { return }
            guard view.text != measuredText || abs(view.bounds.width - measuredWidth) > 1 else { return }
            measuredText = view.text; measuredWidth = view.bounds.width
            let height = min(112, max(42, view.sizeThatFits(CGSize(width: view.bounds.width, height: .greatestFiniteMagnitude)).height))
            view.isScrollEnabled = height >= 112
            if abs(parent.height - height) > 1 { DispatchQueue.main.async { self.parent.height = height } }
        }
        private var measuredText = ""
        private var measuredWidth: CGFloat = 0
    }
}
