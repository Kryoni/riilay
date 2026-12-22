import Foundation

func record(_ index: Int) -> Record {
    Record(id: "test-message-\(index)", text: "Message \(index)",
           createdAt: String(format: "2026-10-01T00:%02d:00.000Z", index),
           sender: Sender(deviceId: "test-device", name: "Test phone", platform: "iphone"), attachments: [])
}
func ids(_ history: MessageHistory) -> [String] { history.records.map(\.id) }
let all = (1...24).map(record)
var history = MessageHistory(cached: all)
precondition(history.records.count == 6, "Cold start must expose only six cached records")
precondition(ids(history) == (19...24).map { "test-message-\($0)" })

history.refresh(MessagePage(records: Array(all.suffix(6)), nextPageToken: "older-page-one"))
precondition(history.records.count == 6, "Initial refresh must not load older history")
for _ in 0..<10 {
    history.refresh(MessagePage(records: Array(all.suffix(6)), nextPageToken: "older-page-one"))
}
precondition(history.records.count == 6, "Polling must not consume history pages")

history.append(MessagePage(records: Array(all[12..<18]), nextPageToken: "older-page-two"))
precondition(history.records.count == 12, "Scrolling adds exactly six distinct older records")
precondition(history.records.first?.id == "test-message-13")
history.refresh(MessagePage(records: (20...25).map(record), nextPageToken: "changed-latest-token"))
precondition(history.records.count == 13, "New messages must preserve the expanded history")
precondition(history.nextPageToken == "older-page-two", "Polling must preserve the reading cursor")
history.append(MessagePage(records: Array(all[6..<12]), nextPageToken: "last-page"))
precondition(history.records.count == 19)
history.append(MessagePage(records: Array(all[6..<12]), nextPageToken: "last-page"))
precondition(history.records.count == 19, "Overlapping pages must not duplicate messages")
history.append(MessagePage(records: Array(all.prefix(6)), nextPageToken: nil))
precondition(history.records.count == 25 && history.nextPageToken == nil)
precondition(MessageHistory.recent(history.records).count == 6, "Persisted recent snapshot stays small")

var offline = MessageHistory(cached: Array(all.suffix(6)))
offline.append(MessagePage(records: Array(all[12..<18]), nextPageToken: nil))
offline.refresh(MessagePage(records: Array(all.suffix(6)), nextPageToken: "online-older"))
precondition(offline.records.count == 12 && offline.nextPageToken == "online-older", "Reconnect must preserve offline history and establish a remote cursor")
let oldData = Data("{\"records\":[],\"outbox\":[],\"draft\":\"\",\"staged\":[]}".utf8)
let old = try JSONDecoder().decode(Snapshot.self, from: oldData)
precondition(old.historyIndex == nil && old.manifestRecords == nil, "Existing snapshots must remain readable")
print("Pagination checks passed: six on open, six per page, cursor preservation, deduplication, reconnect and old-cache compatibility.")


func mustThrow(_ description: String, _ action: () throws -> Void) {
    do { try action(); fatalError("Expected rejection: " + description) } catch { }
}
var room = CleanupPolicy(); room.makeRoom = true
func cleanupGroup(_ index: Int, bytes: Int64, created: Date, trashed: Bool = false) -> CleanupGroup {
    CleanupGroup(manifest: DriveFile(id: "manifest-id-\(index)", size: String(bytes), trashed: trashed), record: record(index), attachments: [], created: created, bytes: trashed ? 0 : bytes)
}
let now = Date(timeIntervalSince1970: 1_700_000_000)
let oldest = cleanupGroup(1, bytes: 300, created: now.addingTimeInterval(-3600))
let newer = cleanupGroup(2, bytes: 300, created: now.addingTimeInterval(-1200))
let plan = try CleanupPlanner.select([newer, oldest], used: 600, limit: 700, required: 350, transferBytes: 350, policy: room, now: now)
precondition(plan.map { $0.record.id } == [oldest.record.id], "Make room removes only as many oldest groups as necessary")
mustThrow("whole transfer exceeds limit") { _ = try CleanupPlanner.select([oldest], used: 300, limit: 700, required: 800, transferBytes: 800, policy: room, now: now) }
mustThrow("unrelated data leaves insufficient removable history") { _ = try CleanupPlanner.select([oldest], used: 1000, limit: 700, required: 300, transferBytes: 300, policy: room, now: now) }
var retention = CleanupPolicy(); retention.maxAgeSeconds = 1800
let expired = try CleanupPlanner.select([oldest, newer], used: 600, limit: nil, required: 0, transferBytes: 0, policy: retention, now: now)
precondition(expired.map { $0.record.id } == [oldest.record.id], "Expiry uses the validated server creation date")
var permanent = room; permanent.deletionMode = .permanent
let trashed = cleanupGroup(3, bytes: 300, created: now, trashed: true)
let trashPlan = try CleanupPlanner.select([trashed], used: 0, limit: 700, required: 0, transferBytes: 0, policy: permanent, now: now)
precondition(trashPlan.count == 1 && trashPlan[0].bytes == 0, "Permanent cleanup includes eligible Trash without subtracting it from active usage")
mustThrow("invalid cleanup interval") { _ = try CleanupPolicy(properties: ["relayRetentionSeconds": "59"]) }
mustThrow("invalid storage limit") { _ = try CleanupPolicy.limit(["relayStorageLimitBytes": "-1"]) }
mustThrow("overflowing Drive size") { _ = try CleanupPlanner.bytes([DriveFile(id: "test-overflow", size: "9223372036854775807")]) }
var edited = record(20); edited.text = "Updated after deleting an attachment"
history.include(edited)
precondition(history.records.first(where: { $0.id == edited.id })?.text == edited.text, "Manifest revisions replace the cached record")
history.remove([edited.id]); precondition(!history.records.contains(where: { $0.id == edited.id }), "Cross-device deletion removes cached history")
var largest = record(1); largest.attachments = [Attachment(id: "test-large-file", name: "large.bin", size: maxTransferFileBytes, mimeType: "application/octet-stream")]
try largest.validate(); largest.attachments[0].size += 1
mustThrow("Drive file size limit") { try largest.validate() }
print("Storage checks passed: capacity planning, impossible sends, retention, permanent Trash, validation and mutable history.")

let testRoot = FileManager.default.temporaryDirectory.appendingPathComponent("riilay-inbox-test-" + UUID().uuidString)
defer { try? FileManager.default.removeItem(at: testRoot) }
let sourceFolder = testRoot.appendingPathComponent("source"); try FileManager.default.createDirectory(at: sourceFolder, withIntermediateDirectories: true)
let original = sourceFolder.appendingPathComponent("notes..original.txt"); let contents = Data("Original shared file contents".utf8); try contents.write(to: original)
let inbox = try SharedInbox(root: testRoot.appendingPathComponent("inbox"))
let owner = SharedAccount(profile: GoogleProfile(sub: "owner-one", name: "Test", email: "test@example.invalid"), deviceID: "test-device", deviceName: "Test phone")
let sharedID = try inbox.stage(text: "A shared link https://example.com", files: [original], account: owner)
precondition(inbox.entries(owner: "owner-one") == [sharedID] && inbox.entries(owner: "owner-two").isEmpty, "Shares are isolated by Google account")
var entry = try inbox.read(sharedID)
let stagedBytes = try Data(contentsOf: inbox.source(entry.pending.files[0], transferID: sharedID))
precondition(stagedBytes == contents, "Original shared bytes survive staging")
var lease: InboxLock? = try inbox.lock(sharedID)
mustThrow("concurrent main app and extension delivery") { _ = try inbox.lock(sharedID) }
withExtendedLifetime(lease) {}; lease = nil
let secondLease = try inbox.lock(sharedID)
entry.pending.manifestID = "reserved-manifest-id"; entry.pending.sessions[entry.pending.files[0].id] = "https://www.googleapis.com/upload/session"
try inbox.write(entry)
let restored = try SharedInbox(root: inbox.root).read(sharedID)
precondition(restored.pending.manifestID == entry.pending.manifestID && restored.pending.sessions == entry.pending.sessions, "A relaunched process restores reserved IDs and upload checkpoints")
entry.committed = true; try inbox.write(entry)
let committedReceipt = try inbox.read(sharedID)
precondition(committedReceipt.committed, "Committed receipt survives process exit")
var badPath = entry.pending.files[0]; badPath.storedName = "../outside"
mustThrow("shared file path traversal") { _ = try inbox.source(badPath, transferID: sharedID) }
mustThrow("non-UUID inbox path") { _ = try inbox.directory("../outside") }
withExtendedLifetime(secondLease) {}
try inbox.remove(sharedID)
precondition(inbox.entries(owner: "owner-one").isEmpty, "Only an acknowledged receipt is removed")
print("Share inbox checks passed: original bytes, account isolation, exclusive delivery, durable retry IDs, committed receipts and path validation.")


let selection = Array(0..<63)
let compatibleBatches = TransferBatches.groups(selection)
precondition(compatibleBatches.map(\.count) == [20,20,20,3], "Selections exceed twenty files without producing an incompatible manifest")
precondition(compatibleBatches.flatMap { $0 } == selection, "Batching preserves order and every selected file")
precondition(TransferBatches.groups([Int]()).count == 1, "A text-only send still creates one record")
let selectedIDs = try inbox.stageSelection(text: "Many files", files: Array(repeating: original, count: 43), account: owner)
precondition(selectedIDs.count == 3)
var fileTotal = 0
for (index, id) in selectedIDs.enumerated() {
    let shared = try inbox.read(id)
    try shared.pending.record.validate()
    precondition(shared.pending.record.text == (index == 0 ? "Many files" : ""), "Text is sent once for a multi-batch selection")
    fileTotal += shared.pending.files.count
    try inbox.remove(id)
}
precondition(fileTotal == 43, "Every shared attachment survives compatible batching")
mustThrow("failed selection must not enqueue a partial batch") {
    _ = try inbox.stageSelection(text: "Invalid selection", files: Array(repeating: original, count: 20) + [testRoot.appendingPathComponent("missing-file")], account: owner)
}
precondition(inbox.entries(owner: owner.profile.sub).isEmpty, "Failed staging leaves no partially queued shares")
precondition(parseDate(timestamp(now)) == now, "Deterministic timestamps preserve send-batch ordering")
print("Selection checks passed: no UI count cap, compatible ordered batches, text once, durable multi-share and no partial copy failure.")

precondition(boundedText(String(repeating: "😀", count: 100), utf16Limit: 120).utf16.count == 120)
precondition(boundedText("A😀B", utf16Limit: 2) == "A", "Text limits never split a surrogate pair")

let richPaste = NSMutableAttributedString(string: "A😀\u{fffc}B\u{fffc}C")
richPaste.addAttribute(NSAttributedString.Key("NSAttachment"), value: "first", range: NSRange(location: 3, length: 1))
richPaste.addAttribute(NSAttributedString.Key("NSAttachment"), value: "second", range: NSRange(location: 5, length: 1))
let extractedPaste = PasteContent.split(richPaste)!
precondition(extractedPaste.text == "A😀BC", "Pasted media leave the caption and emoji intact")
precondition(extractedPaste.attachments as? [String] == ["first", "second"], "Every image is extracted once in order")
precondition(richPaste.string == "A😀\u{fffc}B\u{fffc}C", "Inspecting a paste never changes the supplied content")
precondition(extractedPaste.offset(afterRemovingFrom: 3) == 3)
precondition(extractedPaste.offset(afterRemovingFrom: 4) == 3)
precondition(extractedPaste.offset(afterRemovingFrom: 6) == 4)
precondition(extractedPaste.offset(afterRemovingFrom: 7) == 5, "Selection remapping uses UTF-16 offsets")
precondition(PasteContent.split(NSAttributedString(string: "Plain 😀 text")) == nil, "Normal text paste needs no attachment handling")
precondition(PasteContent.split(NSAttributedString(string: "A\u{fffc}B")) == nil, "A typed replacement character alone is not an image")
print("Paste checks passed: attachment ordering, plain captions, emoji, UTF-16 selections and source preservation.")
