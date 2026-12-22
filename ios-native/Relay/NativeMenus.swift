import UIKit
import WebKit

// DOM rectangles identify items; UIKit owns the actual menus and their gestures.
@MainActor
final class NativeMenus: NSObject, UIContextMenuInteractionDelegate, UIEditMenuInteractionDelegate {
    private struct Target {
        var recordID: String
        var fileID: String?
        var frame: CGRect
        var previewFrame: CGRect
        var cornerRadius: CGFloat
    }
    private weak var view: WKWebView?
    private let add = UIButton(type: .custom)
    private var targets: [Target] = []
    private var selected: Target?
    private var previewSource: UIView?
    private var previewSession: UUID?
    private var context: UIContextMenuInteraction?
    private var edit: UIEditMenuInteraction?
    private var editAnchor: UIView?
    var records: () -> [Record] = { [] }
    var pending: (Record) -> Bool = { _ in false }
    var perform: ((String, [String: Any]) -> Void)?
    init(view: WKWebView) {
        self.view = view
        super.init()
        add.accessibilityLabel = "Attach photos or files"
        add.accessibilityIdentifier = "riilay.native.attach"
        add.setImage(UIImage(systemName: "plus", withConfiguration: UIImage.SymbolConfiguration(pointSize: 23)), for: .normal)
        add.tintColor = .label
        add.showsMenuAsPrimaryAction = true
        add.preferredMenuElementOrder = .fixed
        add.menu = UIMenu(children: [
            action("Photo Library", "photo.on.rectangle", "photos"),
            action("Choose Files", "folder", "files"),
            action("Take Photo", "camera", "camera")
        ])
        add.isHidden = true
        // The menu's source is only the plus button, outside the glass effect.
        // UIKit can lift/hide that source without lifting the whole composer.
        view.addSubview(add)
    }
    private func action(_ title: String, _ symbol: String, _ name: String, _ arguments: [String: Any] = [:], destructive: Bool = false, disabled: Bool = false) -> UIAction {
        var attributes: UIMenuElement.Attributes = []
        if destructive { attributes.insert(.destructive) }
        if disabled { attributes.insert(.disabled) }
        return UIAction(title: title, image: UIImage(systemName: symbol), attributes: attributes) { [weak self] _ in
            self?.view?.endEditing(true)
            self?.perform?(name, arguments)
        }
    }
    private func rectangle(_ value: Any?) -> CGRect? {
        guard let object = value as? [String: Any],
              let x = object["x"] as? Double, let y = object["y"] as? Double,
              let w = object["width"] as? Double, let h = object["height"] as? Double,
              [x,y,w,h].allSatisfy({ $0.isFinite }), w > 0, h > 0 else { return nil }
        return CGRect(x: x, y: y, width: w, height: h)
    }
    func apply(_ layout: [String: Any]) {
        // SwiftUI creates this controller before the WKWebView joins a window.
        // Menu interactions are installed only after its first real DOM layout.
        if context == nil, let view, view.window != nil, view.bounds.width > 0, view.bounds.height > 0 {
            let interaction = UIContextMenuInteraction(delegate: self)
            context = interaction
            view.addInteraction(interaction)
        }
        if let frame = rectangle(layout["attach"]), let view, let host = add.superview { add.frame = host.convert(frame, from: view); add.isHidden = false }
        else { add.isHidden = true }
        targets = (layout["items"] as? [[String: Any]] ?? []).prefix(250).compactMap { item in
            guard let id = item["recordID"] as? String, let frame = rectangle(item["rect"]) else { return nil }
            let radius = item["cornerRadius"] as? Double ?? 18
            return Target(recordID: id, fileID: item["fileID"] as? String, frame: frame, previewFrame: rectangle(item["previewRect"]) ?? frame, cornerRadius: radius.isFinite ? CGFloat(max(0,min(60,radius))) : 18)
        }
    }
    func enabled(_ value: Bool) { add.isEnabled = value }
    private func menu(_ target: Target) -> UIMenu? {
        guard let record = records().first(where: { $0.id == target.recordID }) else { return nil }
        var children: [UIMenuElement] = []
        if let id = target.fileID {
            guard let file = record.attachments.first(where: { $0.id == id }) else { return nil }
            let args: [String: Any] = ["id": id]
            if file.mimeType.hasPrefix("image/") || file.mimeType.hasPrefix("video/") {
                // Media details live here rather than below every preview.
                // A disabled native row provides a title, size and media icon
                // without adding a selectable no-op or changing file actions.
                let details = UIAction(title: file.name,
                    subtitle: ByteCountFormatter.string(fromByteCount: Int64(file.size), countStyle: .file),
                    image: UIImage(systemName: file.mimeType.hasPrefix("video/") ? "film" : "photo"), attributes: .disabled) { _ in }
                children.append(UIMenu(options: .displayInline, children: [details]))
            }
            if file.mimeType.hasPrefix("image/") {
                children.append(action("Copy Image", "doc.on.doc", "copyImage", args, disabled: file.size > 20 * 1024 * 1024))
                children.append(action("Save to Photos", "square.and.arrow.down", "savePhoto", args))
            }
            children.append(action("Save to Files", "folder", "download", args))
            children.append(action("Share", "square.and.arrow.up", "shareFile", args))
            children.append(action("Open in Google Drive", "arrow.up.forward.app", "openDrive", args))
            if !record.text.isEmpty {
                children.append(UIMenu(title: "Message Text", image: UIImage(systemName: "text.bubble"), children: [
                    action("Copy Text", "doc.on.doc", "copyText", ["text": record.text]),
                    action("Share Text", "square.and.arrow.up", "shareText", ["text": record.text])
                ]))
            }
        } else {
            if !record.text.isEmpty {
                children.append(action("Copy Text", "doc.on.doc", "copyText", ["text": record.text]))
                children.append(action("Share Text", "square.and.arrow.up", "shareText", ["text": record.text]))
            }
        }
        var deletion: [String: Any] = ["recordID": record.id]
        if let id = target.fileID { deletion["fileID"] = id }
        children.append(UIMenu(options: .displayInline, children: [action(target.fileID == nil ? "Delete Transfer" : "Delete File", "trash", "requestDelete", deletion, destructive: true, disabled: pending(record))]))
        return UIMenu(children: children)
    }
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configurationForMenuAtLocation location: CGPoint) -> UIContextMenuConfiguration? {
        // Attachment rectangles come before their containing message rectangle.
        guard let target = targets.first(where: { $0.frame.contains(location) }), let menu = menu(target) else { return nil }
        clearPreview()
        selected = target
        previewSession = UUID()
        let configuration = UIContextMenuConfiguration(identifier: target.recordID as NSString, previewProvider: { [weak view = self.view] in
            guard let view else { return nil }
            return MenuImagePreview(webView: view, rectangle: target.previewFrame, cornerRadius: target.cornerRadius)
        }) { _ in menu }
        configuration.preferredMenuElementOrder = .fixed
        return configuration
    }
    private func preview(create: Bool) -> UITargetedPreview? {
        guard let view, let selected else { return nil }
        // The bridge lifts the whole card for single-item messages, but only
        // the selected attachment/image for a group. Never snapshot the album.
        let frame = selected.previewFrame.intersection(view.bounds)
        guard frame.width > 0, frame.height > 0 else { return nil }
        // The animation anchor has no image/layer content. The actual preview
        // is a bitmap in UIKit's preview controller, never a live WK snapshot
        // that UIKit could restore as an orphan over the scrolling document.
        if previewSource == nil {
            guard create else { return nil }
            let snapshot = UIView(frame: frame); snapshot.backgroundColor = .clear
            snapshot.frame = frame; snapshot.isUserInteractionEnabled = false
            snapshot.accessibilityElementsHidden = true
            view.addSubview(snapshot); previewSource = snapshot
        }
        guard let snapshot = previewSource else { return nil }
        let parameters = UIPreviewParameters(); parameters.backgroundColor = .clear
        parameters.visiblePath = UIBezierPath(roundedRect: CGRect(origin: .zero, size: frame.size), cornerRadius: selected.cornerRadius)
        return UITargetedPreview(view: snapshot, parameters: parameters, target: UIPreviewTarget(container: view, center: CGPoint(x: frame.midX, y: frame.midY)))
    }
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration, highlightPreviewForItemWithIdentifier identifier: NSCopying) -> UITargetedPreview? { preview(create: true) }
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration, dismissalPreviewForItemWithIdentifier identifier: NSCopying) -> UITargetedPreview? { preview(create: false) }
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration, animator: UIContextMenuInteractionAnimating?) { view?.endEditing(true) }
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration, animator: UIContextMenuInteractionAnimating?) {
        let source = previewSource, session = previewSession
        let cleanup = { [weak self] in
            source?.removeFromSuperview()
            guard let self, self.previewSession == session else { return }
            self.previewSource = nil; self.previewSession = nil; self.selected = nil
        }
        // Let UIKit finish restoring its source hierarchy before removing ours.
        if let animator { animator.addCompletion { DispatchQueue.main.async(execute: cleanup) } }
        else { cleanup() }
    }
    private func clearPreview() {
        previewSource?.removeFromSuperview(); previewSource = nil
        previewSession = nil; selected = nil
    }
    // VoiceOver, hardware-keyboard and explicit action-button invocation use the
    // public edit-menu presenter; touch holds use the context interaction above.
    func show(_ arguments: [String: Any]) {
        guard let view, view.window != nil, let id = arguments["recordID"] as? String, let frame = rectangle(arguments["rect"]) else { return }
        selected = Target(recordID: id, fileID: arguments["fileID"] as? String, frame: frame, previewFrame: frame, cornerRadius: 18)
        guard let selected, menu(selected) != nil else { return }
        view.endEditing(true)
        // Keep the optional edit menu on its own host. WKWebView and UIKit's
        // native fields retain their system-owned editing interactions.
        if edit == nil {
            let anchor = UIView(frame: view.bounds)
            anchor.backgroundColor = .clear; anchor.isUserInteractionEnabled = false
            view.addSubview(anchor); editAnchor = anchor
            let interaction = UIEditMenuInteraction(delegate: self)
            edit = interaction; anchor.addInteraction(interaction)
        }
        editAnchor?.frame = view.bounds
        DispatchQueue.main.async { [weak self] in
            guard let self, self.view?.window != nil else { return }
            self.edit?.presentEditMenu(with: UIEditMenuConfiguration(identifier: id as NSString, sourcePoint: CGPoint(x: frame.midX, y: frame.minY)))
        }
    }
    func editMenuInteraction(_ interaction: UIEditMenuInteraction, menuFor configuration: UIEditMenuConfiguration, suggestedActions: [UIMenuElement]) -> UIMenu? { selected.flatMap { menu($0) } }
    func editMenuInteraction(_ interaction: UIEditMenuInteraction, targetRectFor configuration: UIEditMenuConfiguration) -> CGRect { selected?.frame ?? .zero }
    func remove() {
        edit?.dismissMenu(); context?.dismissMenu()
        clearPreview()
        if let context { view?.removeInteraction(context) }
        editAnchor?.removeFromSuperview(); editAnchor = nil; edit = nil; context = nil
        add.removeFromSuperview()
    }
}

