import SwiftUI
import UIKit
import Photos
import WebKit

enum LegalPage: String, Identifiable {
    case privacy, terms
    var id: String { rawValue }
    var title: String { self == .privacy ? "Privacy Policy" : "Terms" }
}
struct LegalSheet: View {
    var page: LegalPage
    @Environment(\.dismiss) var dismiss
    @State private var currentTitle = ""
    var body: some View {
        NavigationStack {
            LegalWebView(page: page, navigated: { currentTitle = $0.title }).ignoresSafeArea(edges: .bottom)
                .navigationTitle(currentTitle.isEmpty ? page.title : currentTitle).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }.presentationDetents([.large]).presentationDragIndicator(.visible)
    }
}
struct LegalWebView: UIViewRepresentable {
    var page: LegalPage
    var navigated: (LegalPage) -> Void
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView(); view.navigationDelegate = context.coordinator
        view.isOpaque = false; view.backgroundColor = .systemBackground
        if let url = Bundle.main.url(forResource: page.rawValue, withExtension: "html", subdirectory: "Legal") {
            view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(navigated: navigated) }
    final class Coordinator: NSObject, WKNavigationDelegate {
        var navigated: (LegalPage) -> Void
        init(navigated: @escaping (LegalPage) -> Void) { self.navigated = navigated }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            if let path = webView.url?.deletingPathExtension().lastPathComponent, let page = LegalPage(rawValue: path) { navigated(page) }
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if url.isFileURL {
                let root = Bundle.main.bundleURL.appendingPathComponent("Legal").standardizedFileURL.path + "/"
                decisionHandler(url.standardizedFileURL.path.hasPrefix(root) ? .allow : .cancel); return
            }
            if let page = LegalPage(rawValue: url.lastPathComponent.replacingOccurrences(of: ".html", with: "")),
               let local = Bundle.main.url(forResource: page.rawValue, withExtension: "html", subdirectory: "Legal") {
                decisionHandler(.cancel); webView.loadFileURL(local, allowingReadAccessTo: local.deletingLastPathComponent()); return
            }
            decisionHandler(.cancel)
            if url.scheme == "mailto" { UIApplication.shared.open(url) }
        }
    }
}
@MainActor
enum AppLinks {
    static func drive(_ url: URL) async throws {
        // Drive's custom route carries the complete file/folder URL. A web
        // universal link can launch Drive and then be handed back to Safari.
        guard url.scheme == "https", url.host == "drive.google.com",
              url.user == nil, url.password == nil,
              let appURL = URL(string: "googledrive://" + url.absoluteString) else {
            throw RelayFailure("This Google Drive link is invalid.")
        }
        let opened = await UIApplication.shared.open(appURL, options: [:])
        guard opened else { throw RelayFailure("Google Drive could not open this link. Make sure the Drive app is installed and signed in. riilay has kept you in the app.") }
    }
}
enum PhotoSaver {
    static func save(_ url: URL) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else { throw RelayFailure("Allow riilay to add photos in iPhone Settings → Apps → riilay → Photos.") }
        try await PHPhotoLibrary.shared().performChanges {
            PHAssetCreationRequest.forAsset().addResource(with: .photo, fileURL: url, options: nil)
        }
    }
}
struct CameraCapture: UIViewControllerRepresentable {
    var captured: (UIImage) -> Void
    @Environment(\.dismiss) var dismiss
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let view = UIImagePickerController(); view.sourceType = .camera
        view.delegate = context.coordinator; view.cameraCaptureMode = .photo
        return view
    }
    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(parent: self) }
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        var parent: CameraCapture
        init(parent: CameraCapture) { self.parent = parent }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { parent.dismiss() }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { parent.captured(image) }
            parent.dismiss()
        }
    }
}
