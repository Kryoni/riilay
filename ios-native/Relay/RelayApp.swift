import SwiftUI

@main
@MainActor
struct RelayApp: App {
    @StateObject private var store = RelayStore()
    @AppStorage("relay-appearance") private var appearance = "system"
    var body: some Scene {
        WindowGroup {
            KeyboardLayout {
                ContentView().environmentObject(store).ignoresSafeArea(.keyboard)
            }.ignoresSafeArea()
                .preferredColorScheme(appearance == "system" ? nil : appearance == "dark" ? .dark : .light)
        }
    }
}
