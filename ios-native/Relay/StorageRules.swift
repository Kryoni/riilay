import Foundation

enum DeletionMode: String, Codable, CaseIterable, Hashable { case trash, permanent }
struct CleanupPolicy: Codable, Equatable {
    var makeRoom = false
    var maxAgeSeconds: Int64?
    var deletionMode: DeletionMode = .trash
    init() {}
    init(properties: [String: String]) throws {
        let raw = properties["relayRetentionSeconds"] ?? "0"
        guard let seconds = Int64(raw), seconds == 0 || (60...315_360_000).contains(seconds) else {
            throw RelayFailure("The cleanup age is invalid. Reset it in Settings.")
        }
        makeRoom = properties["relayAutoMakeRoom"] == "1"
        maxAgeSeconds = seconds == 0 ? nil : seconds
        deletionMode = properties["relayCleanupDeletionMode"] == "permanent" ? .permanent : .trash
    }
    func validate() throws {
        if let seconds = maxAgeSeconds, !(60...315_360_000).contains(seconds) { throw RelayFailure("Choose a cleanup duration between one minute and ten years.") }
    }
    var properties: [String: String] {
        ["relayAutoMakeRoom": makeRoom ? "1" : "0", "relayRetentionSeconds": String(maxAgeSeconds ?? 0), "relayCleanupDeletionMode": deletionMode.rawValue]
    }
    static func limit(_ properties: [String: String]) throws -> Int64? {
        let raw = properties["relayStorageLimitBytes"] ?? "0"
        guard let value = Int64(raw), value >= 0, value <= 9_007_199_254_740_991 else { throw RelayFailure("The storage limit is invalid. Reset it in Settings.") }
        return value == 0 ? nil : value
    }
}
struct CleanupGroup {
    var manifest: DriveFile
    var record: Record
    var attachments: [DriveFile]
    var created: Date
    var bytes: Int64
}
enum CleanupPlanner {
    static func bytes(_ files: [DriveFile]) throws -> Int64 {
        var total: Int64 = 0
        for file in files where file.mimeType != "application/vnd.google-apps.folder" {
            guard let raw = file.size else { continue }
            guard let size = Int64(raw), size >= 0 else { throw RelayFailure("Drive returned an invalid file size.") }
            let (next, overflow) = total.addingReportingOverflow(size)
            guard !overflow, next <= 9_007_199_254_740_991 else { throw RelayFailure("Drive folder size is too large.") }
            total = next
        }
        return total
    }
    static func select(_ groups: [CleanupGroup], used: Int64, limit: Int64?, required: Int64,
                       transferBytes: Int64, policy: CleanupPolicy, now: Date = Date()) throws -> [CleanupGroup] {
        try policy.validate()
        if policy.makeRoom, let limit, transferBytes > limit { throw RelayFailure("This transfer is larger than your riilay storage limit. Increase the limit to send it.") }
        let ordered = groups.sorted { $0.created == $1.created ? $0.manifest.id < $1.manifest.id : $0.created < $1.created }
        // Retention uses Google's creation date supplied in each validated group.
        var selected = ordered.filter { group in
            let aged = policy.maxAgeSeconds.map { group.created <= now.addingTimeInterval(-Double($0)) } ?? false
            return aged || (policy.deletionMode == .permanent && policy.makeRoom && limit != nil && group.manifest.trashed == true)
        }
        var planned = used - selected.reduce(Int64(0)) { $0 + $1.bytes }
        if policy.makeRoom, let limit, required > 0 {
            for group in ordered {
                if planned + required <= limit { break }
                if selected.contains(where: { $0.manifest.id == group.manifest.id }) { continue }
                selected.append(group); planned -= group.bytes
            }
            guard planned + required <= limit else { throw RelayFailure("There is not enough removable riilay history to fit this transfer. Increase the limit or remove files in Drive.") }
        }
        return selected
    }
}

