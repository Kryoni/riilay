import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var store: RelayStore
    @Environment(\.dismiss) var dismiss
    @AppStorage("relay-appearance") private var appearance = "system"
    @AppStorage("riilay-link-previews") private var previews = true
    @State private var device = ""
    @State private var accountAction = ""
    @State private var confirming = false
    @State private var storage = false
    @State private var legal: LegalPage?
    @State private var actionError: String?
    private let website = "https://dawn-feather-b084.ethan-831.workers.dev"
    private var busy: Bool { store.syncing || store.signingIn || store.restoring || store.loadingHistory }
    var body: some View {
        NavigationStack {
            Form {
                accountSection
                Section("This device") {
                    TextField("Device name", text: $device).onChange(of: device) { store.setDeviceName($0) }
                }
                Section("Appearance") {
                    Picker("Theme", selection: $appearance) { Text("System").tag("system"); Text("Light").tag("light"); Text("Dark").tag("dark") }
                }
                Section("Link previews") {
                    Toggle("Show rich link previews", isOn: $previews)
                    Text("When enabled, HTTPS links are sent to riilay’s preview service to fetch a title and image. Google tokens and your other messages are never sent to that service.").font(.footnote).foregroundStyle(.secondary)
                }
                Section("Shared Drive storage") {
                    Text(store.snapshot.storageBytes.map(bytesLabel) ?? "Usage not checked yet")
                    LabeledContent("Folder limit", value: store.snapshot.storageLimitBytes.map(bytesLabel) ?? "Unlimited")
                    if let limit = store.snapshot.storageLimitBytes, let used = store.snapshot.storageBytes {
                        ProgressView(value: min(Double(used), Double(limit)), total: Double(limit)).accessibilityLabel("Folder storage usage")
                        if used > limit { Text("The folder is above its limit. New transfers need more room or a higher limit.").foregroundStyle(.red).font(.footnote) }
                    }
                    Button("Storage limit & automatic cleanup") { storage = true }.disabled(!store.connected)
                    Button("Refresh usage and settings") { Task { await store.refreshSettings() } }.disabled(busy || !store.online || !store.connected)
                    Text("Limits and cleanup settings apply to every device using this Drive folder. Automatic cleanup runs while riilay is open. Items in Trash still count toward your Google storage.").font(.footnote).foregroundStyle(.secondary)
                    if let folder = store.snapshot.folderID, let url = URL(string: "https://drive.google.com/drive/folders/" + folder) { Button("Open riilay folder in Drive") { Task { do { try await AppLinks.drive(url) } catch { actionError = error.localizedDescription } } } }
                }
                Section("Share to riilay") {
                    Label(!store.shareExtensionInstalled ? "Share extension was removed during installation" : store.shareAvailable ? "Share extension installed · shared access ready" : "App Group signing needs attention", systemImage: store.shareAvailable && store.shareExtensionInstalled ? "checkmark.circle" : "exclamationmark.triangle")
                    Text(!store.shareExtensionInstalled ? "Reinstall with RiilayShare.appex kept. In Sideloadly, leave Remove App Extensions (PlugIns) off; the signing tool must keep and sign both targets. Then open another app → Share → More → Edit and enable riilay." : store.shareAvailable ? "Open another app → Share → More → riilay. Sign in here first. Shared items send to this account; interrupted sends are saved and resume when riilay opens." : "Both riilay and its Share extension must be signed with group.dev.relay.transfer.shared. Use the Xcode Personal Team signing instructions included in the download if your sideloading tool removes the entitlement.").font(.footnote).foregroundStyle(.secondary)
                }
                Section("About") {
                    Text("riilay 1.1.1 · Native iOS")
                    Text("Six messages load first. Older history loads as you scroll upward. Files retain their original names and quality, with unlimited file selection, compatible send batches, and Drive’s 5 TB per-file ceiling.").font(.footnote).foregroundStyle(.secondary)
                    Button("Privacy") { legal = .privacy }
                    Button("Terms") { legal = .terms }
                }
                if let actionError { Section { Text(actionError).foregroundStyle(.red) } }
            }.navigationTitle("Settings").toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { store.setDeviceName(device); dismiss() } } }
                .task { device = store.deviceName; await store.refreshSettings() }
                .onChange(of: previews) { _ in PreviewService.shared.clear() }
                .sheet(item: $legal) { LegalSheet(page: $0) }
                .sheet(isPresented: $storage) { StorageSettingsView().environmentObject(store) }
                .alert(accountAction == "disconnect" ? "Disconnect Google Drive?" : "Sign out on this iPhone?", isPresented: $confirming) {
                    Button("Cancel", role: .cancel) {}
                    Button(accountAction == "disconnect" ? "Disconnect" : "Sign out", role: .destructive) {
                        Task { await store.signOut(revoke: accountAction == "disconnect"); if !store.connected { PreviewService.shared.clear(); dismiss() } }
                    }
                } message: {
                    Text("Local account data and unsent drafts will be cleared (\(store.unsentCount) unsent transfers/drafts). Files already in Drive stay there." + (accountAction == "disconnect" ? " Google access will be revoked; other devices may need to reconnect." : ""))
                }
        }
    }
    @ViewBuilder private var accountSection: some View {
        Section("Google account") {
            if let profile = store.profile {
                HStack {
                    if let picture = profile.picture, let url = URL(string: picture), url.scheme == "https" {
                        AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { Image(systemName: "person.circle") }.frame(width: 40, height: 40).clipShape(Circle())
                    }
                    VStack(alignment: .leading) { Text(profile.name); Text(profile.email).font(.footnote).foregroundStyle(.secondary) }
                }
            }
            Text("riilay requests access only to files it creates or that you explicitly open with it. Use the same Google account across your devices.").font(.footnote).foregroundStyle(.secondary)
            Button(store.signingIn ? "Connecting…" : store.connected ? "Reconnect Google" : "Continue with Google") { Task { await store.connect() } }.disabled(busy)
            if store.connected {
                Link("Manage Google app access", destination: URL(string: "https://myaccount.google.com/connections")!)
                Button("Sign out", role: .destructive) { accountAction = "signout"; confirming = true }.disabled(busy)
                Button("Disconnect Google Drive", role: .destructive) { accountAction = "disconnect"; confirming = true }.disabled(busy)
            }
        }
    }
}

struct StorageSettingsView: View {
    @EnvironmentObject var store: RelayStore
    @Environment(\.dismiss) var dismiss
    @State private var unlimited = true
    @State private var amount = ""
    @State private var unit: Int64 = 1_000_000_000
    @State private var makeRoom = false
    @State private var expire = false
    @State private var age = "30"
    @State private var ageUnit: Int64 = 86400
    @State private var mode: DeletionMode = .trash
    @State private var permanentAcknowledged = false
    @State private var saving = false
    @State private var error: String?
    @State private var previousUnit: Int64 = 1_000_000_000
    @State private var previousAgeUnit: Int64 = 86400
    @State private var loaded = false
    @State private var savedState = ""
    @State private var saveTask: Task<Void, Never>?
    private var stateKey: String { "\(unlimited)|\(amount)|\(unit)|\(makeRoom)|\(expire)|\(age)|\(ageUnit)|\(mode.rawValue)|\(permanentAcknowledged)" }
    var body: some View {
        NavigationStack {
            Form {
                Section("riilay folder limit") {
                    Toggle("Unlimited", isOn: $unlimited)
                    if !unlimited {
                        TextField("Amount", text: $amount).keyboardType(.decimalPad)
                        Picker("Unit", selection: $unit) { Text("MB").tag(Int64(1_000_000)); Text("GB").tag(Int64(1_000_000_000)); Text("TB").tag(Int64(1_000_000_000_000)) }
                    }
                    Text("Decimal units: 1 GB = 1,000 MB. This limits riilay’s active Drive folder, not your entire Google account.").font(.footnote).foregroundStyle(.secondary)
                }
                Section("Automatic cleanup") {
                    Toggle("Make room for new transfers", isOn: $makeRoom)
                    Text("Remove the oldest completed transfers when a new send would exceed the folder limit. Drafts and pending uploads are protected. A transfer that cannot fit is rejected before making room.").font(.footnote).foregroundStyle(.secondary)
                    Toggle("Remove transfers older than…", isOn: $expire)
                    if expire {
                        TextField("Age", text: $age).keyboardType(.decimalPad)
                        Picker("Time unit", selection: $ageUnit) { Text("Minutes").tag(Int64(60)); Text("Hours").tag(Int64(3600)); Text("Days").tag(Int64(86400)) }
                    }
                    Picker("Deletion action", selection: $mode) { Text("Move to Drive Trash").tag(DeletionMode.trash); Text("Delete permanently").tag(DeletionMode.permanent) }
                    if mode == .permanent {
                        Toggle("I understand permanent deletion cannot be undone", isOn: $permanentAcknowledged)
                        Text("Automatic cleanup may also permanently delete eligible transfers already in Trash. This action applies across all your devices.").font(.footnote).foregroundStyle(.red)
                    } else { Text("Trash can be restored in Google Drive and continues to use Google storage until emptied.").font(.footnote).foregroundStyle(.secondary) }
                }
                Section { if let error { Text(error).foregroundStyle(.red) }; Text(saving ? "Saving automatically…" : "Changes save automatically.").font(.footnote).foregroundStyle(.secondary) }
            }.navigationTitle("Storage & cleanup").toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") {
                    save(delay: 0)
                    let task = saveTask
                    Task { await task?.value; if error == nil { dismiss() } }
                } }
            }.task {
                if let value = store.snapshot.storageLimitBytes { unlimited = false; amount = String(Double(value) / Double(unit)) }
                let policy = store.snapshot.cleanupPolicy ?? CleanupPolicy()
                makeRoom = policy.makeRoom; mode = policy.deletionMode
                if let seconds = policy.maxAgeSeconds { expire = true; ageUnit = seconds % 86400 == 0 ? 86400 : seconds % 3600 == 0 ? 3600 : 60; age = String(Double(seconds) / Double(ageUnit)) }
                previousUnit = unit; previousAgeUnit = ageUnit
                savedState = stateKey; loaded = true
            }
            .onChange(of: unit) { next in
                if loaded, next != previousUnit, let value = Double(amount.replacingOccurrences(of: ",", with: ".")) { amount = String(value * Double(previousUnit) / Double(next)) }
                previousUnit = next
            }
            .onChange(of: ageUnit) { next in
                if loaded, next != previousAgeUnit, let value = Double(age.replacingOccurrences(of: ",", with: ".")) { age = String(value * Double(previousAgeUnit) / Double(next)) }
                previousAgeUnit = next
            }
            .onChange(of: stateKey) { _ in save() }
            .onDisappear { save(delay: 0) }
        }
    }
    private func number(_ text: String, factor: Int64) throws -> Int64 {
        guard let value = Double(text.replacingOccurrences(of: ",", with: ".")), value.isFinite, value > 0,
              value * Double(factor) <= 9_007_199_254_740_991 else { throw RelayFailure("Enter a valid positive amount.") }
        return Int64((value * Double(factor)).rounded())
    }
    private func save(delay: UInt64 = 600_000_000) {
        guard loaded else { return }
        saveTask?.cancel(); error = nil
        guard stateKey != savedState else { saving = false; return }
        do {
            if mode == .permanent && !permanentAcknowledged { throw RelayFailure("Confirm permanent deletion before this change can take effect.") }
            let limit: Int64? = unlimited ? nil : try number(amount, factor: unit)
            var policy = CleanupPolicy(); policy.makeRoom = makeRoom; policy.deletionMode = mode
            policy.maxAgeSeconds = expire ? try number(age, factor: ageUnit) : nil
            try policy.validate(); let key = stateKey, owner = store.scope; saving = true
            saveTask = Task {
                do {
                    try await Task.sleep(nanoseconds: delay)
                    while store.syncing || store.loadingHistory || store.signingIn || !store.online {
                        guard owner == store.scope else { throw CancellationError() }
                        try await Task.sleep(nanoseconds: 250_000_000)
                    }
                    try Task.checkCancellation()
                    guard owner == store.scope else { throw CancellationError() }
                    try await store.saveStorage(limit: limit, policy: policy)
                    savedState = key; saving = false
                } catch is CancellationError { }
                catch { saving = false; self.error = error.localizedDescription }
            }
        } catch { saving = false; self.error = error.localizedDescription }
    }
}
