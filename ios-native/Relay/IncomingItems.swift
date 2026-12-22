import Foundation
import UIKit
import UniformTypeIdentifiers
import CoreTransferable

struct PickedMedia: Transferable {
    var url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .data) { received in
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-photo-" + UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let destination = directory.appendingPathComponent(safeName(received.file.lastPathComponent))
            try FileManager.default.copyItem(at: received.file, to: destination)
            return PickedMedia(url: destination)
        }
    }
}
enum IncomingItems {
    static func read(_ providers: [NSItemProvider], into directory: URL) async throws -> (String, [URL]) {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var text: [String] = [], files: [URL] = []
        for provider in providers {
            try Task.checkCancellation()
            if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                let item = try await value(provider, type: UTType.fileURL.identifier)
                let source = (item as? URL) ?? (item as? Data).flatMap { URL(dataRepresentation: $0, relativeTo: nil) }
                guard let source, source.isFileURL else { throw RelayFailure("Could not read the shared file.") }
                let active = source.startAccessingSecurityScopedResource()
                defer { if active { source.stopAccessingSecurityScopedResource() } }
                files.append(try copy(source, provider: provider, into: directory))
            } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                let item = try await value(provider, type: UTType.url.identifier)
                let url = (item as? URL) ?? (item as? String).flatMap(URL.init(string:))
                guard let url, ["https", "http"].contains(url.scheme?.lowercased() ?? "") else { throw RelayFailure("This shared link is not supported.") }
                text.append(url.absoluteString)
            } else if let type = provider.registeredTypeIdentifiers.first(where: { raw in
                guard let type = UTType(raw) else { return false }
                return type.conforms(to: .data) && !type.conforms(to: .text) && !type.conforms(to: .url)
            }) {
                let url: URL = try await withCheckedThrowingContinuation { continuation in
                    provider.loadFileRepresentation(forTypeIdentifier: type) { source, error in
                        do {
                            if let error { throw error }
                            guard let source else { throw RelayFailure("Could not read this shared attachment.") }
                            continuation.resume(returning: try copy(source, provider: provider, into: directory))
                        } catch { continuation.resume(throwing: error) }
                    }
                }
                files.append(url)
            } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                let item = try await value(provider, type: UTType.plainText.identifier)
                guard let string = (item as? String) ?? (item as? Data).flatMap({ String(data: $0, encoding: .utf8) }) else { throw RelayFailure("Could not read the shared text.") }
                text.append(string)
            } else { throw RelayFailure("This app did not provide a supported text, link, or file representation.") }
        }
        var seen: Set<String> = []
        let combined = text.filter { seen.insert($0).inserted }.joined(separator: "\n")
        guard combined.utf16.count <= 32000 else { throw RelayFailure("Shared text can contain up to 32,000 characters.") }
        return (combined, files)
    }
    private static func value(_ provider: NSItemProvider, type: String) async throws -> NSSecureCoding {
        try await withCheckedThrowingContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type, options: nil) { value, error in
                if let error { continuation.resume(throwing: error) }
                else if let value { continuation.resume(returning: value) }
                else { continuation.resume(throwing: RelayFailure("The shared item is empty.")) }
            }
        }
    }
    private static func copy(_ source: URL, provider: NSItemProvider, into directory: URL) throws -> URL {
        let values = try source.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true, let size = values.fileSize, size >= 0, Int64(size) <= maxTransferFileBytes else { throw RelayFailure("Choose regular files up to 5 TB.") }
        let folder = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var name = safeName(provider.suggestedName ?? source.lastPathComponent)
        if (name as NSString).pathExtension.isEmpty && !source.pathExtension.isEmpty { name += "." + source.pathExtension }
        let target = folder.appendingPathComponent(name)
        try FileManager.default.copyItem(at: source, to: target)
        return target
    }
}
