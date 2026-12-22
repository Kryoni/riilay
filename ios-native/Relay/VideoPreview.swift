import SwiftUI
import AVKit
import ImageIO

struct VideoPreviewSheet: View {
    var url: URL
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer
    @State private var fullscreen = false
    init(url: URL) { self.url = url; _player = State(initialValue: AVPlayer(url: url)) }
    var body: some View {
        NavigationStack {
            NativeVideoPlayer(player: player, fullscreen: $fullscreen)
                .background(Color.black)
                .navigationTitle("Video").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Close") { player.pause(); dismiss() }.accessibilityLabel("Close video") }
                    ToolbarItem(placement: .primaryAction) { ShareLink(item: url) { Image(systemName: "square.and.arrow.up") }.accessibilityLabel("Share video") }
                }
                .toolbar(fullscreen ? .hidden : .visible, for: .navigationBar)
        }
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
        .onAppear { player.play() }
        .onDisappear { player.pause() }
    }
}

private struct NativeVideoPlayer: UIViewControllerRepresentable {
    var player: AVPlayer
    @Binding var fullscreen: Bool
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let controller = AVPlayerViewController()
        controller.player = player; controller.showsPlaybackControls = true
        controller.allowsPictureInPicturePlayback = true
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ controller: AVPlayerViewController, context: Context) {
        context.coordinator.parent = self
        if controller.player !== player { controller.player = player }
    }
    static func dismantleUIViewController(_ controller: AVPlayerViewController, coordinator: Coordinator) {
        controller.delegate = nil
        controller.player?.pause(); controller.player = nil
    }
    final class Coordinator: NSObject, AVPlayerViewControllerDelegate {
        var parent: NativeVideoPlayer
        init(_ parent: NativeVideoPlayer) { self.parent = parent }
        func playerViewController(_ playerViewController: AVPlayerViewController, willBeginFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator) {
            parent.fullscreen = true
            coordinator.animate(alongsideTransition: nil) { [weak self] context in
                if context.isCancelled { self?.parent.fullscreen = false }
            }
        }
        func playerViewController(_ playerViewController: AVPlayerViewController, willEndFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator) {
            coordinator.animate(alongsideTransition: nil) { [weak self] context in
                if !context.isCancelled { self?.parent.fullscreen = false }
            }
        }
    }
}

enum VideoPoster {
    static func png(local: URL) async throws -> Data {
        try await Task.detached(priority: .utility) {
            let generator = AVAssetImageGenerator(asset: AVURLAsset(url: local))
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width: 800, height: 800)
            let (image, _) = try await generator.image(at: .zero)
            guard let data = UIImage(cgImage: image).pngData() else { throw RelayFailure("Video preview unavailable.") }
            return data
        }.value
    }
}
