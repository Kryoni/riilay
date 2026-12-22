import SwiftUI
import UniformTypeIdentifiers

struct ShareSheet: View {
    var payload: SharePayload
    var body: some View {
        if payload.preview, let url = payload.items.first as? URL,
           payload.videoPreview || UTType(filenameExtension: url.pathExtension)?.conforms(to: .movie) == true {
            VideoPreviewSheet(url: url)
        } else if payload.preview, let url = payload.items.first as? URL,
           payload.imagePreview || UTType(filenameExtension: url.pathExtension)?.conforms(to: .image) == true {
            ImagePreviewSheet(url: url)
        } else {
            ShareController(payload: payload)
            .presentationDetents(payload.preview || payload.export ? [.large] : [.medium, .large])
            .presentationDragIndicator(.visible)
        }
    }
}
