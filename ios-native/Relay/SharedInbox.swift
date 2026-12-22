import Foundation
import Darwin
import UniformTypeIdentifiers

private var sharedWriteOptions: Data.WritingOptions {
    #if os(iOS)
    return [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
    #else
    return [.atomic]
    #endif
}

enum SharedSpace {
    static let identifier = Bundle.main.object(forInfoDictionaryKey: "RiilayAppGroup") as? String ?? "group.dev.relay.transfer.shared"
    static var container: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier) }
    static var available: Bool { container != nil }
    static func required() throws -> URL {
        guard let url = container else { throw RelayFailure("Share to riilay needs the App Group entitlement in both signed targets. Use the signed Xcode export instructions in the ZIP, then reinstall with the extension enabled.") }
        return url
    }
    static func account() -> SharedAccount? {
        guard let root = container, let data = try? Data(contentsOf: root.appendingPathComponent("account.json")) else { return nil }
        return try? JSONDecoder().decode(SharedAccount.self, from: data)
    }
    static func publish(_ account: SharedAccount?) {
        guard let root = container else { return }
        let path = root.appendingPathComponent("account.json")
        if let account { try? JSONEncoder().encode(account).write(to: path, options: sharedWriteOptions) }
        else { try? FileManager.default.removeItem(at: path) }
    }
}
struct SharedAccount: Codable {
    var profile: GoogleProfile
    var deviceID: String
    var deviceName: String
    var folderID: String?
}
struct SharedEntry: Codable {
    var owner: String
    var pending: Pending
    var committed = false
}
final class InboxLock {
    private let descriptor: Int32
    init(path: URL) throws {
        let opened = Darwin.open(path.path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
        guard opened >= 0 else { throw RelayFailure("Could not lock the shared transfer.") }
        guard flock(opened, LOCK_EX | LOCK_NB) == 0 else { Darwin.close(opened); throw RelayFailure("This shared transfer is already being processed.") }
        descriptor = opened
    }
    deinit { flock(descriptor, LOCK_UN); Darwin.close(descriptor) }
}
struct SharedInbox {
    let root: URL
    init(root: URL) throws {
        self.root = root
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }
    init() throws { try self.init(root: SharedSpace.required().appendingPathComponent("Inbox", isDirectory: true)) }
    func directory(_ id: String) throws -> URL {
        guard UUID(uuidString: id) != nil else { throw RelayFailure("Invalid shared transfer.") }
        return root.appendingPathComponent(id, isDirectory: true)
    }
    func lock(_ id: String) throws -> InboxLock { try InboxLock(path: directory(id).appendingPathComponent("transfer.lock")) }
    func read(_ id: String) throws -> SharedEntry {
        let data = try Data(contentsOf: directory(id).appendingPathComponent("transfer.json"))
        let entry = try JSONDecoder().decode(SharedEntry.self, from: data)
        try entry.pending.record.validate()
        guard entry.pending.id == id, entry.pending.files.count == entry.pending.record.attachments.count else { throw RelayFailure("The shared transfer is invalid.") }
        return entry
    }
    func write(_ entry: SharedEntry) throws {
        let folder = try directory(entry.pending.id)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(entry).write(to: folder.appendingPathComponent("transfer.json"), options: sharedWriteOptions)
    }
    func entries(owner: String) -> [String] {
        ((try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []).compactMap {
            let id = $0.lastPathComponent
            guard UUID(uuidString: id) != nil, let entry = try? read(id), entry.owner == owner else { return nil }
            return id
        }.sorted()
    }
    func remove(_ id: String) throws { try FileManager.default.removeItem(at: directory(id)) }
    func source(_ file: StagedFile, transferID: String) throws -> URL {
        let base = try directory(transferID).appendingPathComponent("Files", isDirectory: true)
        let result = base.appendingPathComponent(file.storedName).standardizedFileURL
        guard result.path.hasPrefix(base.standardizedFileURL.path + "/"), !file.storedName.split(separator: "/").contains("..") else { throw RelayFailure("Invalid shared file path.") }
        return result
    }
    func stageSelection(text: String, files: [URL], account: SharedAccount) throws -> [String] {
        // Do not expose part of a selection while another file is still copying.
        let temporary = root.appendingPathComponent(".preparing-" + UUID().uuidString, isDirectory: true)
        let staging = try SharedInbox(root: temporary)
        defer { try? FileManager.default.removeItem(at: temporary) }
        var created: [String] = [], published: [String] = []
        do {
            for (index, batch) in TransferBatches.groups(files).enumerated() {
                created.append(try staging.stage(text: index == 0 ? text : "", files: batch, account: account))
            }
            for id in created {
                try FileManager.default.moveItem(at: staging.directory(id), to: directory(id))
                published.append(id)
            }
            return created
        } catch { for id in published { try? remove(id) }; throw error }
    }
    func stage(text: String, files: [URL], account: SharedAccount) throws -> String {
        guard text.utf16.count <= 32000, files.count <= 20, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !files.isEmpty else { throw RelayFailure("Share text or up to 20 files.") }
        let id = UUID().uuidString, folder = try directory(id)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var staged: [StagedFile] = []
        do {
            for source in files {
                let values = try source.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey, .contentTypeKey])
                guard values.isRegularFile == true, let size = values.fileSize, Int64(size) <= maxTransferFileBytes else { throw RelayFailure("Choose a regular file up to 5 TB.") }
                let fileID = UUID().uuidString, name = safeName(source.lastPathComponent)
                let file = StagedFile(id: fileID, name: name, size: Int64(size), mimeType: values.contentType?.preferredMIMEType ?? "application/octet-stream", storedName: fileID + "/" + name)
                let destination = try self.source(file, transferID: id)
                try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
                try FileManager.default.copyItem(at: source, to: destination)
                staged.append(file)
            }
            let record = Record(id: id, text: text, createdAt: timestamp(), sender: Sender(deviceId: account.deviceID, name: account.deviceName, platform: "iphone"), attachments: staged.map { Attachment(id: $0.id, name: $0.name, size: $0.size, mimeType: $0.mimeType) })
            try write(SharedEntry(owner: account.profile.sub, pending: Pending(record: record, files: staged)))
            return id
        } catch { try? FileManager.default.removeItem(at: folder); throw error }
    }
}

