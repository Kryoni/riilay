import Foundation

@MainActor
final class DrivePolicies {
    let drive: Drive
    init(drive: Drive) { self.drive = drive }
    func configuration(folder: String) async throws -> (CleanupPolicy, Int64?) {
        guard let root = try await drive.metadata(folder), root.appProperties?["relayRoot"] == "1" else { throw RelayFailure("Your riilay folder is unavailable.") }
        let properties = root.appProperties ?? [:]
        return (try CleanupPolicy(properties: properties), try CleanupPolicy.limit(properties))
    }
    func save(folder: String, limit: Int64?, policy: CleanupPolicy) async throws {
        try policy.validate()
        if let limit, limit <= 0 || limit > 9_007_199_254_740_991 { throw RelayFailure("Enter a positive storage amount.") }
        guard let root = try await drive.metadata(folder), root.appProperties?["relayRoot"] == "1" else { throw RelayFailure("Your riilay folder is unavailable.") }
        var properties = root.appProperties ?? [:]
        properties.merge(policy.properties, uniquingKeysWith: { _, new in new })
        properties["relayStorageLimitBytes"] = String(limit ?? 0)
        try await drive.patch(folder, values: ["appProperties": properties])
    }
    func cleanup(folder: String, policy: CleanupPolicy, limit: Int64?, required: Int64 = 0,
                 transferBytes: Int64 = 0, excluding: Set<String> = []) async throws -> [String] {
        if policy.makeRoom, let limit, transferBytes > limit { throw RelayFailure("This transfer is larger than your riilay storage limit. Increase it in Settings.") }
        let capacity = policy.makeRoom && limit != nil
        guard policy.maxAgeSeconds != nil || (capacity && (required > 0 || policy.deletionMode == .permanent)) else { return [] }
        guard validID(folder) else { throw RelayFailure("Invalid riilay folder.") }
        let files = try await drive.list((policy.deletionMode == .permanent ? "" : "trashed = false and ") + "'\(folder)' in parents")
        let used = try CleanupPlanner.bytes(files.filter { $0.trashed != true })
        var groups: [CleanupGroup] = []
        for manifest in files where manifest.mimeType == "application/json" && manifest.appProperties?["relayRole"] == "message" && manifest.appProperties?["relayVersion"] == "1" {
            guard validID(manifest.id), let size = manifest.size.flatMap(Int64.init), (0...1_048_576).contains(size),
                  let record = try await drive.readManifest(manifest.id), !excluding.contains(record.id) else { continue }
            let attachmentIDs = Set(record.attachments.map(\.id))
            let attachments = files.filter { validID($0.id) && $0.mimeType != "application/vnd.google-apps.folder" && $0.appProperties?["relayRole"] == "attachment" && $0.appProperties?["relayVersion"] == "1" && $0.appProperties?["relayTransfer"] == record.id && attachmentIDs.contains($0.id) }
            let items = [manifest] + attachments
            let times = items.compactMap { $0.createdTime.flatMap(parseDate) }
            guard times.count == items.count, let newest = times.max() else { continue }
            groups.append(CleanupGroup(manifest: manifest, record: record, attachments: attachments, created: newest,
                                       bytes: try CleanupPlanner.bytes(items.filter { $0.trashed != true })))
        }
        let selected = try CleanupPlanner.select(groups, used: used, limit: limit, required: required, transferBytes: transferBytes, policy: policy)
        for group in selected {
            // Attachments first, manifest last: an interrupted cleanup is retryable.
            for file in group.attachments + [group.manifest] { try await drive.remove(file.id, mode: policy.deletionMode) }
            drive.forget(group.manifest.id)
        }
        return selected.map { $0.record.id }
    }
    func prepare(_ record: Record, manifestID: String, folder: String) async throws -> (CleanupPolicy, Int64?, [String]) {
        let (policy, limit) = try await configuration(folder: folder)
        let entire = Int64(try JSONEncoder().encode(record).count) + record.attachments.reduce(Int64(0)) { $0 + $1.size }
        if policy.makeRoom, let limit, entire > limit { throw RelayFailure("This transfer is larger than your riilay storage limit. Increase it in Settings.") }
        var remaining = Int64(0)
        if limit != nil {
            remaining = Int64(try JSONEncoder().encode(record).count)
            if let committed = try await drive.metadata(manifestID) {
                guard committed.appProperties?["relayRole"] == "message", committed.trashed != true,
                      let saved = try await drive.readManifest(manifestID), saved.id == record.id else { throw RelayFailure("The reserved transfer was changed or deleted. Check Drive before retrying.") }
                remaining = 0
            } else {
                for file in record.attachments {
                    let uploaded = try await drive.metadata(file.id)
                    if let uploaded, uploaded.appProperties?["relayTransfer"] != record.id || uploaded.trashed == true { throw RelayFailure("Unexpected file at the reserved upload ID.") }
                    remaining += max(0, file.size - (uploaded?.size.flatMap(Int64.init) ?? 0))
                }
            }
        }
        let removed = try await cleanup(folder: folder, policy: policy, limit: limit, required: remaining, transferBytes: entire, excluding: [record.id])
        if let limit {
            drive.invalidateUsage()
            guard try await drive.usage(folder: folder) + remaining <= limit else { throw RelayFailure("This transfer would exceed your riilay storage limit. Increase it in Settings or remove files from Drive.") }
        }
        return (policy, limit, removed)
    }
    func delete(recordID: String, fileID: String?, folder: String, expected: DeletionMode) async throws -> (String, Record?) {
        let (policy, _) = try await configuration(folder: folder)
        guard policy.deletionMode == expected else { throw RelayFailure("The cleanup setting changed. Choose Delete again to confirm the current action.") }
        let files = try await drive.list((expected == .permanent ? "" : "trashed = false and ") + "'\(folder)' in parents")
        var found: (DriveFile, Record)?
        for manifest in files where manifest.mimeType == "application/json" && manifest.appProperties?["relayRole"] == "message" && manifest.appProperties?["relayVersion"] == "1" {
            guard validID(manifest.id), let size = manifest.size.flatMap(Int64.init), (0...1_048_576).contains(size) else { continue }
            if let record = try await drive.readManifest(manifest.id), record.id == recordID { found = (manifest, record); break }
        }
        guard let (manifest, record) = found else { throw RelayFailure("This transfer is no longer available. Refresh your history.") }
        if let fileID, !record.attachments.contains(where: { $0.id == fileID }) { throw RelayFailure("This file is no longer part of the transfer.") }
        let ids = Set(record.attachments.map(\.id))
        let attachments = files.filter { validID($0.id) && $0.mimeType != "application/vnd.google-apps.folder" && $0.appProperties?["relayRole"] == "attachment" && $0.appProperties?["relayVersion"] == "1" && $0.appProperties?["relayTransfer"] == recordID && ids.contains($0.id) && (fileID == nil || $0.id == fileID) }
        var updated = record
        if let fileID { updated.attachments.removeAll { $0.id == fileID } }
        let keep = fileID != nil && (!updated.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !updated.attachments.isEmpty)
        for file in attachments { try await drive.remove(file.id, mode: expected) }
        if keep { try await drive.replaceRecord(updated, manifestID: manifest.id) }
        else { try await drive.remove(manifest.id, mode: expected); drive.forget(manifest.id) }
        drive.invalidateUsage()
        return (manifest.id, keep ? updated : nil)
    }
}
