import SwiftUI

struct RecentFilesView: View {
    @EnvironmentObject var store: RelayStore
    var share: (SharePayload) -> Void
    var remove: (DeleteRequest) -> Void
    var notify: (String) -> Void
    @State private var query = ""
    private var matchingFiles: [RecentTransferFile] {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return term.isEmpty ? store.recentFiles : store.recentFiles.filter { $0.file.name.localizedStandardContains(term) }
    }
    var body: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                if store.recentFiles.isEmpty { Text(store.online ? "No recent files yet" : "Connect to load recent files").font(.footnote).foregroundStyle(.secondary).padding() }
                if !store.recentFiles.isEmpty && matchingFiles.isEmpty { Text("No matching files").font(.footnote).foregroundStyle(.secondary).padding() }
                ForEach(matchingFiles) { item in
                    AttachmentCard(file: item.file, recordID: item.recordID, share: share, remove: remove, notify: notify).environmentObject(store)
                }
                Button("Refresh recent files") { Task { await store.refreshRecentFiles() } }.disabled(!store.online)
            }.padding(8)
        }.task { await store.refreshRecentFiles() }
            .onChange(of: store.messages.last?.id) { _ in Task { await store.refreshRecentFiles() } }
            .refreshable { await store.refreshRecentFiles() }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search filenames")
    }
}
struct DeleteTransferView: View {
    @EnvironmentObject var store: RelayStore
    @Environment(\.dismiss) var dismiss
    var request: DeleteRequest
    @State private var busy = false
    @State private var error: String?
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(request.mode == .permanent ? "Permanently delete \(request.name)?" : "Move \(request.name) to Drive Trash?").font(.headline)
                    Text(request.mode == .permanent ? "This removes the selected transfer from Google Drive for all your devices and cannot be undone." : "This removes the selected transfer from riilay on all your devices. You can restore trashed files using Google Drive. Trash continues to use your Google storage.")
                    if request.fileID != nil { Text("Other files and message text will be kept.").font(.footnote) }
                    if let error { Text(error).foregroundStyle(.red) }
                    Button(busy ? "Deleting…" : request.mode == .permanent ? "Delete permanently" : "Move to Trash", role: .destructive) {
                        busy = true
                        Task { defer { busy = false }; do { try await store.deleteTransfer(request); dismiss() } catch { self.error = error.localizedDescription } }
                    }.disabled(busy)
                }
            }.navigationTitle("Delete transfer").toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy) } }
        }.interactiveDismissDisabled(busy)
    }
}

struct RecentFilesPanel: View {
    @EnvironmentObject var store: RelayStore
    @Environment(\.dismiss) var dismiss
    @State private var sharing: SharePayload?
    @State private var deletion: DeleteRequest?
    @State private var notice: String?
    var body: some View {
        NavigationStack {
            RecentFilesView(share: { sharing = $0 }, remove: { deletion = $0 }, notify: { notice = $0 }).environmentObject(store)
                .navigationTitle("Recent files")
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
                .sheet(item: $sharing) { ShareSheet(payload: $0) }
                .sheet(item: $deletion) { DeleteTransferView(request: $0).environmentObject(store) }
                .overlay(alignment: .top) { if let notice { Text(notice).font(.footnote).padding().background(.regularMaterial, in: Capsule()).onAppear { Task { try? await Task.sleep(nanoseconds: 1_500_000_000); self.notice = nil } } } }
        }
    }
}
