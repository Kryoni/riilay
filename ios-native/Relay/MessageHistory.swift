import Foundation

struct MessagePage {
    var records: [Record]
    var nextPageToken: String?
}

// Network paging and the visible conversation share this window. Restoring a
// cache or polling the latest page must never silently expand older history.
struct MessageHistory {
    static let pageSize = 6
    private(set) var records: [Record] = []
    private(set) var nextPageToken: String?
    private(set) var refreshed = false
    private(set) var expanded = false
    init(cached: [Record] = []) { records = Self.recent(cached) }
    static func ordered(_ records: [Record]) -> [Record] {
        Dictionary(records.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last }).values.sorted {
            $0.date == $1.date ? $0.id < $1.id : $0.date < $1.date
        }
    }
    static func recent(_ records: [Record]) -> [Record] { Array(ordered(records).suffix(pageSize)) }
    mutating func refresh(_ page: MessagePage) {
        records = refreshed || expanded ? Self.ordered(records + page.records) : Self.recent(page.records)
        // Polling new messages must not reset a reader's history cursor.
        if !refreshed || !expanded { nextPageToken = page.nextPageToken }
        refreshed = true
    }
    mutating func append(_ page: MessagePage) {
        records = Self.ordered(records + page.records)
        nextPageToken = page.nextPageToken
        expanded = true
    }
    mutating func include(_ record: Record) { records = Self.ordered(records + [record]) }
    mutating func remove(_ ids: Set<String>) { records.removeAll { ids.contains($0.id) } }
}
