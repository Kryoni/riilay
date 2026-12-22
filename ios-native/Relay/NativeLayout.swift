import SwiftUI
import UIKit

// UIKit owns keyboard avoidance; the hosted SwiftUI tree must not apply it twice.
struct KeyboardLayout<Content: View>: UIViewControllerRepresentable {
    var content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }
    func makeUIViewController(context: Context) -> KeyboardController<Content> { KeyboardController(content: content) }
    func updateUIViewController(_ controller: KeyboardController<Content>, context: Context) { controller.host.rootView = content }
}
final class KeyboardController<Content: View>: UIViewController {
    let host: UIHostingController<Content>
    init(content: Content) { host = UIHostingController(rootView: content); super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor { traits in traits.userInterfaceStyle == .dark ? UIColor(red: 20/255, green: 20/255, blue: 19/255, alpha: 1) : UIColor(red: 247/255, green: 245/255, blue: 240/255, alpha: 1) }
        if #available(iOS 17.0, *) { view.keyboardLayoutGuide.usesBottomSafeArea = false }
        addChild(host)
        // The main screen paints one background across the entire window.
        // Its controls receive physical window insets through the native bridge;
        // reserving SwiftUI container insets here would crop that background.
        if #available(iOS 16.4, *) { host.safeAreaRegions = [] }
        host.view.backgroundColor = .clear
        host.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        host.didMove(toParent: self)
    }
}
