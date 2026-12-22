import UIKit
import UniformTypeIdentifiers

@MainActor
final class ShareViewController: UIViewController {
    private let editor = UITextView()
    private let status = UILabel()
    private let summary = UILabel()
    private let sendButton = UIButton(type: .system)
    private let closeButton = UIButton(type: .system)
    private let progress = UIProgressView(progressViewStyle: .default)
    private var importing: Task<Void, Never>?
    private var sending: Task<Void, Never>?
    private var files: [URL] = []
    private var entryIDs: [String] = []
    private var closed = false
    private var account: SharedAccount?
    private let temporary = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-share-" + UUID().uuidString, isDirectory: true)
    override func viewDidLoad() {
        super.viewDidLoad()
        preferredContentSize = CGSize(width: 440, height: 380)
        sheetPresentationController?.detents = [.medium(), .large()]
        sheetPresentationController?.selectedDetentIdentifier = .medium
        sheetPresentationController?.prefersGrabberVisible = true
        view.backgroundColor = .systemBackground
        let title = UILabel(); title.text = "Share to riilay"; title.font = .preferredFont(forTextStyle: .title2)
        title.accessibilityTraits = .header
        summary.font = .preferredFont(forTextStyle: .subheadline); summary.numberOfLines = 3
        status.font = .preferredFont(forTextStyle: .footnote); status.numberOfLines = 0; status.textColor = .secondaryLabel
        editor.font = .preferredFont(forTextStyle: .body); editor.backgroundColor = .secondarySystemBackground
        editor.layer.cornerRadius = 14; editor.textContainerInset = UIEdgeInsets(top: 12, left: 8, bottom: 12, right: 8)
        editor.accessibilityLabel = "Shared text or link"
        editor.inputAssistantItem.leadingBarButtonGroups = []; editor.inputAssistantItem.trailingBarButtonGroups = []
        sendButton.configuration = .filled(); sendButton.setTitle("Send", for: .normal)
        sendButton.addTarget(self, action: #selector(send), for: .touchUpInside); sendButton.isEnabled = false
        closeButton.setTitle("Cancel", for: .normal); closeButton.addTarget(self, action: #selector(close), for: .touchUpInside)
        let buttons = UIStackView(arrangedSubviews: [closeButton, sendButton]); buttons.distribution = .fillEqually; buttons.spacing = 12
        let stack = UIStackView(arrangedSubviews: [title, summary, editor, progress, status, buttons]); stack.axis = .vertical; stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(stack)
        let editorHeight = editor.heightAnchor.constraint(equalToConstant: 100)
        editorHeight.priority = .defaultHigh
        editorHeight.isActive = true
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 20),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20),
            stack.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor, constant: -12),
            editor.heightAnchor.constraint(greaterThanOrEqualToConstant: 44), sendButton.heightAnchor.constraint(equalToConstant: 46)
        ])
        importing = Task { await load() }
    }
    private func load() async {
        do {
            _ = try SharedSpace.required()
            guard let selected = SharedSpace.account() else { throw RelayFailure("Open riilay and sign in to Google first, then share again.") }
            account = selected
            status.text = "Preparing shared items…"
            let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? []
            let providers = items.flatMap { $0.attachments ?? [] }
            let (text, files) = try await IncomingItems.read(providers, into: temporary)
            try Task.checkCancellation()
            let descriptions = items.compactMap { $0.attributedContentText?.string }.filter { !$0.isEmpty && !text.contains($0) }
            editor.text = ([text] + descriptions).filter { !$0.isEmpty }.joined(separator: "\n")
            guard editor.text.utf16.count <= 32000 else { throw RelayFailure("Shared text can contain up to 32,000 characters.") }
            self.files = files
            summary.text = selected.profile.email + (files.isEmpty ? "" : "\n\(files.count) file\(files.count == 1 ? "" : "s") · \(files.map(\.lastPathComponent).joined(separator: ", "))")
            status.text = "Send to the same private Drive space used on your other devices."
            sendButton.isEnabled = !files.isEmpty || !editor.text.isEmpty
        } catch { status.text = error.localizedDescription; status.textColor = .systemRed }
    }
    @objc private func send() {
        guard sending == nil, let account else { return }
        view.endEditing(true); sendButton.isEnabled = false; editor.isEditable = false; closeButton.isEnabled = false
        sending = Task {
            defer { sending = nil }
            do {
                guard SharedSpace.account()?.profile.sub == account.profile.sub else { throw RelayFailure("The Google account changed. Close this sheet and share again.") }
                let inbox = try SharedInbox()
                if entryIDs.isEmpty {
                    let text = editor.text ?? "", urls = files
                    entryIDs = try await Task.detached(priority: .userInitiated) { try inbox.stageSelection(text: text, files: urls, account: account) }.value
                }
                try Task.checkCancellation()
                guard !closed else { cleanTemporary(); return }
                guard !entryIDs.isEmpty else { throw RelayFailure("Could not save the share.") }
                closeButton.isEnabled = true; closeButton.setTitle("Send later", for: .normal)
                status.text = "Saved on this iPhone. Sending to Google Drive…"
                let auth = GoogleAuth(), total = Double(entryIDs.count)
                for (index, id) in entryIDs.enumerated() {
                    try await SharedSender.send(id, inbox: inbox, auth: auth) { [weak self] value in self?.progress.progress = Float((Double(index) + value) / total) }
                }
                status.text = "Sent to riilay."
                extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
                cleanTemporary()
            } catch {
                if closed { cleanTemporary(); return }
                let saved = entryIDs.contains { (try? SharedInbox().read($0)) != nil }
                status.text = saved ? "Saved for retry. Open riilay to finish sending.\n" + error.localizedDescription : error.localizedDescription
                closeButton.isEnabled = true
                if entryIDs.isEmpty { editor.isEditable = true }
                closeButton.setTitle(entryIDs.isEmpty ? "Cancel" : "Done", for: .normal)
                sendButton.setTitle("Retry", for: .normal); sendButton.isEnabled = true
            }
        }
    }
    @objc private func close() {
        closed = true
        importing?.cancel(); sending?.cancel()
        if entryIDs.isEmpty { extensionContext?.cancelRequest(withError: NSError(domain: NSCocoaErrorDomain, code: NSUserCancelledError)) }
        else { extensionContext?.completeRequest(returningItems: nil, completionHandler: nil) }
        if sending == nil { cleanTemporary() }
    }
    private func cleanTemporary() { try? FileManager.default.removeItem(at: temporary) }
}
