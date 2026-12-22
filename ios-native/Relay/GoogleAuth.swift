import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit

#if RIILAY_SHARE_EXTENSION
protocol GooglePresentationContext {}
#else
typealias GooglePresentationContext = ASWebAuthenticationPresentationContextProviding
#endif

@MainActor
final class GoogleAuth: NSObject, GooglePresentationContext {
    static let driveScope = "https://www.googleapis.com/auth/drive.file"
    private(set) var credentials: Credentials?
    #if !RIILAY_SHARE_EXTENSION
    private var session: ASWebAuthenticationSession?
    #endif
    private var refreshing: Task<String, Error>?
    private let clientID = Bundle.main.object(forInfoDictionaryKey: "GoogleClientID") as? String ?? ""
    private let scheme = Bundle.main.object(forInfoDictionaryKey: "GoogleRedirectScheme") as? String ?? ""
    private let service = "riilay.GoogleOAuth"

    override init() {
        super.init()
        for shared in [true, false] {
            if shared && !SharedSpace.available { continue }
            for service in [self.service, "Relay.GoogleOAuth"] {
                if let value = read(keychainQuery(service: service, shared: shared)) {
                    credentials = value
                    // Migrate the original local Keychain item without signing out.
                    #if !RIILAY_SHARE_EXTENSION
                    try? save(value)
                    #endif
                    return
                }
            }
        }
    }
    private func keychainQuery(service: String? = nil, shared: Bool = false) -> [String: Any] {
        var query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service ?? self.service, kSecAttrAccount as String: "dev.relay.transfer"]
        if shared { query[kSecAttrAccessGroup as String] = SharedSpace.identifier }
        return query
    }
    private func read(_ base: [String: Any]) -> Credentials? {
        var query = base; query[kSecReturnData as String] = true; query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Credentials.self, from: data)
    }
    private func write(_ data: Data, query: [String: Any]) -> OSStatus {
        let updated = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if updated != errSecItemNotFound { return updated }
        var item = query; item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil)
    }
    private func save(_ value: Credentials) throws {
        let data = try JSONEncoder().encode(value)
        guard write(data, query: keychainQuery()) == errSecSuccess else { throw RelayFailure("Could not save Google sign-in in the iPhone Keychain.") }
        if SharedSpace.available { _ = write(data, query: keychainQuery(shared: true)) }
        credentials = value
    }
    var sharedCredentialsAvailable: Bool {
        SharedSpace.available && credentials != nil && read(keychainQuery(shared: true))?.profile.sub == credentials?.profile.sub
    }
    func revoke() async throws {
        guard let token = credentials?.refreshToken else { return }
        var form = URLComponents(); form.queryItems = [URLQueryItem(name: "token", value: token)]
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/revoke")!)
        request.httpMethod = "POST"; request.timeoutInterval = 30
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data((form.percentEncodedQuery ?? "").utf8)
        let (_, response) = try await URLSession.shared.data(for: request)
        guard let status = (response as? HTTPURLResponse)?.statusCode, [200, 400].contains(status) else { throw RelayFailure("Google could not revoke access. Try again while online.") }
    }
    func signOut() {
        #if !RIILAY_SHARE_EXTENSION
        session?.cancel(); session = nil
        #endif
        refreshing?.cancel(); refreshing = nil
        for service in [self.service, "Relay.GoogleOAuth"] {
            SecItemDelete(keychainQuery(service: service) as CFDictionary)
            if SharedSpace.available { SecItemDelete(keychainQuery(service: service, shared: true) as CFDictionary) }
        }
        credentials = nil
    }
    #if !RIILAY_SHARE_EXTENSION
    private func randomToken() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { throw RelayFailure("Could not prepare secure Google sign-in.") }
        return base64URL(Data(bytes))
    }
    private func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
    func signIn() async throws -> GoogleProfile {
        defer { session = nil }
        guard !clientID.isEmpty, !scheme.isEmpty else { throw RelayFailure("Google iOS configuration is missing from this build.") }
        let verifier = try randomToken(), state = try randomToken()
        let redirect = scheme + ":/oauth2redirect"
        var url = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        url.queryItems = ["client_id": clientID, "redirect_uri": redirect, "response_type": "code",
            "scope": "openid email profile " + Self.driveScope, "state": state, "code_challenge_method": "S256",
            "code_challenge": base64URL(Data(SHA256.hash(data: Data(verifier.utf8)))),
            "access_type": "offline", "prompt": "consent select_account"].map { URLQueryItem(name: $0.key, value: $0.value) }
        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url.url!, callbackURLScheme: scheme) { callback, error in
                if let error { continuation.resume(throwing: error) }
                else if let callback { continuation.resume(returning: callback) }
                else { continuation.resume(throwing: RelayFailure("Google sign-in did not return a response.")) }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() { self.session = nil; continuation.resume(throwing: RelayFailure("Could not open Google sign-in.")) }
        }
        session = nil
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func parameter(_ key: String) -> String? { items.first { $0.name == key }?.value }
        guard callback.scheme == scheme, parameter("state") == state else { throw RelayFailure("Google sign-in response could not be verified.") }
        if let error = parameter("error") { throw RelayFailure(error == "access_denied" ? "Google sign-in was cancelled." : "Google sign-in was not approved.") }
        guard let code = parameter("code") else { throw RelayFailure("Google sign-in did not provide a code.") }
        let token = try await exchange(["client_id": clientID, "code": code, "code_verifier": verifier, "redirect_uri": redirect, "grant_type": "authorization_code"])
        guard token.scope?.split(separator: " ").contains(Substring(Self.driveScope)) == true else { throw RelayFailure("Allow riilay access to its Google Drive files, then reconnect.") }
        var request = URLRequest(url: URL(string: "https://www.googleapis.com/oauth2/v3/userinfo")!)
        request.setValue("Bearer " + token.access_token, forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw RelayFailure("Could not read your Google account.") }
        let profile = try JSONDecoder().decode(GoogleProfile.self, from: data)
        let refresh = token.refresh_token ?? (credentials?.profile.sub == profile.sub ? credentials?.refreshToken : nil)
        guard let refresh, !refresh.isEmpty else { throw RelayFailure("Google did not provide a refresh token. Reconnect and approve access again.") }
        try save(Credentials(accessToken: token.access_token, refreshToken: refresh, expires: Date().addingTimeInterval(token.expires_in - 60), profile: profile))
        return profile
    }
    #endif
    private struct Token: Decodable {
        var access_token: String
        var refresh_token: String?
        var expires_in: Double
        var scope: String?
    }
    private func exchange(_ parameters: [String: String]) async throws -> Token {
        var body = URLComponents()
        body.queryItems = parameters.map { URLQueryItem(name: $0.key, value: $0.value) }
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data((body.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").utf8)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw RelayFailure("Google sign-in expired or was rejected. Reconnect Google in Settings.") }
        return try JSONDecoder().decode(Token.self, from: data)
    }
    func accessToken(force: Bool = false) async throws -> String {
        if SharedSpace.available {
            let saved = read(keychainQuery(shared: true))
            #if RIILAY_SHARE_EXTENSION
            guard let saved, saved.profile.sub == credentials?.profile.sub else { throw RelayFailure("Open riilay and reconnect Google to finish this share.") }
            credentials = saved
            #else
            if let saved, saved.profile.sub == credentials?.profile.sub { credentials = saved }
            #endif
        }
        guard let current = credentials else { throw RelayFailure("Connect Google to continue.") }
        if !force && current.expires > Date() { return current.accessToken }
        if let refreshing { return try await refreshing.value }
        let task = Task { @MainActor in
            let token = try await exchange(["client_id": clientID, "refresh_token": current.refreshToken, "grant_type": "refresh_token"])
            try Task.checkCancellation()
            guard credentials?.profile.sub == current.profile.sub else { throw RelayFailure("The Google account changed.") }
            var updated = current
            updated.accessToken = token.access_token
            updated.refreshToken = token.refresh_token ?? current.refreshToken
            updated.expires = Date().addingTimeInterval(token.expires_in - 60)
            #if RIILAY_SHARE_EXTENSION
            guard SharedSpace.account()?.profile.sub == current.profile.sub else { throw RelayFailure("The Google account changed. Open riilay to continue.") }
            #endif
            try save(updated)
            return updated.accessToken
        }
        refreshing = task
        defer { refreshing = nil }
        return try await task.value
    }
    #if !RIILAY_SHARE_EXTENSION
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
    #endif
}
