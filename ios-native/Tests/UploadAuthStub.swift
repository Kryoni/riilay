import Foundation

// Test-only auth: no credentials, Keychain, network or Google account required.
@MainActor
final class GoogleAuth {
    var credentials: Credentials?
    func accessToken(force: Bool = false) async throws -> String { "offline-upload-test" }
}
