import Foundation

@main
struct UploadChecks {
    @MainActor
    static func main() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-upload-tests-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let source = directory.appendingPathComponent("sample.bin")
        let fileID = "upload_test_file_001", transfer = "upload_test_message_001", folder = "upload_test_folder_001"
        let session = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=offline_test"
        func response(_ request: URLRequest, _ status: Int, _ data: Data = Data(), _ headers: [String: String] = [:]) -> (Data, URLResponse) {
            (data, HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!)
        }
        func metadata(size: Int, owner: String) throws -> Data {
            try JSONSerialization.data(withJSONObject: ["id": fileID, "size": String(size), "mimeType": "application/octet-stream",
                "appProperties": ["relayRole": "attachment", "relayTransfer": owner], "trashed": false])
        }
        func attachment(_ size: Int) -> Attachment { Attachment(id: fileID, name: "sample.bin", size: Int64(size), mimeType: "application/octet-stream") }
        func kind(_ request: URLRequest) -> String { URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "uploadType" })?.value ?? "metadata" }

        // Small files, including empty files and the exact upper boundary,
        // take a single multipart POST after the existing-file check.
        for size in [0, 1024, 5 * 1024 * 1024] {
            let payload = Data(repeating: 0x61, count: size)
            try payload.write(to: source)
            var requests: [String] = [], saved = 0, progress: [Double] = []
            let drive = Drive(auth: GoogleAuth(), transport: { request in
                requests.append((request.httpMethod ?? "") + ":" + kind(request))
                if request.httpMethod == "GET" { return response(request, 404) }
                precondition(kind(request) == "multipart")
                let boundary = request.value(forHTTPHeaderField: "Content-Type")!.components(separatedBy: "boundary=")[1]
                let body = request.httpBody!
                let marker = Data("Content-Type: application/octet-stream\r\n\r\n".utf8)
                let range = body.range(of: marker)!
                precondition(body[range.upperBound..<range.upperBound + size] == payload)
                precondition(body.suffix(Data("\r\n--\(boundary)--\r\n".utf8).count) == Data("\r\n--\(boundary)--\r\n".utf8))
                precondition(String(decoding: body.prefix(range.lowerBound), as: UTF8.self).contains(fileID))
                return response(request, 200)
            })
            try await drive.upload(attachment(size), source: source, folder: folder, transfer: transfer, savedSession: nil, saveSession: { _ in saved += 1 }, progress: { progress.append($0) })
            precondition(requests == ["GET:metadata", "POST:multipart"] && saved == 0 && progress.last == 1)
        }
        print("PASS: empty, small and 5 MiB files use one multipart upload request with intact bytes and reserved ID.")

        // A lost successful response produces 409 on the next POST; verify
        // the reserved file instead of creating a duplicate or accepting it blindly.
        try Data(repeating: 0x61, count: 1024).write(to: source)
        for owner in [transfer, "another_transfer_001"] {
            var gets = 0, posts = 0, succeeded = false
            let drive = Drive(auth: GoogleAuth(), transport: { request in
                if request.httpMethod == "GET" { gets += 1; return response(request, gets == 1 ? 404 : 200, gets == 1 ? Data() : try metadata(size: 1024, owner: owner)) }
                posts += 1; return response(request, 409)
            })
            do {
                try await drive.upload(attachment(1024), source: source, folder: folder, transfer: transfer, savedSession: nil, saveSession: { _ in preconditionFailure() }, progress: { _ in })
                succeeded = true
            } catch { precondition(owner != transfer) }
            precondition(succeeded == (owner == transfer) && gets == 2 && posts == 1)
        }
        print("PASS: ambiguous multipart completion verifies the reserved ID and rejects a conflicting transfer.")

        // A small file with a persisted resumable session must resume its
        // remaining bytes, even though a fresh upload would use multipart.
        var ranges: [String] = [], saved = 0
        let resumed = Drive(auth: GoogleAuth(), transport: { request in
            if request.httpMethod == "GET" { return response(request, 404) }
            precondition(request.httpMethod == "PUT")
            ranges.append(request.value(forHTTPHeaderField: "Content-Range")!)
            if ranges.count == 1 { return response(request, 308, Data(), ["Range": "bytes=0-511"]) }
            precondition(request.httpBody?.count == 512)
            return response(request, 200)
        })
        try await resumed.upload(attachment(1024), source: source, folder: folder, transfer: transfer, savedSession: session, saveSession: { _ in saved += 1 }, progress: { _ in })
        precondition(ranges == ["bytes */1024", "bytes 512-1023/1024"] && saved == 0)
        print("PASS: a saved small-file resumable session continues from Drive's acknowledged offset.")

        // Larger files retain the bounded resumable protocol and checkpoint
        // the server-issued session before putting any bytes.
        let largeSize = 5 * 1024 * 1024 + 1
        try Data(repeating: 0x62, count: largeSize).write(to: source)
        var largeKinds: [String] = [], sessionSaved = false, total = 0
        let large = Drive(auth: GoogleAuth(), transport: { request in
            largeKinds.append((request.httpMethod ?? "") + ":" + kind(request))
            if request.httpMethod == "GET" { return response(request, 404) }
            if request.httpMethod == "POST" { return response(request, 200, Data(), ["Location": session]) }
            precondition(sessionSaved)
            let count = request.httpBody!.count
            precondition(count > 0 && count <= 4 * 1024 * 1024)
            precondition(request.value(forHTTPHeaderField: "Content-Range") == "bytes \(total)-\(total + count - 1)/\(largeSize)")
            total += count
            return response(request, total == largeSize ? 200 : 308, Data(), ["Range": "bytes=0-\(total - 1)"])
        })
        try await large.upload(attachment(largeSize), source: source, folder: folder, transfer: transfer, savedSession: nil, saveSession: { value in sessionSaved = value == session }, progress: { _ in })
        precondition(total == largeSize && largeKinds == ["GET:metadata", "POST:resumable", "PUT:resumable", "PUT:resumable"])
        print("PASS: larger files keep resumable sessions, durable checkpoints and bounded chunks.")

        // A changed/truncated source must never be reported as uploaded.
        try Data([1,2,3]).write(to: source)
        var posts = 0, accepted = false
        let incomplete = Drive(auth: GoogleAuth(), transport: { request in
            if request.httpMethod == "POST" { posts += 1 }
            return response(request, 404)
        })
        do {
            try await incomplete.upload(attachment(1024), source: source, folder: folder, transfer: transfer, savedSession: nil, saveSession: { _ in }, progress: { _ in })
            accepted = true
        } catch {}
        precondition(!accepted && posts == 0)
        print("PASS: incomplete local files fail before upload.")
    }
}
