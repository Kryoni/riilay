import Foundation

@MainActor
enum SharedSender {
    static func send(_ id: String, inbox: SharedInbox, auth: GoogleAuth, progress: (Double) -> Void) async throws {
        let lease = try inbox.lock(id)
        defer { withExtendedLifetime(lease) {} }
        var entry = try inbox.read(id)
        guard auth.credentials?.profile.sub == entry.owner, SharedSpace.account()?.profile.sub == entry.owner else { throw RelayFailure("Saved to riilay. Open riilay to reconnect Google and finish sending.") }
        guard !entry.committed else { return }
        let drive = Drive(auth: auth)
        let policy = DrivePolicies(drive: drive)
        let folder = try await drive.root()
        do {
            if entry.pending.manifestID == nil {
                let ids = try await drive.ids(entry.pending.files.count + 1)
                entry.pending.manifestID = ids[0]
                for index in entry.pending.record.attachments.indices { entry.pending.record.attachments[index].id = ids[index + 1] }
                try inbox.write(entry)
            }
            guard let manifestID = entry.pending.manifestID else { throw RelayFailure("The shared transfer has no manifest ID.") }
            _ = try await policy.prepare(entry.pending.record, manifestID: manifestID, folder: folder)
            for index in entry.pending.files.indices {
                try Task.checkCancellation()
                let file = entry.pending.files[index]
                try await drive.upload(entry.pending.record.attachments[index], source: inbox.source(file, transferID: id), folder: folder, transfer: id,
                    savedSession: entry.pending.sessions[file.id], saveSession: { entry.pending.sessions[file.id] = $0; try inbox.write(entry) },
                    progress: { progress((Double(index) + $0) / Double(max(1, entry.pending.files.count))) })
            }
            try Task.checkCancellation()
            guard SharedSpace.account()?.profile.sub == entry.owner else { throw RelayFailure("The Google account changed. This shared transfer was cancelled.") }
            try await drive.commit(entry.pending.record, manifestID: manifestID, folder: folder)
            entry.committed = true; entry.pending.error = nil; try inbox.write(entry); progress(1)
        } catch {
            if SharedSpace.account()?.profile.sub != entry.owner { try? inbox.remove(id) }
            else { entry.pending.error = error.localizedDescription; try? inbox.write(entry) }
            throw error
        }
    }
}
