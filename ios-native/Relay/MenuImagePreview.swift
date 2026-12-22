import UIKit
import WebKit

// UIKit owns this preview controller and its bitmap. No live WK snapshot layer
// is ever moved into or restored over the scrolling conversation.
@MainActor
final class MenuImagePreview: UIViewController {
    private let photo = UIImageView()
    private var ended = false
    init(webView: WKWebView, rectangle: CGRect, cornerRadius: CGFloat) {
        super.init(nibName: nil, bundle: nil)
        let frame = rectangle.intersection(webView.bounds)
        guard frame.width > 0, frame.height > 0 else { return }
        let width = min(360, frame.width)
        preferredContentSize = CGSize(width: width, height: min(420, width * frame.height / frame.width))
        photo.contentMode = .scaleAspectFit; photo.backgroundColor = .clear
        photo.layer.cornerRadius = cornerRadius * width / frame.width
        photo.clipsToBounds = true; photo.isUserInteractionEnabled = false
        photo.accessibilityLabel = "Message preview"
        loadViewIfNeeded()
        let configuration = WKSnapshotConfiguration()
        configuration.rect = frame
        configuration.snapshotWidth = NSNumber(value: Double(width))
        configuration.afterScreenUpdates = false
        webView.takeSnapshot(with: configuration) { [weak self] image, _ in
            guard let self, !self.ended else { return }
            self.photo.image = image
        }
    }
    required init?(coder: NSCoder) { return nil }
    override func loadView() { view = photo }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        ended = true; photo.image = nil
    }
}
