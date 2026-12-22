import Foundation
import Combine
import Network
import UniformTypeIdentifiers

@MainActor
final class RelayStore: ObservableObject {
    @Published var snapshot = Snapshot() {
        didSet {
            snapshotRevision &+= 1
            // Typing and upload progress must not rebuild/sort the conversation.
            if snapshot.records != oldValue.records || snapshot.outbox.map(\.record) != oldValue.outbox.map(\.record) { rebuildMessages() }
        }
    }
    @Published var messages: [Record] = []
    @Published var profile: GoogleProfile?
    @Published var syncing = false
    @Published var signingIn = false
    @Published var online = true
    @Published var restoring = false
    @Published var loadingHistory = false
    @Published var hasOlder = false
    @Published var historyRevision = 0
    @Published var error: String?
    @Published var progress: [String: Double] = [:]
    @Published var recentFiles: [RecentTransferFile] = []
    @Published var deviceName = UserDefaults.standard.string(forKey: "riilay-device-name") ?? "My iPhone"
    @Published var notice: String?
    private var lastPolicyCheck = Date.distantPast
    private var lastUsageCheck = Date.distantPast
    var foreground = true
    var lastActivity = Date()
    func active() { lastActivity = Date() }
    var pollDelay: UInt64 { Date().timeIntervalSince(lastActivity) < 60 ? 5_000_000_000 : 30_000_000_000 }
    let deviceID: String
    let auth = GoogleAuth()
    lazy var drive = Drive(auth: auth)
    let root: URL
    private let monitor = NWPathMonitor()
    var downloads: [String: Task<URL, Error>] = [:]
    private var draftSave: Task<Void, Never>?
    var scope = "disconnected"
    private var restoration: Task<Void, Never>?
    private var snapshotRevision: UInt64 = 0
    var history = MessageHistory()
    var visibleCount = MessageHistory.pageSize

    init() {
        let defaults = UserDefaults.standard
        deviceID = defaults.string(forKey: "relay-native-device") ?? UUID().uuidString
        defaults.set(deviceID, forKey: "relay-native-device")
        root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("RelayNative", isDirectory: true)
        profile = auth.credentials?.profile
        if let profile {
            restoring = true
            restoration = Task { @MainActor in
                do { try await load(account: profile.sub) }
                catch { self.error = "Could not restore saved riilay data: \(error.localizedDescription)" }
                restoring = false
            }
        }
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                guard let self else { return }
                let wasOffline = !self.online
                self.online = path.status == .satisfied
                self.updateOlderAvailability()
                if wasOffline && self.online { await self.sync() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "riilay.Network"))
    }
    var connected: Bool { profile != nil }
    func rebuildMessages() {
        var records = Dictionary(snapshot.records.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
        for pending in snapshot.outbox where records[pending.id] == nil { records[pending.id] = pending.record }
        messages = Array(MessageHistory.ordered(Array(records.values)).suffix(visibleCount))
    }
    func pending(_ record: Record) -> Pending? { snapshot.outbox.first { $0.id == record.id } }
    var folder: URL { root.appendingPathComponent(digest(scope), isDirectory: true) }
    var recordsFolder: URL { folder.appendingPathComponent("Records", isDirectory: true) }
    var filesFolder: URL { folder.appendingPathComponent("Files", isDirectory: true) }
    func restore() async { await restoration?.value }
    private func load(account: String) async throws {
        restoring = true; defer { restoring = false }
        draftSave?.cancel(); draftSave = nil
        if scope != "disconnected" { try persist() }
        scope = account
        history = MessageHistory(); visibleCount = MessageHistory.pageSize; hasOlder = false
        snapshot = Snapshot()
        let directory = filesFolder, archive = recordsFolder, path = folder.appendingPathComponent("history.json")
        let saved = try await Task.detached(priority: .userInitiated) {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try FileManager.default.createDirectory(at: archive, withIntermediateDirectories: true)
            var saved = FileManager.default.fileExists(atPath: path.path) ? try JSONDecoder().decode(Snapshot.self, from: Data(contentsOf: path)) : Snapshot()
            // One-time migration of the old all-history snapshot. Later starts
            // decode just six records; older originals stay as separate cache files.
            var index = saved.historyIndex ?? [:]
            for record in saved.records {
                index[record.id] = record.createdAt
                let recordPath = archive.appendingPathComponent(digest(record.id) + ".json")
                if !FileManager.default.fileExists(atPath: recordPath.path) {
                    try JSONEncoder().encode(record).write(to: recordPath, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                }
            }
            saved.records = MessageHistory.recent(saved.records)
            saved.historyIndex = index
            return saved
        }.value
        history = MessageHistory(cached: saved.records)
        visibleCount = max(MessageHistory.pageSize, history.records.count + saved.outbox.count)
        snapshot = saved
        drive.seed(records: saved.records, manifestRecords: saved.manifestRecords ?? [:], owner: account, directory: archive, revisions: saved.manifestRevisions ?? [:], savedChangesToken: saved.driveChangesToken)
        publishShareAccount()
        try await importSharedTransfers()
        updateOlderAvailability()
    }
    func persist() throws {
        var disk = snapshot; disk.records = MessageHistory.recent(disk.records)
        try JSONEncoder().encode(disk).write(to: folder.appendingPathComponent("history.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    func persistInBackground() async throws {
        var captured = snapshot; captured.records = MessageHistory.recent(captured.records)
        let revision = snapshotRevision, owner = scope
        let path = folder.appendingPathComponent("history.json")
        let data = try await Task.detached(priority: .utility) { try JSONEncoder().encode(captured) }.value
        // An older background encode must never overwrite a newer draft/send.
        guard owner == scope, revision == snapshotRevision, !Task.isCancelled else { return }
        try data.write(to: path, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    func setDraft(_ text: String) {
        active()
        guard !restoring else { return }
        snapshot.draft = boundedText(text, utf16Limit: 32000)
        draftSave?.cancel()
        draftSave = Task { @MainActor in
            do { try await Task.sleep(nanoseconds: 400_000_000) } catch { return }
            do { try await persistInBackground() } catch { self.error = "Could not save this draft. Keep riilay open and retry." }
        }
    }
    func flushDraft() {
        draftSave?.cancel(); draftSave = nil
        guard scope != "disconnected" && !restoring else { return }
        do { try persist() } catch { self.error = "Could not save this draft. Keep riilay open and retry." }
    }
    func connect() async {
        guard !syncing && !signingIn && !restoring && !loadingHistory else { return }
        signingIn = true; error = nil
        defer { signingIn = false }
        do {
            let profile = try await auth.signIn()
            self.profile = profile
            try await load(account: profile.sub)
        } catch { self.error = error.localizedDescription; return }
        signingIn = false
        await sync()
    }
    func addFiles(_ urls: [URL]) async throws {
        guard connected && !restoring else { throw RelayFailure("Wait for riilay to restore your account first.") }
        let originalScope = scope, directory = filesFolder
        var added: [StagedFile] = []
        do {
            for source in urls {
                let file = try await Task.detached(priority: .utility) {
                    let secured = source.startAccessingSecurityScopedResource()
                    defer { if secured { source.stopAccessingSecurityScopedResource() } }
                    let values = try source.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .contentTypeKey])
                    guard values.isRegularFile == true, let size = values.fileSize, size <= maxTransferFileBytes else { throw RelayFailure("Choose a regular file within the Google Drive 5 TB limit.") }
                    let id = UUID().uuidString, name = safeName(source.lastPathComponent)
                    let stored = id + "/" + name
                    try FileManager.default.createDirectory(at: directory.appendingPathComponent(id, isDirectory: true), withIntermediateDirectories: true)
                    try FileManager.default.copyItem(at: source, to: directory.appendingPathComponent(stored))
                    return StagedFile(id: id, name: name, size: Int64(size), mimeType: values.contentType?.preferredMIMEType ?? "application/octet-stream", storedName: stored)
                }.value
                added.append(file)
            }
            guard scope == originalScope else { throw RelayFailure("The account changed. Attach the file again.") }
            snapshot.staged += added
            try persist()
        } catch {
            // Copied files referenced by an unsaved visible draft remain recoverable.
            if scope != originalScope || !snapshot.staged.contains(where: { added.map(\.id).contains($0.id) }) {
                for file in added { try? FileManager.default.removeItem(at: directory.appendingPathComponent(file.storedName)) }
            }
            throw error
        }
    }
    func addPhoto(_ data: Data, type: UTType) async throws {
        guard connected && !restoring else { throw RelayFailure("Wait for riilay to restore your account first.") }
        guard data.count <= maxTransferFileBytes else { throw RelayFailure("Each file must be within the Google Drive 5 TB limit.") }
        let id = UUID().uuidString, name = "photo." + (type.preferredFilenameExtension ?? "jpg")
        let stored = id + "/" + name
        let originalScope = scope, directory = filesFolder
        try await Task.detached(priority: .userInitiated) {
            try FileManager.default.createDirectory(at: directory.appendingPathComponent(id, isDirectory: true), withIntermediateDirectories: true)
            try data.write(to: directory.appendingPathComponent(stored), options: .atomic)
        }.value
        guard scope == originalScope else {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(stored))
            throw RelayFailure("The account or draft changed. Attach the photo again.")
        }
        snapshot.staged.append(StagedFile(id: id, name: name, size: Int64(data.count), mimeType: type.preferredMIMEType ?? "image/jpeg", storedName: stored))
        try persist()
    }
    func removeStaged(_ file: StagedFile) {
        let previous = snapshot.staged
        snapshot.staged.removeAll { $0.id == file.id }
        do { try persist(); try? FileManager.default.removeItem(at: filesFolder.appendingPathComponent(file.storedName)) }
        catch { snapshot.staged = previous; self.error = "Could not save the draft change." }
    }
    func send() async {
        active()
        guard connected && !restoring, !snapshot.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !snapshot.staged.isEmpty else { return }
        draftSave?.cancel(); draftSave = nil
        let files = snapshot.staged
        let batches = TransferBatches.groups(files), created = Date()
        var queued: [Pending] = []
        for (index, batch) in batches.enumerated() {
            let record = Record(id: UUID().uuidString, text: index == 0 ? snapshot.draft : "", createdAt: timestamp(created.addingTimeInterval(Double(index) / 1000)), sender: Sender(deviceId: deviceID, name: deviceName, platform: "iphone"), attachments: batch.map { Attachment(id: $0.id, name: $0.name, size: $0.size, mimeType: $0.mimeType) })
            do { try record.validate() } catch { self.error = error.localizedDescription; return }
            queued.append(Pending(record: record, files: batch))
        }
        snapshot.outbox += queued
        visibleCount = max(visibleCount, history.records.count + snapshot.outbox.count)
        snapshot.draft = ""; snapshot.staged = []
        do { try persist() } catch { self.error = "Could not save this send. Keep riilay open and retry."; return }
        updateOlderAvailability()
        await sync()
    }
    func retry(_ record: Record) async {
        if let index = snapshot.outbox.firstIndex(where: { $0.id == record.id }) { snapshot.outbox[index].error = nil }
        do { try persist() } catch { self.error = error.localizedDescription; return }
        await sync()
    }
    func retrySave() async {
        do { try persist(); error = nil } catch { self.error = error.localizedDescription; return }
        await sync()
    }
    func sync() async {
        guard foreground && connected && online && !syncing && !signingIn && !restoring && !loadingHistory else { return }
        syncing = true
        defer { syncing = false }
        do {
            if snapshot.folderID == nil { snapshot.folderID = try await drive.root(); try persist() }
            guard let rootID = snapshot.folderID else { throw RelayFailure("riilay folder is unavailable.") }
            publishShareAccount()
            try await importSharedTransfers()
            var committedThisPass: [Record] = []
            var attempted = Set<String>()
            // Drain sends before polling/history work. Re-evaluate the queue
            // after each commit so a new Send need not wait for the next poll.
            while let pendingID = snapshot.outbox.first(where: { $0.error == nil && !attempted.contains($0.id) })?.id {
                attempted.insert(pendingID)
                guard let index = snapshot.outbox.firstIndex(where: { $0.id == pendingID }), snapshot.outbox[index].error == nil else { continue }
                progress[pendingID] = 0
                do {
                    if snapshot.outbox[index].manifestID == nil {
                        let reserved = try await drive.ids(snapshot.outbox[index].files.count + 1)
                        snapshot.outbox[index].manifestID = reserved[0]
                        for fileIndex in snapshot.outbox[index].files.indices { snapshot.outbox[index].record.attachments[fileIndex].id = reserved[fileIndex + 1] }
                        try persist()
                    }
                    let pending = snapshot.outbox[index]
                    guard let reservedManifest = pending.manifestID else { throw RelayFailure("This send has no reserved record ID.") }
                    let (policy, limit, removed) = try await DrivePolicies(drive: drive).prepare(pending.record, manifestID: reservedManifest, folder: rootID)
                    snapshot.cleanupPolicy = policy; snapshot.storageLimitBytes = limit
                    lastPolicyCheck = Date()
                    removeCachedRecords(Set(removed))
                    for fileIndex in pending.files.indices {
                        let file = pending.files[fileIndex], attachment = pending.record.attachments[fileIndex]
                        try await drive.upload(attachment, source: filesFolder.appendingPathComponent(file.storedName), folder: rootID, transfer: pending.id, savedSession: snapshot.outbox[index].sessions[file.id], saveSession: { value in
                            snapshot.outbox[index].sessions[file.id] = value; try persist()
                        }, progress: { value in progress[pending.id] = (Double(fileIndex) + value) / Double(max(1, pending.files.count)) })
                    }
                    guard let manifest = pending.manifestID else { throw RelayFailure("This send has no reserved record ID.") }
                    try await drive.commit(pending.record, manifestID: manifest, folder: rootID)
                    history.include(pending.record)
                    visibleCount = max(visibleCount, history.records.count)
                    snapshot.records = history.records
                    snapshot.historyIndex = (snapshot.historyIndex ?? [:]).merging([pending.id: pending.record.createdAt], uniquingKeysWith: { _, new in new })
                    await drive.cacheCommitted(pending.record, manifestID: manifest)
                    snapshot.manifestRecords = drive.manifestRecordIDs
                    let oldOutbox = snapshot.outbox
                    snapshot.outbox.removeAll { $0.id == pending.id }
                    do { try persist() } catch { snapshot.outbox = oldOutbox; throw error }
                    committedThisPass.append(pending.record)
                    // Move originals into the same cache used by lazy downloads.
                    for fileIndex in pending.files.indices {
                        let source = filesFolder.appendingPathComponent(pending.files[fileIndex].storedName)
                        let destination = cacheURL(pending.record.attachments[fileIndex])
                        try? FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
                        if !FileManager.default.fileExists(atPath: destination.path) { try? FileManager.default.copyItem(at: source, to: destination) }
                    }
                    progress[pendingID] = nil
                } catch {
                    if let current = snapshot.outbox.firstIndex(where: { $0.id == pendingID }) { snapshot.outbox[current].error = error.localizedDescription }
                    progress[pendingID] = nil
                    try? persist()
                    throw error
                }
            }
            // Refresh only after queued bytes and their manifests are saved.
            try await drive.beginChanges()
            let changes = try await drive.changes()
            removeCachedRecords(Set(changes.removed))
            for record in changes.updated where history.records.contains(where: { $0.id == record.id }) { history.include(record) }
            // Poll only the newest six. Older page tokens are consumed solely
            // by loadOlder(), never by the five-second foreground refresh.
            let page = try await drive.messagePage()
            history.refresh(page)
            // A listing may lag a successful create; do not hide the send
            // just committed, or resurrect one explicitly removed by Drive.
            let removedIDs = Set(changes.removed)
            for record in committedThisPass where !removedIDs.contains(record.id) { history.include(record) }
            visibleCount = max(visibleCount, history.records.count)
            applyHistory()
            if Date().timeIntervalSince(lastPolicyCheck) > 30 {
                let (policy, limit) = try await DrivePolicies(drive: drive).configuration(folder: rootID)
                snapshot.cleanupPolicy = policy; snapshot.storageLimitBytes = limit
                let removed = try await DrivePolicies(drive: drive).cleanup(folder: rootID, policy: policy, limit: limit, excluding: Set(snapshot.outbox.map(\.id)))
                removeCachedRecords(Set(removed)); lastPolicyCheck = Date()
            }
            applyHistory()
            let remoteIDs = Set(snapshot.records.map(\.id))
            snapshot.outbox.removeAll { remoteIDs.contains($0.id) }
            snapshot.manifestRevisions = drive.manifestRevisions
            snapshot.lastSync = timestamp()
            snapshot.driveChangesToken = drive.currentChangesToken
            if Date().timeIntervalSince(lastUsageCheck) > 30 {
                do { snapshot.storageBytes = try await drive.usage(folder: rootID); lastUsageCheck = Date() } catch { /* Cached usage does not fail transfers. */ }
            }
            try await persistInBackground(); error = nil
            // A send queued during the final refresh is started immediately.
            // Schedule only after success, so network errors never busy-loop.
            if snapshot.outbox.contains(where: { $0.error == nil }) {
                Task { @MainActor [weak self] in await self?.sync() }
            }
        } catch { self.error = error.localizedDescription }
    }
    func applyHistory() {
        if snapshot.records != history.records { snapshot.records = history.records }
        var index = snapshot.historyIndex ?? [:]
        for record in history.records { index[record.id] = record.createdAt }
        snapshot.historyIndex = index
        snapshot.manifestRecords = drive.manifestRecordIDs
        snapshot.manifestRevisions = drive.manifestRevisions
        updateOlderAvailability()
    }
    func updateOlderAvailability() {
        if online && history.refreshed {
            hasOlder = history.nextPageToken != nil
        } else {
            let loaded = Set(history.records.map(\.id))
            hasOlder = (snapshot.historyIndex ?? [:]).keys.contains { !loaded.contains($0) }
        }
    }
    func loadOlder(beforeInsert: () -> Void = {}) async {
        active()
        guard connected && !restoring && !signingIn && !loadingHistory else { return }
        // A user gesture during a short latest-page refresh should not be lost.
        while syncing {
            do { try await Task.sleep(nanoseconds: 100_000_000) } catch { return }
        }
        guard connected && !restoring && !signingIn && !loadingHistory else { return }
        // Establish the initial cursor if the user scrolls before first sync.
        if connected && online && !history.refreshed { await sync() }
        guard hasOlder && !loadingHistory else { return }
        loadingHistory = true
        defer { loadingHistory = false }
        do {
            if online {
                guard let token = history.nextPageToken else { return }
                let loadedIDs = Set(history.records.map(\.id))
                var seenTokens: Set<String> = [token]
                var page = try await drive.messagePage(token: token)
                // Reconnect or Drive cursor movement can return a cached page.
                // Skip those only for this explicit history request, with a bound
                // so one gesture cannot initiate an unbounded metadata scan.
                while page.records.allSatisfy({ loadedIDs.contains($0.id) }),
                      let next = page.nextPageToken, seenTokens.count < 12,
                      !seenTokens.contains(next) {
                    seenTokens.insert(next)
                    page = try await drive.messagePage(token: next)
                }
                beforeInsert()
                history.append(page)
                visibleCount = max(visibleCount, history.records.count)
                applyHistory()
            } else {
                let loaded = Set(history.records.map(\.id))
                let ids = (snapshot.historyIndex ?? [:]).filter { !loaded.contains($0.key) }.sorted {
                    (parseDate($0.value) ?? .distantPast) > (parseDate($1.value) ?? .distantPast)
                }.prefix(MessageHistory.pageSize).map(\.key)
                let archive = recordsFolder
                let records = await Task.detached(priority: .userInitiated) {
                    ids.compactMap { id -> Record? in
                        let path = archive.appendingPathComponent(digest(id) + ".json")
                        guard let data = try? Data(contentsOf: path), let record = try? JSONDecoder().decode(Record.self, from: data),
                              record.id == id, (try? record.validate()) != nil else { return nil }
                        return record
                    }
                }.value
                let found = Set(records.map(\.id))
                for id in ids where !found.contains(id) { snapshot.historyIndex?[id] = nil }
                beforeInsert()
                history.append(MessagePage(records: records, nextPageToken: history.nextPageToken))
                visibleCount = max(visibleCount, history.records.count)
                applyHistory()
            }
            historyRevision += 1
            updateOlderAvailability()
            try await persistInBackground(); error = nil
        } catch { self.error = error.localizedDescription }
    }
    func refreshStorage() async {
        guard connected, online, !syncing, !loadingHistory, let folder = snapshot.folderID else { return }
        syncing = true; defer { syncing = false }
        do { snapshot.storageBytes = try await drive.usage(folder: folder); try await persistInBackground() }
        catch { self.error = error.localizedDescription }
    }
    private func cacheURL(_ file: Attachment) -> URL {
        filesFolder.appendingPathComponent(digest(file.id), isDirectory: true).appendingPathComponent(safeName(file.name))
    }
    func localURL(_ file: Attachment) -> URL? {
        for pending in snapshot.outbox {
            if let index = pending.record.attachments.firstIndex(where: { $0.id == file.id }) {
                return filesFolder.appendingPathComponent(pending.files[index].storedName)
            }
        }
        let cached = cacheURL(file)
        return FileManager.default.fileExists(atPath: cached.path) ? cached : nil
    }
    func fileURL(_ file: Attachment) async throws -> URL {
        if let local = localURL(file) { return local }
        if let running = downloads[file.id] { return try await running.value }
        guard connected else { throw RelayFailure("Connect Google to download this file.") }
        let capturedScope = scope, destination = cacheURL(file)
        try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        let task = Task { @MainActor in
            try await drive.download(file, destination: destination)
            guard scope == capturedScope else { throw RelayFailure("The account changed. Select the file again.") }
            return destination
        }
        downloads[file.id] = task
        defer { downloads[file.id] = nil }
        return try await task.value
    }
}
