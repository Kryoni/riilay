import UIKit
import UniformTypeIdentifiers
import ImageIO

// Keyboard photo suggestions deliver NSItemProviders, bypassing paste(_:).
// Keep all rich media out of the plain-text draft and stage the original items.
@MainActor
final class MessageTextView: UITextView, UITextPasteDelegate {
    var imagePaste: ((Data) -> Void)?
    var itemPaste: (([NSItemProvider]) -> Void)?
    var externalChange: (() -> Void)?
    var pasteFailure: ((String) -> Void)?
    private var consumingMedia = false
    // Configure only after UITextView's designated initialization has finished.
    // UIKit owns pasteConfiguration; canPaste/paste and the delegate supply our
    // additional image support without reconfiguring the text engine in init.
    func configurePaste() {
        pasteDelegate = self
    }
    func enableMediaInput() { allowsEditingTextAttributes = true }
    override func paste(_ sender: Any?) {
        if let image = UIPasteboard.general.image, let data = image.pngData(), let imagePaste { imagePaste(data) }
        else { super.paste(sender) }
    }
    override func paste(itemProviders: [NSItemProvider]) {
        if itemProviders.contains(where: Self.isMedia), let itemPaste { itemPaste(itemProviders) }
        else { super.paste(itemProviders: itemProviders) }
    }
    override func canPaste(_ itemProviders: [NSItemProvider]) -> Bool {
        isEditable && itemProviders.contains { Self.isMedia($0) || $0.hasItemConformingToTypeIdentifier(UTType.text.identifier) || $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }
    }
    override func insertAttributedText(_ string: NSAttributedString) {
        if let text = stageMedia(string) { if !text.isEmpty { super.insertText(text) }; externalChange?() }
        else { super.insertAttributedText(string) }
    }
    override func replace(_ range: UITextRange, withAttributedText attributedText: NSAttributedString) {
        if let text = stageMedia(attributedText) { if !text.isEmpty { super.replace(range, withText: text) }; externalChange?() }
        else { super.replace(range, withAttributedText: attributedText) }
    }
    func textPasteConfigurationSupporting(_ textPasteConfigurationSupporting: UITextPasteConfigurationSupporting, performPasteOf attributedString: NSAttributedString, to textRange: UITextRange) -> UITextRange {
        guard attributedString.length > 0 else { return textRange }
        let start = offset(from: beginningOfDocument, to: textRange.start)
        let replaced = offset(from: textRange.start, to: textRange.end)
        let text = boundedText(stageMedia(attributedString) ?? attributedString.string, utf16Limit: max(0,32000 - ((self.text ?? "").utf16.count - replaced)))
        guard !text.isEmpty else { externalChange?(); return textRange }
        // This is a plain-text composer: images become staged files, and pasted
        // HTML formatting does not alter the website's composer font or colors.
        replace(textRange, withText: text); externalChange?()
        let end = position(from: beginningOfDocument, offset: min((self.text ?? "").utf16.count, start + text.utf16.count)) ?? endOfDocument
        let beginning = position(from: beginningOfDocument, offset: min(start, (self.text ?? "").utf16.count)) ?? beginningOfDocument
        return self.textRange(from: beginning, to: end) ?? selectedTextRange ?? textRange
    }
    // Some keyboard paths write into textStorage without invoking paste(_:).
    // Drain those attachments before NativeInputs publishes the plain draft.
    func consumeInsertedMedia() {
        guard !consumingMedia, let value = attributedText, let split = PasteContent.split(value) else { return }
        consumingMedia = true; defer { consumingMedia = false }
        let selection = selectedRange
        _ = stageMedia(value)
        attributedText = NSAttributedString(string: split.text, attributes: typingAttributes)
        let originalStart = min(selection.location, value.length)
        let originalEnd = originalStart + min(selection.length, value.length-originalStart)
        let start = split.offset(afterRemovingFrom: originalStart)
        let end = split.offset(afterRemovingFrom: originalEnd)
        selectedRange = NSRange(location: min(start, split.text.utf16.count), length: max(0, end-start))
    }
    private func stageMedia(_ value: NSAttributedString) -> String? {
        guard let split = PasteContent.split(value) else { return nil }
        var providers: [NSItemProvider] = []
        for object in split.attachments {
            guard let attachment = object as? NSTextAttachment else { continue }
            let data = attachment.contents ?? attachment.fileWrapper?.regularFileContents
            if let data, let source = CGImageSourceCreateWithData(data as CFData, nil), let type = CGImageSourceGetType(source) {
                let provider = NSItemProvider(item: data as NSData, typeIdentifier: type as String)
                provider.suggestedName = attachment.fileWrapper?.preferredFilename
                providers.append(provider)
            } else if let image = attachment.image { providers.append(NSItemProvider(object: image)) }
        }
        if !providers.isEmpty, let itemPaste { itemPaste(providers) }
        else { pasteFailure?("Could not read the keyboard photo. Use + → Photo Library to choose it.") }
        return split.text
    }
    func textPasteConfigurationSupporting(_ textPasteConfigurationSupporting: UITextPasteConfigurationSupporting, transform item: UITextPasteItem) {
        if Self.isMedia(item.itemProvider), let itemPaste {
            itemPaste([item.itemProvider]); item.setNoResult()
        } else { item.setDefaultResult() }
    }
    private static func isMedia(_ provider: NSItemProvider) -> Bool {
        provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) || provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) || provider.canLoadObject(ofClass: UIImage.self)
    }
}

enum PastedItems {
    static func read(_ providers: [NSItemProvider], into directory: URL) async throws -> (String, [URL]) {
        var text: [String] = [], files: [URL] = []
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        for provider in providers {
            do {
                if !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier), let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) {
                    let data: Data = try await withCheckedThrowingContinuation { continuation in
                        _ = provider.loadDataRepresentation(forTypeIdentifier: type) { data, failure in
                            if let data { continuation.resume(returning: data) }
                            else { continuation.resume(throwing: failure ?? RelayFailure("The pasted photo was empty.")) }
                        }
                    }
                    guard let source = CGImageSourceCreateWithData(data as CFData, nil), let actual = CGImageSourceGetType(source) else { throw RelayFailure("Could not decode the pasted photo.") }
                    let ext = UTType(actual as String)?.preferredFilenameExtension ?? "img"
                    let folder = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    var name = safeName(provider.suggestedName ?? "image." + ext)
                    if (name as NSString).pathExtension.isEmpty { name += "." + ext }
                    let url = folder.appendingPathComponent(name)
                    try data.write(to: url, options: .atomic); files.append(url); continue
                }
                let (value, urls) = try await IncomingItems.read([provider], into: directory)
                if !value.isEmpty { text.append(value) }; files += urls
            } catch {
                // Some keyboard suggestions expose a UIImage object but no file
                // representation. Decode that object instead of silently dropping it.
                guard provider.canLoadObject(ofClass: UIImage.self) else { throw error }
                let image: UIImage = try await withCheckedThrowingContinuation { continuation in
                    _ = provider.loadObject(ofClass: UIImage.self) { object, failure in
                        if let image = object as? UIImage { continuation.resume(returning: image) }
                        else { continuation.resume(throwing: failure ?? RelayFailure("Could not paste this photo.")) }
                    }
                }
                guard let data = await Task.detached(priority: .userInitiated, operation: { image.pngData() }).value else { throw RelayFailure("Could not prepare the pasted photo.") }
                let url = directory.appendingPathComponent(UUID().uuidString + ".png")
                try data.write(to: url, options: .atomic); files.append(url)
            }
        }
        return (text.joined(separator: "\n"), files)
    }
}
