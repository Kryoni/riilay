import UIKit
import WebKit

// Public UIKit text controls replace the web form responders. This removes
// WebKit's previous/next/done accessory without private classes or runtime hooks.
@MainActor
final class NativeInputs: NSObject, UITextViewDelegate, UITextFieldDelegate {
    private weak var webView: WKWebView?
    private let bars: NativeGlassBars
    private let message = MessageTextView(frame: .zero, textContainer: nil)
    private let composer = ComposerKeyboardScroll()
    private let search = UITextField()
    private let sendButton = UIButton(type: .custom)
    private let placeholder = UILabel()
    private let sendProgress = UIActivityIndicatorView(style: .medium)
    private var dark: Bool?
    private var attributes: [NSAttributedString.Key: Any] = [:]
    private(set) var composerHeight: CGFloat = 36
    var onDraft: ((String) -> Void)?
    var onSearch: ((String) -> Void)?
    var onPaste: ((Data) -> Void)?
    var onPasteItems: (([NSItemProvider]) -> Void)?
    var onPasteFailure: ((String) -> Void)?
    var onSend: (() -> Void)?
    var onBarAction: ((String) -> Void)?
    init(webView: WKWebView) {
        self.webView = webView
        bars = NativeGlassBars(webView: webView)
        super.init()
        bars.action = { [weak self] name in self?.onBarAction?(name) }
        message.configurePaste()
        let font = UIFont.systemFont(ofSize: 17)
        let paragraph = NSMutableParagraphStyle(); paragraph.minimumLineHeight = 22; paragraph.maximumLineHeight = 22
        attributes = [.font: font, .paragraphStyle: paragraph]
        message.delegate = self; message.backgroundColor = .clear; message.isOpaque = false
        message.font = font; message.typingAttributes = attributes
        message.textContainerInset = UIEdgeInsets(top: 7, left: 2, bottom: 7, right: 2)
        message.textContainer.lineFragmentPadding = 0
        message.inputAccessoryView = nil
        message.inputAssistantItem.leadingBarButtonGroups = []
        message.inputAssistantItem.trailingBarButtonGroups = []
        message.autocapitalizationType = .sentences; message.autocorrectionType = .yes
        message.returnKeyType = .default
        message.accessibilityLabel = "Message"
        message.accessibilityHint = "Paste text, a link, or an image"
        message.accessibilityIdentifier = "riilay.native.message"
        placeholder.text = "Paste text, a link, or drop a file"
        placeholder.font = font; placeholder.textColor = .secondaryLabel
        placeholder.isUserInteractionEnabled = false; placeholder.isAccessibilityElement = false
        message.addSubview(placeholder)
        message.imagePaste = { [weak self] data in self?.onPaste?(data) }
        message.itemPaste = { [weak self] providers in self?.onPasteItems?(providers) }
        message.externalChange = { [weak self] in guard let self else { return }; self.textViewDidChange(self.message) }
        message.pasteFailure = { [weak self] reason in self?.onPasteFailure?(reason) }
        message.keyboardDismissMode = .interactive
        composer.backgroundColor = .clear; composer.contentInsetAdjustmentBehavior = .never
        composer.alwaysBounceVertical = true; composer.keyboardDismissMode = .interactive
        composer.showsVerticalScrollIndicator = false; composer.showsHorizontalScrollIndicator = false
        composer.isScrollEnabled = false
        composer.isHidden = true
        search.delegate = self; search.font = .systemFont(ofSize: 16); search.backgroundColor = .clear; search.isOpaque = false
        search.borderStyle = .none; search.clearButtonMode = .never
        search.placeholder = "Search transfers"
        search.inputAccessoryView = nil
        search.inputAssistantItem.leadingBarButtonGroups = []
        search.inputAssistantItem.trailingBarButtonGroups = []
        search.autocapitalizationType = .none; search.autocorrectionType = .no
        search.returnKeyType = .search
        search.accessibilityLabel = "Search text or filenames"
        search.accessibilityIdentifier = "riilay.native.search"
        search.addTarget(self, action: #selector(searchChanged), for: .editingChanged)
        message.isHidden = true; search.isHidden = true
        // Controls live inside the system glass, above its sampled background.
        // A UIKit button does not move first responder into WebKit on Send.
        sendButton.backgroundColor = .clear; sendButton.isHidden = true; sendButton.isEnabled = false
        sendButton.setImage(UIImage(systemName: "paperplane", withConfiguration: UIImage.SymbolConfiguration(pointSize: 19)), for: .normal)
        sendButton.imageView?.contentMode = .scaleAspectFit
        sendProgress.hidesWhenStopped = true; sendProgress.isUserInteractionEnabled = false
        sendButton.addSubview(sendProgress)
        sendButton.accessibilityLabel = "Send message"
        sendButton.accessibilityIdentifier = "riilay.native.send"
        sendButton.addTarget(self, action: #selector(sendMessage), for: .touchUpInside)
        bars.composer.contentView.addSubview(composer); composer.addSubview(message)
        bars.header.contentView.addSubview(search); bars.composer.contentView.addSubview(sendButton)
    }
    func refresh(draft: String, dark: Bool, enabled: Bool, sendEnabled: Bool, busy: Bool) {
        let color = dark ? UIColor(red: 250/255, green: 249/255, blue: 245/255, alpha: 1) : UIColor(red: 20/255, green: 20/255, blue: 19/255, alpha: 1)
        attributes[.foregroundColor] = color
        if message.text != draft && message.markedTextRange == nil {
            let selection = message.selectedRange
            message.attributedText = NSAttributedString(string: draft, attributes: attributes)
            message.selectedRange = NSRange(location: min(selection.location, draft.utf16.count), length: 0)
        }
        message.typingAttributes = attributes; message.textColor = color; search.textColor = color
        message.isEditable = enabled; search.isEnabled = enabled
        sendButton.isEnabled = enabled && sendEnabled
        bars.refresh(dark: dark, enabled: enabled)
        let accent = dark ? UIColor(red: 232/255, green: 137/255, blue: 106/255, alpha: 1) : UIColor(red: 193/255, green: 95/255, blue: 60/255, alpha: 1)
        sendButton.backgroundColor = accent.withAlphaComponent(sendButton.isEnabled ? 1 : 0.45)
        sendButton.tintColor = dark ? .black : .white
        sendButton.imageView?.isHidden = busy
        if busy { sendProgress.startAnimating() } else { sendProgress.stopAnimating() }
        placeholder.isHidden = !draft.isEmpty
        if self.dark != dark {
            self.dark = dark
            message.keyboardAppearance = dark ? .dark : .light; search.keyboardAppearance = dark ? .dark : .light
            if message.isFirstResponder { message.reloadInputViews() }
            if search.isFirstResponder { search.reloadInputViews() }
        }
        resize()
    }
    private func rectangle(_ value: Any?) -> CGRect? {
        guard let webView, let data = value as? [String: Any],
              let x = data["x"] as? Double, let y = data["y"] as? Double,
              let w = data["width"] as? Double, let h = data["height"] as? Double,
              [x,y,w,h].allSatisfy({ $0.isFinite }), w > 1, h > 1,
              webView.bounds.width > 1, webView.bounds.height > 1 else { return nil }
        let width = min(CGFloat(w), webView.bounds.width), height = min(CGFloat(h), webView.bounds.height)
        // UIKit may resize for the keyboard one frame before the DOM reports
        // its new bounds. Clamp a stale frame instead of resigning the editor.
        return CGRect(x: max(0,min(CGFloat(x),webView.bounds.width-width)),
                      y: max(0,min(CGFloat(y),webView.bounds.height-height)), width: width, height: height)
    }
    func apply(_ layout: [String: Any]) -> Bool {
        guard let webView else { return false }
        let previousHeight = composerHeight
        bars.apply(layout)
        if let frame = rectangle(layout["composer"]) {
            composer.frame = bars.composer.contentView.convert(frame, from: webView); composer.contentSize = frame.size; composer.isHidden = false
            composer.holes = [rectangle(layout["attach"]), rectangle(layout["send"])].compactMap { $0 }.map { composer.convert($0, from: webView) }
        } else { composer.isHidden = true }
        if let frame = rectangle(layout["message"]) {
            message.frame = composer.convert(frame, from: webView)
            placeholder.frame = CGRect(x: 2, y: 7, width: max(0,frame.width - 4), height: 22)
            message.isHidden = false
        } else { message.resignFirstResponder(); message.isHidden = true }
        if let frame = rectangle(layout["search"]) {
            // Leave room for the native clear/close button at the right.
            search.frame = bars.header.contentView.convert(CGRect(x: frame.minX + 10, y: frame.minY, width: max(1,frame.width - 50), height: frame.height), from: webView)
            if !search.isFirstResponder { search.text = layout["query"] as? String ?? "" }
            search.isHidden = false
        } else { search.resignFirstResponder(); search.isHidden = true; search.text = "" }
        if let frame = rectangle(layout["send"]) {
            sendButton.frame = bars.composer.contentView.convert(frame, from: webView)
            sendButton.layer.cornerRadius = min(frame.width,frame.height) / 2
            sendProgress.center = CGPoint(x: frame.width / 2, y: frame.height / 2)
            sendButton.isHidden = false
        } else { sendButton.isHidden = true }
        resize()
        if layout["focus"] as? String == "search" && !search.isHidden { search.becomeFirstResponder() }
        return abs(previousHeight - composerHeight) > 0.5
    }
    func blur() { message.resignFirstResponder(); search.resignFirstResponder() }
    func remove() { blur(); bars.remove() }
    private func resize() {
        guard message.bounds.width > 1 else { return }
        composerHeight = min(120,max(36,ceil(message.sizeThatFits(CGSize(width: message.bounds.width, height: .greatestFiniteMagnitude)).height)))
        message.isScrollEnabled = composerHeight >= 120
    }
    func textViewDidBeginEditing(_ textView: UITextView) { textView.inputAccessoryView = nil; message.enableMediaInput(); composer.isScrollEnabled = true }
    func textViewDidEndEditing(_ textView: UITextView) { composer.isScrollEnabled = false; composer.setContentOffset(.zero, animated: false) }
    func textViewDidChange(_ textView: UITextView) { message.consumeInsertedMedia(); placeholder.isHidden = !(textView.text ?? "").isEmpty; resize(); onDraft?(textView.text ?? "") }
    func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
        ((textView.text ?? "") as NSString).replacingCharacters(in: range, with: text).utf16.count <= 32000
    }
    @objc private func searchChanged() { onSearch?(search.text ?? "") }
    @objc private func sendMessage() {
        guard sendButton.isEnabled else { return }
        // Commit composed text before queuing it; keep the editor mounted and
        // first responder while its draft clears. Never reopen a dismissed keyboard.
        message.unmarkText(); message.consumeInsertedMedia()
        onDraft?(message.text ?? ""); onSend?()
    }
    func textFieldShouldReturn(_ textField: UITextField) -> Bool { textField.resignFirstResponder(); return true }
}

// The native scroller supplies UIKit's interactive keyboard pull-down gesture.
// Plus and Send keep their own native/web hit targets through these holes.
private final class ComposerKeyboardScroll: UIScrollView {
    var holes: [CGRect] = []
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if holes.contains(where: { $0.contains(point) }) { return nil }
        return super.hitTest(point, with: event)
    }
}
