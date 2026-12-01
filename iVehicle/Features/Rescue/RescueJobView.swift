import SwiftUI
import MapKit

extension RescueJob {
    static func title(_ status: String) -> String {
        switch status {
        case "requested": "Đã tiếp nhận"; case "assigned": "Đã điều phối kỹ thuật viên"; case "en_route": "Kỹ thuật viên đang tới"
        case "on_site": "Kỹ thuật viên đang kiểm tra xe"; case "quote_review": "Gara đang xem báo giá"; case "quote_sent": "Báo giá chờ bạn duyệt"
        case "in_progress": "Đang xử lý"; case "awaiting_acceptance": "Chờ bạn nghiệm thu"; case "completed": "Hoàn tất"
        case "unresolved": "Không xử lý được tại chỗ"; case "cancelled": "Đã hủy"; default: status
        }
    }
    var statusTitle: String { Self.title(status) }
}

struct RescueListView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        List(store.rescues) { job in
            NavigationLink { RescueJobView(jobID: job.id) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Text(job.problem.rawValue).font(.iv(.headline)); Spacer(); IVStatusBadge(text: job.statusTitle, color: job.isOpen ? IVColor.accentText : job.status == "completed" ? IVColor.success : IVColor.muted) }
                    Text(job.createdAt.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi))).font(.iv(.caption)).foregroundStyle(IVColor.muted)
                }
            }
        }
        .overlay { if store.rescues.isEmpty { IVEmptyState(icon: "sos", title: "Chưa có yêu cầu cứu hộ", detail: "Khi cần hỗ trợ trên đường, hãy bấm SOS.") } }
        .refreshable { await store.refresh() }
        .ivList().navigationTitle("Cứu hộ của bạn")
    }
}

struct RescueJobView: View {
    @Environment(AppStore.self) private var store
    let jobID: UUID
    @State private var confirmCancel = false
    @State private var asking: Ask?
    @State private var reason = ""
    @State private var stars = 0
    @State private var comment = ""
    /// A "no" needs a reason: rejecting the quote (optional) or reporting the work isn't right (required).
    private enum Ask: Identifiable { case rejectQuote, reportProblem; var id: Self { self } }

    var body: some View {
        if let job = store.rescues.first(where: { $0.id == jobID }) {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(job.statusTitle).font(.iv(.title2, .black)).foregroundStyle(["cancelled", "unresolved"].contains(job.status) ? IVColor.sosText : IVColor.ink)
                        if let technician = job.technicianName { Label(technician, systemImage: "person.badge.shield.checkmark").font(.iv(.subheadline)).foregroundStyle(IVColor.muted) }
                    }
                    if let phone = job.technicianPhone, let url = URL(string: "tel:\(phone)") {
                        Link(destination: url) { Label("Gọi kỹ thuật viên", systemImage: "phone.fill").font(.iv(.headline, .bold)) }
                            .accessibilityHint("Gọi \(job.technicianName ?? "kỹ thuật viên") qua điện thoại")
                    }
                    if job.isOpen, store.account != nil, (store.account?.phone ?? "").isEmpty {
                        Text("Thêm số điện thoại ở mục Hồ sơ để kỹ thuật viên gọi được bạn.").font(.iv(.footnote)).foregroundStyle(IVColor.accentText)
                    }
                    if !["cancelled", "unresolved"].contains(job.status) { progress(job) }
                }
                if let van = job.rescueVehicle { vanSection(job, van) }
                if let quote = job.quote { quoteSection(job, quote) }
                if job.status == "awaiting_acceptance" { acceptanceSection(job) }
                if job.status == "completed" { reviewSection(job) }
                if let due = job.amountDueVND, due > 0 || (job.paidVND ?? 0) > 0 {
                    Section("Thanh toán") {
                        LabeledContent("Phải trả", value: due.formatted(.currency(code: "VND")))
                        LabeledContent("Đã trả kỹ thuật viên", value: (job.paidVND ?? 0).formatted(.currency(code: "VND")))
                    }
                }
                Section("Yêu cầu") {
                    LabeledContent("Sự cố", value: job.problem.rawValue)
                    if let vehicle = store.vehicles.first(where: { $0.id == job.vehicleID }) { LabeledContent("Xe", value: "\(vehicle.manufacturer) \(vehicle.model) · \(vehicle.plateNumber)") }
                    if let branch = job.branchName { LabeledContent("Kéo về", value: branch) }
                    LabeledContent(job.quote == nil ? "Phí ước tính" : "Ước tính ban đầu", value: job.estimateVND.formatted(.currency(code: "VND")))
                }
                if let parts = job.parts, !parts.isEmpty {
                    Section {
                        ForEach(Array(parts.enumerated()), id: \.offset) { _, part in LabeledContent("\(part.name) × \(part.quantity)", value: part.totalVND.formatted(.currency(code: "VND"))) }
                        LabeledContent("Cộng phụ tùng") { Text(parts.reduce(Decimal(0)) { $0 + $1.totalVND }.formatted(.currency(code: "VND"))).font(.iv(.body, .bold)) }
                    } header: { Text("Phụ tùng đã dùng") } footer: { Text("Nằm trong báo giá bạn đã duyệt.") }
                }
                if let photos = job.photoIDs, !photos.isEmpty {
                    Section("Ảnh hiện trường") {
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) { ForEach(photos, id: \.self) { RescuePhotoView(jobID: job.id, photoID: $0) } }
                            .padding(.vertical, 4)
                    }
                }
                Section("Dòng thời gian") {
                    ForEach(Array(job.events.reversed().enumerated()), id: \.offset) { _, event in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(RescueJob.title(event.status)).font(.iv(.subheadline, .bold))
                            if !event.note.isEmpty { Text(event.note).font(.iv(.subheadline)).foregroundStyle(IVColor.muted) }
                            Text(event.occurredAt.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi))).font(.iv(.caption)).foregroundStyle(IVColor.muted)
                        }
                    }
                }
                if job.canCancel {
                    Section {
                        Button("Hủy yêu cầu cứu hộ", role: .destructive) { confirmCancel = true }
                            .confirmationDialog("Hủy yêu cầu cứu hộ?", isPresented: $confirmCancel, titleVisibility: .visible) {
                                Button("Hủy yêu cầu", role: .destructive) { Task { await store.attempt { try await store.cancelRescue(job.id) } } }
                            } message: { Text("Chỉ hủy được trước khi kỹ thuật viên lên đường.") }
                    } footer: { Text("Cần hỗ trợ gấp hơn, hãy gọi lại bằng nút SOS.") }
                }
            }
            .alert(asking == .reportProblem ? "Còn vấn đề gì?" : "Từ chối báo giá?", isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), presenting: asking) { ask in
                TextField(ask == .reportProblem ? "Ví dụ: đèn báo vẫn sáng" : "Lý do (không bắt buộc)", text: $reason)
                Button("Gửi", role: ask == .rejectQuote ? .destructive : nil) {
                    let note = reason.trimmingCharacters(in: .whitespacesAndNewlines)
                    Task { await store.attempt { ask == .rejectQuote ? try await store.decideRescueQuote(job.id, approve: false, note: note) : try await store.acceptRescue(job.id, accept: false, note: note) } }
                }
                .disabled(ask == .reportProblem && reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Button("Thôi", role: .cancel) {}
            } message: { ask in Text(ask == .reportProblem ? "Kỹ thuật viên sẽ xử lý tiếp." : "Kỹ thuật viên có thể gửi phương án khác.") }
            .ivList().navigationTitle("Tiến độ cứu hộ")
            .refreshable { await store.refreshRescue(jobID) }
            .sensoryFeedback(.success, trigger: job.status)
        } else { IVEmptyState(icon: "sos", title: "Không tìm thấy yêu cầu", detail: "Yêu cầu cứu hộ này không còn trên máy.") }
    }

    private func vanSection(_ job: RescueJob, _ van: RescueJob.Van) -> some View {
        Section {
            if let lat = van.latitude, let lon = van.longitude {
                Map(initialPosition: .automatic) {
                    Marker("\(van.name) · \(van.plateNumber)", systemImage: "truck.box.fill", coordinate: .init(latitude: lat, longitude: lon)).tint(IVColor.sos)
                    if let lat = job.latitude, let lon = job.longitude { Marker("Xe của bạn", systemImage: "car.fill", coordinate: .init(latitude: lat, longitude: lon)).tint(IVColor.primary) }
                }
                .frame(height: 220).listRowInsets(EdgeInsets())
                .accessibilityLabel("Bản đồ vị trí \(van.name) và xe của bạn")
            }
            LabeledContent("Xe cứu hộ", value: "\(van.name) · \(van.plateNumber)")
            if let eta = job.liveEtaMinutes() { LabeledContent("Dự kiến tới", value: "khoảng \(eta) phút") }
            else if job.etaMinutes != nil { Text("Vị trí xe cứu hộ đã cũ nên chưa ước tính được giờ tới. Bấm gọi để hỏi kỹ thuật viên.").font(.iv(.footnote)).foregroundStyle(IVColor.muted) }
            if let at = van.locatedAt { LabeledContent("Vị trí cập nhật", value: at.formatted(.relative(presentation: .named).locale(.vi))) } else { Text("Kỹ thuật viên chưa chia sẻ vị trí.").foregroundStyle(IVColor.muted) }
        }
    }

    private func quoteSection(_ job: RescueJob, _ quote: RescueJob.Quote) -> some View {
        Section {
            ForEach(Array(quote.lines.enumerated()), id: \.offset) { _, line in LabeledContent("\(line.title) × \(line.quantity)", value: line.totalVND.formatted(.currency(code: "VND"))) }
            LabeledContent("Tổng") { Text(quote.totalVND.formatted(.currency(code: "VND"))).font(.iv(.body, .bold)) }
            if !quote.note.isEmpty { Text(quote.note).font(.iv(.subheadline)).foregroundStyle(IVColor.muted) }
            if job.status == "quote_sent" {
                Button("Đồng ý và bắt đầu sửa") { Task { await store.attempt { try await store.decideRescueQuote(job.id, approve: true) } } }.font(.iv(.body, .bold))
                Button("Từ chối báo giá", role: .destructive) { reason = ""; asking = .rejectQuote }
            }
        } header: { Text(quote.status == "approved" ? "Báo giá bạn đã duyệt" : "Báo giá") } footer: {
            if job.status == "quote_sent" { Text("Kỹ thuật viên chỉ bắt đầu khi bạn đồng ý. Phát sinh thêm sẽ được hỏi lại.") }
        }
    }

    private func acceptanceSection(_ job: RescueJob) -> some View {
        Section {
            if let note = job.resultNote, !note.isEmpty { Text(note).font(.iv(.body)) }
            Button("Xác nhận đã xong") { Task { await store.attempt { try await store.acceptRescue(job.id, accept: true) } } }.font(.iv(.body, .bold))
            Button("Vẫn còn vấn đề") { reason = ""; asking = .reportProblem }
        } header: { Text("Kỹ thuật viên đã bàn giao") } footer: { Text("Kiểm tra xe rồi xác nhận. Ảnh sau xử lý ở mục Ảnh hiện trường.") }
    }

    private func reviewSection(_ job: RescueJob) -> some View {
        Section {
            let shown = job.reviewStars ?? stars
            HStack(spacing: 10) {
                ForEach(1...5, id: \.self) { n in
                    Button { stars = n } label: { Image(systemName: n <= shown ? "star.fill" : "star").font(.iv(.title2)).foregroundStyle(n <= shown ? IVColor.accent : IVColor.muted) }
                        .buttonStyle(.plain).allowsHitTesting(job.reviewStars == nil).accessibilityLabel("\(n) sao")
                }
            }
            .accessibilityElement(children: job.reviewStars == nil ? .contain : .ignore)
            .accessibilityLabel(job.reviewStars.map { "Bạn đã đánh giá \($0) trên 5 sao" } ?? "Chọn số sao")
            if job.reviewStars == nil {
                TextField("Nhận xét ngắn (không bắt buộc)", text: $comment, axis: .vertical).lineLimit(1...4)
                Button("Gửi đánh giá") { Task { await store.attempt { try await store.reviewRescue(job.id, stars: stars, comment: comment.trimmingCharacters(in: .whitespacesAndNewlines)) } } }
                    .font(.iv(.body, .bold)).disabled(stars == 0)
            }
        } header: { Text(job.reviewStars == nil ? "Đánh giá kỹ thuật viên" : "Đánh giá của bạn") } footer: { if job.reviewStars == nil { Text("Giúp gara cải thiện. Có thể bỏ qua.") } }
    }

    private func progress(_ job: RescueJob) -> some View {
        let reached = job.milestone
        return HStack(alignment: .top, spacing: 6) {
            ForEach(Array(RescueJob.milestones.enumerated()), id: \.offset) { index, name in
                VStack(spacing: 6) {
                    Capsule().fill(index <= reached ? IVColor.primaryFill : IVColor.border).frame(height: 6)
                    Text(name).font(.iv(.caption2, index == reached ? .bold : .regular)).foregroundStyle(index <= reached ? IVColor.ink : IVColor.muted)
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(reached < 0 ? "Chưa lên đường: \(job.statusTitle)" : "Mốc \(reached + 1) trên \(RescueJob.milestones.count), \(RescueJob.milestones[reached]): \(job.statusTitle)")
    }
}

/// One scene photo, loaded with the session; tap to see it full screen.
struct RescuePhotoView: View {
    @Environment(AppStore.self) private var store
    let jobID: UUID, photoID: UUID
    @State private var image: UIImage?
    @State private var failed = false
    @State private var enlarged = false

    var body: some View {
        Button { enlarged = true } label: {
            ZStack {
                if let image { Image(uiImage: image).resizable().scaledToFill() } else { IVColor.border.opacity(0.6); Image(systemName: failed ? "photo.badge.exclamationmark" : "photo").foregroundStyle(IVColor.muted) }
            }
            .frame(minWidth: 96, minHeight: 96).frame(height: 96).clipShape(RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain).disabled(image == nil)
        .accessibilityLabel("Ảnh hiện trường")
        .task { do { image = UIImage(data: try await store.rescuePhoto(job: jobID, photo: photoID)); failed = image == nil } catch { failed = true } }
        .fullScreenCover(isPresented: $enlarged) {
            NavigationStack {
                Group { if let image { Image(uiImage: image).resizable().scaledToFit().frame(maxWidth: .infinity, maxHeight: .infinity).background(.black) } }
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Đóng") { enlarged = false } } }
            }
        }
    }
}
