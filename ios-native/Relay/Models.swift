import Foundation
import CryptoKit

struct RelayFailure: LocalizedError {
    let message: String
    var errorDescription: String? { message }
    init(_ message: String) { self.message = message }
}
struct Sender: Codable, Equatable {
    var deviceId: String
    var name: String
    var platform: String
    var os: String?
}
struct Attachment: Codable, Identifiable, Equatable {
    var id: String
    var name: String
    var size: Int64
    var mimeType: String
}
struct Record: Codable, Identifiable, Equatable {
    var version = 1
    var id: String
    var text: String
    var createdAt: String
    var sender: Sender
    var target = "all"
    var attachments: [Attachment]
    var date: Date { parseDate(createdAt) ?? .distantPast }
    func validate() throws {
        guard version == 1, validID(id), id.count <= 100, text.utf16.count <= 32000,
              ["all", "iphone", "windows"].contains(target), parseDate(createdAt) != nil,
              !sender.deviceId.isEmpty, sender.name.count <= 120,
              ["iphone", "windows"].contains(sender.platform), attachments.count <= 20,
              attachments.allSatisfy({ validID($0.id) && $0.name.count <= 240 && $0.size >= 0 && $0.size <= 5_497_558_138_880 && $0.mimeType.count <= 120 })
        else { throw RelayFailure("Invalid transfer record.") }
    }
}
struct StagedFile: Codable, Identifiable {
    var id: String
    var name: String
    var size: Int64
    var mimeType: String
    var storedName: String
}
struct Pending: Codable, Identifiable {
    var record: Record
    var files: [StagedFile]
    var manifestID: String?
    var sessions: [String: String] = [:]
    var error: String?
    var id: String { record.id }
}
struct Snapshot: Codable {
    var records: [Record] = []
    var outbox: [Pending] = []
    var draft = ""
    var staged: [StagedFile] = []
    var folderID: String?
    var storageBytes: Int64?
    // Optional so existing installs can restore their history without migration.
    var manifestRecords: [String: String]?
    var historyIndex: [String: String]?
    var storageLimitBytes: Int64?
    var cleanupPolicy: CleanupPolicy?
    var manifestRevisions: [String: String]?
    var lastSync: String?
    var driveChangesToken: String?
}
struct GoogleProfile: Codable {
    var sub: String
    var name: String
    var email: String
    var picture: String?
}
struct Credentials: Codable {
    var accessToken: String
    var refreshToken: String
    var expires: Date
    var profile: GoogleProfile
}
let maxTransferFileBytes: Int64 = 5_497_558_138_880
struct DriveFile: Codable, Equatable {
    var id: String
    var name: String?
    var size: String?
    var appProperties: [String: String]?
    var createdTime: String?
    var modifiedTime: String?
    var mimeType: String?
    var trashed: Bool?
}
func validID(_ value: String) -> Bool {
    value.range(of: "^[A-Za-z0-9_-]{10,200}$", options: .regularExpression) != nil
}
func safeName(_ name: String) -> String {
    let bad = CharacterSet(charactersIn: "<>:\"/\\|?*").union(.controlCharacters)
    let value = String(name.unicodeScalars.map { bad.contains($0) ? "_" : String($0) }.joined().prefix(180))
        .trimmingCharacters(in: CharacterSet(charactersIn: ". "))
    return value.isEmpty ? "file" : value
}
func digest(_ string: String) -> String {
    SHA256.hash(data: Data(string.utf8)).map { String(format: "%02x", $0) }.joined()
}
func timestamp(_ date: Date = Date()) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.string(from: date)
}
func parseDate(_ string: String) -> Date? {
    RecordDates.parse(string)
}
private enum RecordDates {
    static let cache = NSCache<NSString, NSDate>()
    static let lock = NSLock()
    static let fractional: ISO8601DateFormatter = {
        let value = ISO8601DateFormatter(); value.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return value
    }()
    static let whole = ISO8601DateFormatter()
    static func parse(_ string: String) -> Date? {
        if let cached = cache.object(forKey: string as NSString) { return cached as Date }
        lock.lock(); defer { lock.unlock() }
        guard let date = fractional.date(from: string) ?? whole.date(from: string) else { return nil }
        cache.countLimit = 5000
        cache.setObject(date as NSDate, forKey: string as NSString)
        return date
    }
}
func bytesLabel(_ bytes: Int64) -> String {
    ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
}
func dayLabel(_ date: Date) -> String {
    if Calendar.current.isDateInToday(date) { return "Today" }
    if Calendar.current.isDateInYesterday(date) { return "Yesterday" }
    return date.formatted(date: .abbreviated, time: .omitted)
}

struct RecentTransferFile: Identifiable {
    var file: Attachment
    var recordID: String
    var createdAt: String
    var id: String { file.id }
}

// Keep each v1 record compatible with existing website/desktop clients while
// allowing arbitrarily large selections in the native composer.
enum TransferBatches {
    static func groups<T>(_ files: [T]) -> [[T]] {
        if files.isEmpty { return [[]] }
        return stride(from: 0, to: files.count, by: 20).map { Array(files[$0..<min($0 + 20, files.count)]) }
    }
}

func boundedText(_ value: String, utf16Limit: Int) -> String {
    var result = "", used = 0
    for character in value {
        let size = String(character).utf16.count
        if used + size > utf16Limit { break }
        result.append(character); used += size
    }
    return result
}
