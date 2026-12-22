import Foundation

// UIKit's NSAttachment key is also readable in the Foundation-only Mac checks.
// Keep UTF-16 ranges because UITextView selections use NSString indexing.
struct PasteContent {
    var text: String
    var attachments: [Any]
    var removed: [NSRange]
    static func split(_ value: NSAttributedString) -> PasteContent? {
        var attachments: [Any] = [], ranges: [NSRange] = []
        value.enumerateAttribute(NSAttributedString.Key("NSAttachment"), in: NSRange(location: 0, length: value.length)) { attachment, range, _ in
            guard let attachment else { return }
            attachments.append(attachment); ranges.append(range)
        }
        guard !attachments.isEmpty else { return nil }
        let text = NSMutableString(string: value.string)
        for range in ranges.reversed() { text.deleteCharacters(in: range) }
        return PasteContent(text: text as String, attachments: attachments, removed: ranges)
    }
    func offset(afterRemovingFrom offset: Int) -> Int {
        max(0, offset - removed.reduce(0) { total, range in total + max(0, min(range.length, offset - range.location)) })
    }
}
