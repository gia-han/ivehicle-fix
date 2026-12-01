import SwiftUI

struct AIAssistantView: View {
    @Environment(AppStore.self) private var store
    /// Pre-filled question, e.g. from a repair quote.
    var initialQuestion: String?
    /// Vehicle the answers are about; defaults to the selected one.
    var vehicleID: UUID?
    private var vehicle: Vehicle? { vehicleID.flatMap { id in store.vehicles.first { $0.id == id } } ?? store.selectedVehicle }
    @State private var question = ""
    @State private var messages: [ChatMessage] = []
    @State private var thinking = false
    @FocusState private var focused: Bool
    private var cannotSend: Bool { thinking || question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    private let suggestions = ["Khi nào xe cần bảo dưỡng tiếp?", "Đèn báo dầu máy sáng phải làm sao?", "Bảo dưỡng cấp nhỏ gồm những gì, giá bao nhiêu?"]

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if messages.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Label("iVehicle AI", systemImage: "bubble.left.and.text.bubble.right.fill").font(.iv(.title3, .bold)).foregroundStyle(IVColor.primary)
                            Text(vehicle.map { "Hỏi về bảo dưỡng, chi phí hoặc đèn cảnh báo của \($0.manufacturer) \($0.model)." } ?? "Hỏi về bảo dưỡng, chi phí hoặc đèn cảnh báo.")
                            Text("AI có thể sai và không thay thế kỹ thuật viên. Gặp cảnh báo an toàn, hãy dừng xe và gọi cứu hộ.").font(.iv(.footnote)).foregroundStyle(IVColor.muted)
                        }.ivSurface()
                        ForEach(suggestions, id: \.self) { suggestion in
                            Button { send(suggestion) } label: { Label(suggestion, systemImage: "text.bubble").frame(maxWidth: .infinity, alignment: .leading) }.buttonStyle(.ivChip)
                        }
                    }
                    ForEach(messages) { message in bubble(message).id(message.id) }
                    if thinking {
                        HStack(spacing: 8) { ProgressView(); Text("iVehicle AI đang trả lời…").foregroundStyle(IVColor.muted) }.id("thinking")
                    }
                }.padding()
            }
            .onChange(of: messages.count) { withAnimation { proxy.scrollTo(messages.last?.id, anchor: .bottom) } }
            .onChange(of: thinking) { if thinking { withAnimation { proxy.scrollTo("thinking", anchor: .bottom) } } }
        }
        .background(IVColor.background)
        .safeAreaInset(edge: .bottom) {
            HStack(alignment: .bottom, spacing: 10) {
                TextField("Hỏi iVehicle AI", text: $question, axis: .vertical).lineLimit(1...5).focused($focused)
                    .padding(.horizontal, 12).padding(.vertical, 10).ivBrutal(radius: IVRadius.control, shadow: 0)
                Button { send(question) } label: { Image(systemName: "arrow.up").font(.iv(.headline, .bold)).foregroundStyle(cannotSend ? IVColor.muted : IVColor.onAccent).frame(width: 44, height: 44).ivBrutal(cannotSend ? IVColor.border : IVColor.accent, radius: 22, shadow: 0) }
                    .disabled(cannotSend).accessibilityLabel("Gửi câu hỏi")
            }.padding().background(.bar)
        }
        .navigationTitle("iVehicle AI").navigationBarTitleDisplayMode(.inline)
        .onAppear { if let initialQuestion, messages.isEmpty { question = initialQuestion; focused = true } }
    }

    private func bubble(_ message: ChatMessage) -> some View {
        let mine = message.role == .user
        // SwiftUI renders inline Markdown (**bold**) but not list markers, so turn "* " / "- " lines into bullets.
        let text = message.text.split(separator: "\n", omittingEmptySubsequences: false).map { line in
            let trimmed = line.drop { $0 == " " }
            return trimmed.hasPrefix("* ") || trimmed.hasPrefix("- ") ? "• " + trimmed.dropFirst(2) : String(line)
        }.joined(separator: "\n")
        return Text(LocalizedStringKey(text))
            .textSelection(.enabled)
            .padding(12)
            .foregroundStyle(mine ? .white : IVColor.ink)
            .ivBrutal(mine ? IVColor.primaryFill : IVColor.surface, radius: 16, shadow: mine ? 0 : 3)
            .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
            .padding(mine ? .leading : .trailing, 40)
    }

    private func send(_ text: String) {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !thinking else { return }
        messages.append(ChatMessage(role: .user, text: text)); question = ""
        let history = messages, vehicleID = vehicle?.id
        Task {
            thinking = true; defer { thinking = false }
            await store.attempt { messages.append(ChatMessage(role: .assistant, text: try await store.askAI(history, vehicleID: vehicleID))) }
        }
    }
}
