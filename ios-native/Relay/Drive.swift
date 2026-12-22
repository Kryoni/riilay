import Foundation

struct DriveHTTPError: LocalizedError {
    let status: Int
    var errorDescription: String? {
        switch status {
        case 401: return "Reconnect Google. Your pending sends are saved."
        case 403: return "Drive denied access. Check Drive permissions and available storage."
        case 404: return "This file is no longer available in Drive."
        default: return "Google Drive returned error \(status). Retry when connected."
        }
    }
}
private final class DriveRedirectPolicy: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
@MainActor
final class Drive {
    private let auth: GoogleAuth
    private let api = "https://www.googleapis.com/drive/v3"
    private let uploadAPI = "https://www.googleapis.com/upload/drive/v3"
    private let fields = "id,name,size,mimeType,appProperties,createdTime,modifiedTime,trashed"
    private let session = URLSession(configuration: .ephemeral, delegate: DriveRedirectPolicy(), delegateQueue: nil)
    private let transport: ((URLRequest) async throws -> (Data, URLResponse))?
    private var cacheOwner: String?
    private var manifestCache: [String: Record] = [:]
    private var storedManifestIDs: [String: String] = [:]
    private var recordDirectory: URL?
    private(set) var manifestRevisions: [String: String] = [:]
    private var changesToken: String?
    var currentChangesToken: String? { changesToken }
    private var usageCache: (folder: String, bytes: Int64, at: Date)?
    init(auth: GoogleAuth, transport: ((URLRequest) async throws -> (Data, URLResponse))? = nil) {
        self.auth = auth; self.transport = transport
    }
    func revision(_ file: DriveFile) -> String { (file.modifiedTime ?? file.createdTime ?? "") + "|" + (file.size ?? "") }
    func videoThumbnail(_ id: String) async throws -> Data {
        guard validID(id) else { throw RelayFailure("Invalid Drive file ID.") }
        struct Metadata: Decodable { var thumbnailLink: String? }
        let (metadata, _) = try await request(url(api + "/files/" + id, ["fields": "thumbnailLink"]))
        guard let link = try JSONDecoder().decode(Metadata.self, from: metadata).thumbnailLink,
              let thumbnail = URL(string: link), thumbnail.scheme == "https",
              let host = thumbnail.host?.lowercased(), host.hasSuffix(".googleusercontent.com"),
              thumbnail.user == nil, thumbnail.password == nil else { throw RelayFailure("Video preview is not ready yet.") }
        // Fetch only Drive's small poster. Do not download a whole remote video
        // just because its message has scrolled into view. No token enters JS.
        var request = URLRequest(url: thumbnail, timeoutInterval: 15)
        request.setValue("Bearer " + (try await auth.accessToken()), forHTTPHeaderField: "Authorization")
        let (data, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse, response.statusCode == 200,
              response.mimeType?.hasPrefix("image/") == true, !data.isEmpty, data.count <= 5 * 1024 * 1024 else { throw RelayFailure("Video preview is unavailable.") }
        return data
    }
    func invalidateUsage() { usageCache = nil }
    func recentFiles(folder: String) async throws -> [RecentTransferFile] {
        guard validID(folder) else { throw RelayFailure("Invalid riilay folder.") }
        struct Page: Decodable { var files: [DriveFile] }
        let query = "trashed = false and '\(folder)' in parents and appProperties has { key='relayRole' and value='attachment' } and appProperties has { key='relayVersion' and value='1' }"
        let (data, _) = try await request(url(api + "/files", ["q": query, "fields": "files(\(fields))", "pageSize": "20", "orderBy": "createdTime desc"]))
        return try JSONDecoder().decode(Page.self, from: data).files.compactMap { file in
            guard validID(file.id), let recordID = file.appProperties?["relayTransfer"], validID(recordID), let raw = file.size, let size = Int64(raw), size >= 0, size <= maxTransferFileBytes else { return nil }
            return RecentTransferFile(file: Attachment(id: file.id, name: safeName(file.name ?? "File"), size: size, mimeType: file.mimeType ?? "application/octet-stream"), recordID: recordID, createdAt: file.createdTime ?? "")
        }
    }
    func patch(_ id: String, values: [String: Any]) async throws {
        guard validID(id) else { throw RelayFailure("Invalid Drive file ID.") }
        _ = try await request(url(api + "/files/" + id, ["fields": fields]), method: "PATCH", headers: ["Content-Type": "application/json"], body: JSONSerialization.data(withJSONObject: values))
        invalidateUsage()
    }
    func remove(_ id: String, mode: DeletionMode) async throws {
        guard validID(id) else { throw RelayFailure("Invalid Drive file ID.") }
        if mode == .permanent { _ = try await request(url(api + "/files/" + id, [:]), method: "DELETE", accept: [404]) }
        else { _ = try await request(url(api + "/files/" + id, ["fields": "id"]), method: "PATCH", headers: ["Content-Type": "application/json"], body: Data("{\"trashed\":true}".utf8), accept: [404]) }
        invalidateUsage()
    }
    func forget(_ manifestID: String) {
        manifestCache[manifestID] = nil; storedManifestIDs[manifestID] = nil; manifestRevisions[manifestID] = nil; invalidateUsage()
    }
    func replaceRecord(_ record: Record, manifestID: String) async throws {
        try record.validate()
        guard validID(manifestID) else { throw RelayFailure("Invalid transfer manifest.") }
        _ = try await request(url(uploadAPI + "/files/" + manifestID, ["uploadType": "media"]), method: "PATCH", headers: ["Content-Type": "application/json"], body: JSONEncoder().encode(record))
        await cacheCommitted(record, manifestID: manifestID)
        manifestRevisions[manifestID] = nil; invalidateUsage()
    }
    struct Changes { var removed: [String]; var updated: [Record] }
    func beginChanges() async throws {
        guard changesToken == nil else { return }
        struct Start: Decodable { var startPageToken: String }
        let (data, _) = try await request(url(api + "/changes/startPageToken", [:]))
        changesToken = try JSONDecoder().decode(Start.self, from: data).startPageToken
    }
    func changes() async throws -> Changes {
        guard var token = changesToken else { try await beginChanges(); return Changes(removed: [], updated: []) }
        struct Change: Decodable { var fileId: String; var removed: Bool?; var file: DriveFile? }
        struct Page: Decodable { var changes: [Change]; var nextPageToken: String?; var newStartPageToken: String? }
        var removed: [String] = [], updated: [Record] = []
        repeat {
            let (data, response) = try await request(url(api + "/changes", ["pageToken": token, "pageSize": "1000", "fields": "nextPageToken,newStartPageToken,changes(fileId,removed,file(\(fields)))"]), accept: [410])
            if response.statusCode == 410 { changesToken = nil; try await beginChanges(); break }
            let page = try JSONDecoder().decode(Page.self, from: data)
            for change in page.changes {
                if change.removed == true || change.file?.trashed == true {
                    if let recordID = storedManifestIDs[change.fileId] { removed.append(recordID); forget(change.fileId) }
                } else if let file = change.file, storedManifestIDs[file.id] != nil, file.appProperties?["relayRole"] == "message" {
                    if let size = file.size.flatMap(Int64.init), (0...1_048_576).contains(size),
                       let record = try await readManifest(file.id, revision: revision(file)) { updated.append(record) }
                }
            }
            if let next = page.nextPageToken { token = next }
            else { changesToken = page.newStartPageToken ?? token; break }
        } while true
        return Changes(removed: removed, updated: updated)
    }

    var manifestRecordIDs: [String: String] { storedManifestIDs.merging(manifestCache.mapValues(\.id), uniquingKeysWith: { _, new in new }) }
    func seed(records: [Record], manifestRecords: [String: String], owner: String, directory: URL, revisions: [String: String] = [:], savedChangesToken: String? = nil) {
        cacheOwner = owner; manifestCache = [:]; usageCache = nil
        storedManifestIDs = manifestRecords; recordDirectory = directory; manifestRevisions = revisions; changesToken = savedChangesToken
        let saved = Dictionary(records.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
        for (fileID, recordID) in manifestRecords {
            if validID(fileID), let record = saved[recordID], (try? record.validate()) != nil { manifestCache[fileID] = record }
        }
    }

    func request(_ url: URL, method: String = "GET", headers: [String: String] = [:], body: Data? = nil,
                 accept: Set<Int> = [], retry: Bool = true) async throws -> (Data, HTTPURLResponse) {
        guard url.scheme == "https", url.host == "www.googleapis.com" else { throw RelayFailure("Unexpected Drive API address.") }
        var refreshed = false
        for attempt in 0...3 {
            var request = URLRequest(url: url, timeoutInterval: 120)
            request.httpMethod = method; request.httpBody = body
            for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
            request.setValue("Bearer " + (try await auth.accessToken(force: refreshed)), forHTTPHeaderField: "Authorization")
            let result: (Data, URLResponse)
            do {
                if let transport { result = try await transport(request) }
                else { result = try await session.data(for: request) }
            }
            catch {
                if error is CancellationError || Task.isCancelled { throw CancellationError() }
                if retry && attempt < 3 { try await Task.sleep(nanoseconds: UInt64(500_000_000 * (1 << attempt))); continue }
                throw error
            }
            guard let response = result.1 as? HTTPURLResponse else { throw RelayFailure("Invalid Drive response.") }
            if (200..<300).contains(response.statusCode) || accept.contains(response.statusCode) { return (result.0, response) }
            if response.statusCode == 401 && !refreshed { refreshed = true; continue }
            if retry && (response.statusCode == 429 || response.statusCode >= 500) && attempt < 3 {
                try await Task.sleep(nanoseconds: UInt64(500_000_000 * (1 << attempt))); continue
            }
            throw DriveHTTPError(status: response.statusCode)
        }
        throw RelayFailure("Drive is temporarily unavailable. Retry shortly.")
    }
    private func url(_ base: String, _ parameters: [String: String]) -> URL {
        var value = URLComponents(string: base)!
        value.queryItems = parameters.map { URLQueryItem(name: $0.key, value: $0.value) }
        return value.url!
    }
    func list(_ query: String) async throws -> [DriveFile] {
        struct Page: Decodable { var files: [DriveFile]; var nextPageToken: String? }
        var result: [DriveFile] = [], token: String?
        repeat {
            var parameters = ["q": query, "fields": "nextPageToken,files(\(fields))", "pageSize": "1000", "orderBy": "createdTime desc"]
            if let token { parameters["pageToken"] = token }
            let (data, _) = try await request(url(api + "/files", parameters))
            let page = try JSONDecoder().decode(Page.self, from: data)
            result += page.files; token = page.nextPageToken
        } while token != nil
        return result
    }
    func ids(_ count: Int) async throws -> [String] {
        struct IDs: Decodable { var ids: [String] }
        let (data, _) = try await request(url(api + "/files/generateIds", ["count": String(count), "space": "drive", "type": "files"]))
        let ids = try JSONDecoder().decode(IDs.self, from: data).ids
        guard ids.count == count, ids.allSatisfy(validID) else { throw RelayFailure("Drive could not reserve file IDs.") }
        return ids
    }
    func metadata(_ id: String) async throws -> DriveFile? {
        guard validID(id) else { throw RelayFailure("Invalid Drive file ID.") }
        let (data, response) = try await request(url(api + "/files/" + id, ["fields": fields]), accept: [404])
        return response.statusCode == 404 ? nil : try JSONDecoder().decode(DriveFile.self, from: data)
    }
    func root() async throws -> String {
        let folders = try await list("trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='relayRoot' and value='1' }")
        if let oldest = folders.last {
            if ["Relay", "Relay transfers"].contains(oldest.name ?? "") { try await patch(oldest.id, values: ["name": "riilay"]) }
            return oldest.id
        }
        let id = try await ids(1)[0]
        let data = try JSONSerialization.data(withJSONObject: ["id": id, "name": "riilay", "mimeType": "application/vnd.google-apps.folder", "appProperties": ["relayRoot": "1"]])
        let (_, response) = try await request(url(api + "/files", ["fields": "id"]), method: "POST", headers: ["Content-Type": "application/json"], body: data, accept: [409])
        if response.statusCode == 409, try await metadata(id) == nil { throw RelayFailure("Could not create riilay's Drive folder.") }
        return id
    }
    func messagePage(token: String? = nil) async throws -> MessagePage {
        if cacheOwner != auth.credentials?.profile.sub {
            manifestCache = [:]; storedManifestIDs = [:]; recordDirectory = nil
            usageCache = nil; cacheOwner = auth.credentials?.profile.sub
        }
        struct Page: Decodable { var files: [DriveFile]; var nextPageToken: String? }
        var parameters = [
            "q": "trashed = false and appProperties has { key='relayRole' and value='message' } and appProperties has { key='relayVersion' and value='1' }",
            "fields": "nextPageToken,files(\(fields))", "pageSize": String(MessageHistory.pageSize), "orderBy": "createdTime desc"
        ]
        if let token { parameters["pageToken"] = token }
        let (data, _) = try await request(url(api + "/files", parameters))
        let page = try JSONDecoder().decode(Page.self, from: data)
        let records = try await withThrowingTaskGroup(of: Record?.self) { group in
            for file in page.files.prefix(MessageHistory.pageSize) {
                if let size = file.size.flatMap(Int64.init), size > 1_048_576 { continue }
                group.addTask { @MainActor in try await self.readManifest(file.id, revision: self.revision(file)) }
            }
            var records: [Record] = []
            for try await record in group { if let record { records.append(record) } }
            return records
        }
        return MessagePage(records: MessageHistory.ordered(records), nextPageToken: page.nextPageToken)
    }
    func readManifest(_ id: String, revision: String? = nil) async throws -> Record? {
        guard validID(id) else { return nil }
        let cacheValid = revision != nil && manifestRevisions[id] == revision
        if cacheValid, let cached = manifestCache[id] { return cached }
        if cacheValid, let recordID = storedManifestIDs[id], let directory = recordDirectory {
            let path = directory.appendingPathComponent(digest(recordID) + ".json")
            let cached = await Task.detached(priority: .utility) { () -> Record? in
                guard let data = try? Data(contentsOf: path), let record = try? JSONDecoder().decode(Record.self, from: data),
                      record.id == recordID, (try? record.validate()) != nil else { return nil }
                return record
            }.value
            if let cached { manifestCache[id] = cached; return cached }
        }
        let (data, response) = try await request(url(api + "/files/" + id, ["alt": "media"]), accept: [404])
        guard response.statusCode != 404, data.count <= 1_048_576,
              let record = try? JSONDecoder().decode(Record.self, from: data), (try? record.validate()) != nil else { return nil }
        manifestCache[id] = record; storedManifestIDs[id] = record.id
        manifestRevisions[id] = revision
        if let directory = recordDirectory {
            let path = directory.appendingPathComponent(digest(record.id) + ".json")
            try? await Task.detached(priority: .utility) { try data.write(to: path, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }.value
        }
        return record
    }
    func cacheCommitted(_ record: Record, manifestID: String) async {
        manifestCache[manifestID] = record; storedManifestIDs[manifestID] = record.id
        guard let directory = recordDirectory else { return }
        let path = directory.appendingPathComponent(digest(record.id) + ".json")
        try? await Task.detached(priority: .utility) {
            try JSONEncoder().encode(record).write(to: path, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }.value
    }
    func usage(folder: String) async throws -> Int64 {
        guard validID(folder) else { throw RelayFailure("Invalid riilay folder.") }
        if let cache = usageCache, cache.folder == folder, Date().timeIntervalSince(cache.at) < 30 { return cache.bytes }
        let files = try await list("trashed = false and '\(folder)' in parents")
        let bytes = try CleanupPlanner.bytes(files)
        usageCache = (folder, bytes, Date()); return bytes
    }
    func upload(_ attachment: Attachment, source: URL, folder: String, transfer: String, savedSession: String?,
                saveSession: (String?) throws -> Void, progress: (Double) -> Void) async throws {
        if let existing = try await metadata(attachment.id) {
            guard existing.appProperties?["relayTransfer"] == transfer, existing.size.flatMap(Int64.init) == attachment.size else { throw RelayFailure("Unexpected existing attachment at the reserved Drive ID.") }
            progress(1); return
        }
        let metadata: [String: Any] = ["id": attachment.id, "name": attachment.name, "parents": [folder], "mimeType": attachment.mimeType,
            "appProperties": ["relayRole": "attachment", "relayTransfer": transfer, "relayVersion": "1"]]
        // Small files need one metadata+content POST, not a resumable-session
        // POST followed by a PUT. Reserved IDs make an uncertain retry safe.
        // A saved resumable session always keeps its original recovery path.
        if savedSession == nil && attachment.size <= 5 * 1024 * 1024 {
            let content = try await Task.detached(priority: .userInitiated) {
                let handle = try FileHandle(forReadingFrom: source)
                defer { try? handle.close() }
                let data = try handle.read(upToCount: Int(attachment.size) + 1) ?? Data()
                guard Int64(data.count) == attachment.size else { throw RelayFailure("The saved attachment is incomplete.") }
                return data
            }.value
            let boundary = "relay_" + UUID().uuidString.replacingOccurrences(of: "-", with: "")
            var body = Data("--\(boundary)\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".utf8)
            body.append(try JSONSerialization.data(withJSONObject: metadata))
            body.append(Data("\r\n--\(boundary)\r\nContent-Type: \(attachment.mimeType)\r\n\r\n".utf8))
            body.append(content); body.append(Data("\r\n--\(boundary)--\r\n".utf8))
            let (_, response) = try await request(url(uploadAPI + "/files", ["uploadType": "multipart", "fields": fields]), method: "POST",
                headers: ["Content-Type": "multipart/related; boundary=\(boundary)"], body: body, accept: [409])
            if response.statusCode == 409 {
                guard let existing = try await self.metadata(attachment.id),
                      existing.appProperties?["relayRole"] == "attachment", existing.appProperties?["relayTransfer"] == transfer,
                      existing.trashed != true, existing.size.flatMap(Int64.init) == attachment.size else {
                    throw RelayFailure("Could not verify the existing attachment at its reserved Drive ID.")
                }
            }
            invalidateUsage(); progress(1); return
        }
        var sessionURL: URL?
        var offset: Int64 = 0
        if let savedSession, let candidate = URL(string: savedSession), candidate.host == "www.googleapis.com", candidate.scheme == "https" {
            let (_, response) = try await request(candidate, method: "PUT", headers: ["Content-Range": "bytes */\(attachment.size)"], body: Data(), accept: [308, 404, 410])
            if (200..<300).contains(response.statusCode) { progress(1); return }
            if response.statusCode == 308 { sessionURL = candidate; offset = try acknowledged(response, size: attachment.size) }
            else { try saveSession(nil) }
        }
        if sessionURL == nil {
            let (_, response) = try await request(url(uploadAPI + "/files", ["uploadType": "resumable", "fields": fields]), method: "POST",
                headers: ["Content-Type": "application/json", "X-Upload-Content-Type": attachment.mimeType, "X-Upload-Content-Length": String(attachment.size)],
                body: JSONSerialization.data(withJSONObject: metadata), retry: false)
            guard let location = response.value(forHTTPHeaderField: "Location"), let candidate = URL(string: location), candidate.host == "www.googleapis.com", candidate.scheme == "https" else { throw RelayFailure("Drive returned an unexpected upload address.") }
            sessionURL = candidate; try saveSession(location)
        }
        guard let sessionURL else { throw RelayFailure("Could not start the upload.") }
        var stalled = 0
        repeat {
            let start = offset, amount = min(Int64(4 * 1024 * 1024), attachment.size - offset)
            let chunk = try await Task.detached(priority: .utility) {
                let handle = try FileHandle(forReadingFrom: source)
                defer { try? handle.close() }
                try handle.seek(toOffset: UInt64(start))
                let data = try handle.read(upToCount: Int(amount)) ?? Data()
                guard data.count == Int(amount) else { throw RelayFailure("The saved attachment is incomplete.") }
                return data
            }.value
            let range = attachment.size == 0 ? "bytes */0" : "bytes \(offset)-\(offset + amount - 1)/\(attachment.size)"
            let response: HTTPURLResponse
            do { let result = try await request(sessionURL, method: "PUT", headers: ["Content-Type": attachment.mimeType, "Content-Range": range], body: chunk, accept: [308], retry: false); response = result.1 }
            catch {
                if error is CancellationError || Task.isCancelled { throw CancellationError() }
                if error is DriveHTTPError { throw error }
                let result = try await request(sessionURL, method: "PUT", headers: ["Content-Range": "bytes */\(attachment.size)"], body: Data(), accept: [308]); response = result.1
            }
            if (200..<300).contains(response.statusCode) { progress(1); return }
            let next = try acknowledged(response, size: attachment.size)
            stalled = next > offset ? 0 : stalled + 1
            guard stalled < 4 else { throw RelayFailure("The upload stalled. Retry when connected.") }
            offset = next; progress(attachment.size == 0 ? 0 : Double(offset) / Double(attachment.size))
        } while offset < attachment.size
        let (_, final) = try await request(sessionURL, method: "PUT", headers: ["Content-Range": "bytes */\(attachment.size)"], body: Data(), accept: [308])
        guard (200..<300).contains(final.statusCode) else { throw RelayFailure("Drive has not committed this file. Retry the send.") }
        progress(1)
    }
    private func acknowledged(_ response: HTTPURLResponse, size: Int64) throws -> Int64 {
        guard let range = response.value(forHTTPHeaderField: "Range") else { return 0 }
        guard range.hasPrefix("bytes=0-"), let end = Int64(range.dropFirst(8)), end >= 0, end < size else { throw RelayFailure("Invalid Drive upload position.") }
        return end + 1
    }
    func commit(_ record: Record, manifestID: String, folder: String) async throws {
        try record.validate()
        usageCache = nil
        if let existing = try await metadata(manifestID) {
            guard existing.appProperties?["relayRole"] == "message" else { throw RelayFailure("Unexpected existing transfer record.") }
            return
        }
        let metadata: [String: Any] = ["id": manifestID, "name": "relay-\(record.id).json", "parents": [folder], "mimeType": "application/json", "appProperties": ["relayRole": "message", "relayVersion": "1"]]
        let boundary = "relay_" + UUID().uuidString.replacingOccurrences(of: "-", with: "")
        var body = Data("--\(boundary)\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".utf8)
        body.append(try JSONSerialization.data(withJSONObject: metadata))
        body.append(Data("\r\n--\(boundary)\r\nContent-Type: application/json\r\n\r\n".utf8))
        body.append(try JSONEncoder().encode(record)); body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        let (_, response) = try await request(url(uploadAPI + "/files", ["uploadType": "multipart", "fields": fields]), method: "POST",
            headers: ["Content-Type": "multipart/related; boundary=\(boundary)"], body: body, accept: [409])
        if response.statusCode == 409, try await self.metadata(manifestID)?.appProperties?["relayRole"] != "message" { throw RelayFailure("Could not verify the existing transfer record.") }
    }
    func download(_ file: Attachment, destination: URL) async throws {
        guard validID(file.id) else { throw RelayFailure("Invalid file ID.") }
        var request = URLRequest(url: url(api + "/files/" + file.id, ["alt": "media"]), timeoutInterval: 120)
        for attempt in 0...1 {
            request.setValue("Bearer " + (try await auth.accessToken(force: attempt == 1)), forHTTPHeaderField: "Authorization")
            let (temporary, response) = try await session.download(for: request)
            defer { try? FileManager.default.removeItem(at: temporary) }
            guard let http = response as? HTTPURLResponse else { throw RelayFailure("Invalid download response.") }
            if http.statusCode == 401 && attempt == 0 { continue }
            guard http.statusCode == 200 else { throw DriveHTTPError(status: http.statusCode) }
            let size = (try FileManager.default.attributesOfItem(atPath: temporary.path)[.size] as? NSNumber)?.int64Value
            guard size == file.size else { throw RelayFailure("Downloaded file size did not match the transfer.") }
            try FileManager.default.moveItem(at: temporary, to: destination)
            return
        }
        throw RelayFailure("Reconnect Google to download this file.")
    }
}
