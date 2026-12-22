import SwiftUI
import UIKit
import ImageIO

// One image viewer for conversation previews and Recent Files. The explicit
// Close action is always available; dismissal never depends on the grabber.
struct ImagePreviewSheet: View {
    var url: URL
    @Environment(\.dismiss) private var dismiss
    @State private var image: UIImage?
    @State private var failed = false
    var body: some View {
        NavigationStack {
            Group {
                if let image { ZoomableImage(image: image).accessibilityLabel(url.lastPathComponent) }
                // Keep native support for formats ImageIO cannot decode here.
                else if failed { ShareController(payload: SharePayload(items: [url], preview: true)) }
                else { ProgressView("Opening image…") }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(uiColor: .systemBackground))
            .navigationTitle("Image")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Close") { dismiss() }.accessibilityLabel("Close image") }
                ToolbarItem(placement: .primaryAction) { ShareLink(item: url) { Image(systemName: "square.and.arrow.up") }.accessibilityLabel("Share image") }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .task(id: url) {
            image = nil; failed = false
            // Decode off the main thread and bound memory for very large photos.
            // The original URL is retained for sharing without recompression.
            let decoded = await Task.detached(priority: .userInitiated) { () -> UIImage? in
                let options: [CFString: Any] = [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceThumbnailMaxPixelSize: 4096,
                    kCGImageSourceCreateThumbnailWithTransform: true
                ]
                guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                      let bitmap = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
                return UIImage(cgImage: bitmap)
            }.value
            guard !Task.isCancelled else { return }
            image = decoded; failed = decoded == nil
        }
    }
}

private struct ZoomableImage: UIViewRepresentable {
    var image: UIImage
    func makeUIView(context: Context) -> ImageZoomScroll { ImageZoomScroll(image: image) }
    func updateUIView(_ view: ImageZoomScroll, context: Context) { view.setImage(image) }
}

private final class ImageZoomScroll: UIScrollView, UIScrollViewDelegate {
    private let photo = UIImageView()
    private var fittedSize = CGSize.zero
    init(image: UIImage) {
        super.init(frame: .zero)
        delegate = self; backgroundColor = .clear
        contentInsetAdjustmentBehavior = .never
        showsVerticalScrollIndicator = false; showsHorizontalScrollIndicator = false
        bouncesZoom = true
        photo.isUserInteractionEnabled = true; photo.contentMode = .scaleAspectFit
        addSubview(photo)
        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(toggleZoom(_:)))
        doubleTap.numberOfTapsRequired = 2; addGestureRecognizer(doubleTap)
        setImage(image)
    }
    required init?(coder: NSCoder) { return nil }
    func setImage(_ image: UIImage) {
        guard photo.image !== image else { return }
        minimumZoomScale = 1; maximumZoomScale = 1; setZoomScale(1, animated: false)
        photo.image = image; photo.frame = CGRect(origin: .zero, size: image.size)
        contentSize = image.size; fittedSize = .zero; setNeedsLayout()
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.width > 0, bounds.height > 0, let image = photo.image,
              image.size.width > 0, image.size.height > 0 else { return }
        if fittedSize != bounds.size {
            fittedSize = bounds.size
            let fit = min(bounds.width / image.size.width, bounds.height / image.size.height)
            maximumZoomScale = max(1, fit * 6); minimumZoomScale = fit
            setZoomScale(fit, animated: false)
        }
        centerPhoto()
    }
    private func centerPhoto() {
        let vertical = max(0, (bounds.height - photo.frame.height) / 2)
        let horizontal = max(0, (bounds.width - photo.frame.width) / 2)
        let insets = UIEdgeInsets(top: vertical, left: horizontal, bottom: vertical, right: horizontal)
        if contentInset != insets { contentInset = insets }
    }
    func viewForZooming(in scrollView: UIScrollView) -> UIView? { photo }
    func scrollViewDidZoom(_ scrollView: UIScrollView) { centerPhoto() }
    @objc private func toggleZoom(_ gesture: UITapGestureRecognizer) {
        let animated = !UIAccessibility.isReduceMotionEnabled
        if zoomScale > minimumZoomScale * 1.05 { setZoomScale(minimumZoomScale, animated: animated) }
        else {
            let scale = min(maximumZoomScale, minimumZoomScale * 2.5)
            let point = gesture.location(in: photo)
            let size = CGSize(width: bounds.width / scale, height: bounds.height / scale)
            zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: animated)
        }
    }
}
