import SwiftUI
import UIKit
import ImageIO

struct LinkPreviewData: Decodable {
    var url: String
    var site: String
    var title: String
    var description: String
    var provider: String
    var image: String?
    var favicon: String?
}
@MainActor
final class PreviewService {
    static let shared = PreviewService()
    private let origin = "https://dawn-feather-b084.ethan-831.workers.dev"
    private let session = URLSession(configuration: .ephemeral)
    private var cache: [String: (Date, LinkPreviewData)] = [:]
    func clear() { cache.removeAll(); session.flush {} }
    static func links(in text: String) -> [URL] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.range(of: "^```|^(?:bash|curl|sudo|cd|npm|npx|git|python|node|codesign|xattr|defaults|VBoxManage)(?:\\s|$)", options: .regularExpression) != nil { return [] }
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return [] }
        var seen = Set<String>()
        return detector.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap(\.url).filter {
            $0.scheme == "https" && $0.user == nil && $0.password == nil && $0.absoluteString.utf8.count <= 4096 && seen.insert($0.absoluteString).inserted
        }.prefix(3).map { $0 }
    }
    func fetch(_ url: URL) async throws -> LinkPreviewData {
        if let value = cache[url.absoluteString], Date().timeIntervalSince(value.0) < 300 { return value.1 }
        var request = URLRequest(url: URL(string: origin + "/api/link-preview")!, timeoutInterval: 12)
        request.httpMethod = "POST"
        request.setValue(origin, forHTTPHeaderField: "Origin")
        request.setValue("1", forHTTPHeaderField: "X-Riilay-Preview")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["url": url.absoluteString])
        // This independent session never receives Google access tokens or cookies.
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count < 100_000 else { throw RelayFailure("Preview unavailable") }
        let preview = try JSONDecoder().decode(LinkPreviewData.self, from: data)
        if cache.count >= 160 { cache.removeAll() }
        cache[url.absoluteString] = (Date(), preview)
        return preview
    }
    func image(_ path: String) async throws -> UIImage? {
        guard let url = URL(string: path, relativeTo: URL(string: origin)), url.scheme == "https",
              url.host == "dawn-feather-b084.ethan-831.workers.dev", url.path == "/api/link-image" else { return nil }
        let (temporary, response) = try await session.download(from: url.absoluteURL)
        defer { try? FileManager.default.removeItem(at: temporary) }
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let size = (try FileManager.default.attributesOfItem(atPath: temporary.path)[.size] as? NSNumber)?.intValue,
              size <= 2 * 1024 * 1024 else { return nil }
        return await Task.detached(priority: .utility) {
            let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 800, kCGImageSourceCreateThumbnailWithTransform: true]
            guard let source = CGImageSourceCreateWithURL(temporary as CFURL, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil as UIImage? }
            return UIImage(cgImage: image)
        }.value
    }
}
struct RichLinkCard: View {
    var url: URL
    @State private var preview: LinkPreviewData?
    @State private var image: UIImage?
    @State private var favicon: UIImage?
    var body: some View {
        Group {
            if let preview {
                Link(destination: url) {
                    VStack(alignment: .leading, spacing: 6) {
                        if let image {
                            Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 180).clipShape(RoundedRectangle(cornerRadius: 10))
                                .overlay { if preview.provider.lowercased() == "youtube" { Image(systemName: "play.circle.fill").font(.system(size: 40)).foregroundStyle(.white).shadow(radius: 4) } }
                        }
                        HStack {
                            if let favicon { Image(uiImage: favicon).resizable().scaledToFit().frame(width: 18, height: 18) }
                            else { Image(systemName: "globe") }
                            Text(preview.provider.isEmpty ? preview.site : preview.provider).font(.caption2).opacity(0.7)
                        }
                        Text(preview.title).font(.subheadline.weight(.medium)).lineLimit(2)
                        if !preview.description.isEmpty { Text(preview.description).font(.caption).lineLimit(3).opacity(0.8) }
                        Text(url.absoluteString).font(.caption2).lineLimit(1).opacity(0.65)
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(10).background(Color.primary.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
                }.buttonStyle(.plain)
            }
        }.task(id: url) {
            do {
                let result = try await PreviewService.shared.fetch(url)
                try Task.checkCancellation(); preview = result
                if let path = result.image { image = try? await PreviewService.shared.image(path) }
                if let path = result.favicon { favicon = try? await PreviewService.shared.image(path) }
            } catch { /* The original link remains usable when previews are unavailable. */ }
        }
    }
}
