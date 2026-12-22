import Foundation
import UniformTypeIdentifiers

struct DeleteRequest: Identifiable {
    var id = UUID()
    var recordID: String
    var fileID: String?
    var name: String
    var mode: DeletionMode
}
@MainActor
extension RelayStore {
    var unsentCount: Int {
        let shared = (SharedSpace.available ? (try? SharedInbox())?.entries(owner: scope).count : nil) ?? 0
        return snapshot.outbox.count + shared + ((!snapshot.draft.isEmpty || !snapshot.staged.isEmpty) ? 1 : 0)
    }
    var shareExtensionInstalled: Bool {
        guard let url = Bundle.main.builtInPlugInsURL?.appendingPathComponent("RiilayShare.appex/Info.plist") else { return false }
        return FileManager.default.fileExists(atPath: url.path)
    }
    var shareAvailable: Bool { SharedSpace.available && auth.sharedCredentialsAvailable }
    func setDeviceName(_ value: String) {
        deviceName = boundedText(value.trimmingCharacters(in: .whitespacesAndNewlines), utf16Limit: 120)
        if deviceName.isEmpty { deviceName = "My iPhone" }
        UserDefaults.standard.set(deviceName, forKey: "riilay-device-name"); publishShareAccount()
    }
    func publishShareAccount() {
        SharedSpace.publish((connected ? profile : nil).map { SharedAccount(profile: $0, deviceID: deviceID, deviceName: deviceName, folderID: snapshot.folderID) })
    }
    func importSharedTransfers() async throws {
        guard let profile, SharedSpace.available else { return }
        let inbox = try SharedInbox()
        for id in inbox.entries(owner: profile.sub) {
            guard let lease = try? inbox.lock(id) else { continue }
            defer { withExtendedLifetime(lease) {} }
            let entry = try inbox.read(id)
            guard entry.owner == profile.sub else { continue }
            if entry.committed {
                guard online else { continue }
                if let manifest = entry.pending.manifestID,
                   let metadata = try await drive.metadata(manifest), metadata.trashed != true {
                    history.include(entry.pending.record)
                    await drive.cacheCommitted(entry.pending.record, manifestID: manifest)
                    visibleCount = max(visibleCount, history.records.count); applyHistory()
                }
            } else if !snapshot.outbox.contains(where: { $0.id == id }) && !snapshot.records.contains(where: { $0.id == id }) {
                let destinationRoot = filesFolder
                try await Task.detached(priority: .userInitiated) {
                    for file in entry.pending.files {
                        let source = try inbox.source(file, transferID: id)
                        let destination = destinationRoot.appendingPathComponent(file.storedName).standardizedFileURL
                        guard destination.path.hasPrefix(destinationRoot.standardizedFileURL.path + "/"), !file.storedName.split(separator: "/").contains("..") else { throw RelayFailure("Invalid shared file destination.") }
                        try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
                        if FileManager.default.fileExists(atPath: destination.path) {
                            let size = (try FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.int64Value
                            if size == file.size { continue }
                            try FileManager.default.removeItem(at: destination)
                        }
                        try FileManager.default.copyItem(at: source, to: destination)
                    }
                }.value
                var pending = entry.pending; pending.error = nil
                visibleCount = max(visibleCount, history.records.count + snapshot.outbox.count + 1)
                snapshot.outbox.append(pending)
            }
            try persist() // Commit the private outbox before releasing the shared receipt.
            try inbox.remove(id)
        }
    }
    func receiveShares() async {
        guard connected && !syncing && !restoring && !loadingHistory && !signingIn else { return }
        syncing = true; defer { syncing = false }
        do { try await importSharedTransfers() } catch { self.error = error.localizedDescription }
    }
    func removeCachedRecords(_ ids: Set<String>) {
        guard !ids.isEmpty else { return }
        history.remove(ids)
        snapshot.records.removeAll { ids.contains($0.id) }
        for id in ids { snapshot.historyIndex?[id] = nil }
        recentFiles.removeAll { ids.contains($0.recordID) }
        let archive = recordsFolder
        Task.detached(priority: .utility) {
            for id in ids { try? FileManager.default.removeItem(at: archive.appendingPathComponent(digest(id) + ".json")) }
        }
    }
    func refreshSettings() async {
        guard connected, online, !syncing, !loadingHistory, !signingIn, !restoring else { return }
        syncing = true; defer { syncing = false }
        do {
            let folder = try await drive.root(); snapshot.folderID = folder
            let (policy, limit) = try await DrivePolicies(drive: drive).configuration(folder: folder)
            snapshot.cleanupPolicy = policy; snapshot.storageLimitBytes = limit
            drive.invalidateUsage()
            snapshot.storageBytes = try await drive.usage(folder: folder)
            try await persistInBackground()
        } catch { self.error = error.localizedDescription }
    }
    func saveStorage(limit: Int64?, policy: CleanupPolicy) async throws {
        guard connected && online && !syncing && !loadingHistory && !signingIn else { throw RelayFailure("Wait for Drive to finish refreshing, then save again.") }
        syncing = true; defer { syncing = false }
        let folder = try await drive.root()
        try await DrivePolicies(drive: drive).save(folder: folder, limit: limit, policy: policy)
        snapshot.cleanupPolicy = policy; snapshot.storageLimitBytes = limit
        try persist()
    }
    func deleteTransfer(_ request: DeleteRequest) async throws {
        guard connected && online && !syncing && !loadingHistory && !signingIn else { throw RelayFailure("Connect to Drive and finish pending uploads before deleting.") }
        guard !snapshot.outbox.contains(where: { $0.id == request.recordID }) else { throw RelayFailure("Drafts and uploads in progress are kept. Wait for this transfer to finish.") }
        syncing = true; defer { syncing = false }
        let folder = try await drive.root()
        let (manifest, record) = try await DrivePolicies(drive: drive).delete(recordID: request.recordID, fileID: request.fileID, folder: folder, expected: request.mode)
        if let record { history.include(record); snapshot.records = history.records }
        else { removeCachedRecords([request.recordID]) }
        if let file = request.fileID { recentFiles.removeAll { $0.id == file } }
        snapshot.manifestRecords = drive.manifestRecordIDs; snapshot.manifestRevisions = drive.manifestRevisions
        if record == nil { snapshot.manifestRecords?[manifest] = nil }
        try persist()
        notice = request.mode == .permanent ? "Permanently deleted" : "Moved to Google Drive Trash"
    }
    func refreshRecentFiles() async {
        guard connected, online, let folder = snapshot.folderID else { return }
        let owner = scope
        do {
            let files = try await drive.recentFiles(folder: folder)
            guard scope == owner else { return }
            recentFiles = files
        } catch { self.error = error.localizedDescription }
    }
    func signOut(revoke: Bool = false) async {
        guard !syncing && !signingIn && !restoring && !loadingHistory else { return }
        flushDraft(); syncing = true
        let directory = folder, base = root, owner = scope
        do {
            if revoke { try await auth.revoke() }
            for task in downloads.values { task.cancel() }; downloads.removeAll()
            auth.signOut(); profile = nil; scope = "disconnected"
            SharedSpace.publish(nil)
            history = MessageHistory(); visibleCount = MessageHistory.pageSize
            snapshot = Snapshot(); recentFiles = []; hasOlder = false; error = nil; progress = [:]
            try await Task.detached(priority: .utility) {
                let target = directory.standardizedFileURL
                guard owner != "disconnected", target.path.hasPrefix(base.standardizedFileURL.path + "/") else { return }
                if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
                if SharedSpace.available, let inbox = try? SharedInbox() {
                    for id in inbox.entries(owner: owner) { if let lease = try? inbox.lock(id) { defer { withExtendedLifetime(lease) {} }; try? inbox.remove(id) } }
                }
            }.value
            notice = revoke ? "Google Drive disconnected" : "Signed out on this iPhone"
        } catch { self.error = error.localizedDescription }
        syncing = false
    }
}
