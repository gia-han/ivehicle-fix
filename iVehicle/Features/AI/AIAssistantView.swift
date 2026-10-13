import SwiftUI

struct AIAssistantView: View {
    @Environment(AppStore.self) private var store; @State private var question = ""; @State private var messages: [String] = []
    var body: some View { VStack { ScrollView { LazyVStack(alignment: .leading, spacing: 12) { if messages.isEmpty { ContentUnavailableView("Trợ lý phương tiện", systemImage: "sparkles", description: Text("Hỏi về bảo dưỡng, chi phí hoặc đèn cảnh báo. AI không thay thế kỹ thuật viên.")) }; ForEach(Array(messages.enumerated()), id: \.offset) { index, message in Text(message).padding().background(index.isMultiple(of: 2) ? IVColor.primary.opacity(0.13) : Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 16)).frame(maxWidth: .infinity, alignment: index.isMultiple(of: 2) ? .trailing : .leading) } }.padding() }; HStack { TextField("Hỏi iVehicle AI", text: $question, axis: .vertical).textFieldStyle(.roundedBorder); Button { send() } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }.disabled(question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }.padding().background(.bar) }.navigationTitle("iVehicle AI") }
    private func send() { let q = question; messages.append(q); let vehicle = store.selectedVehicle.map { "\($0.manufacturer) \($0.model), ODO \($0.odometer.formatted()) km" } ?? "xe hiện tại"; messages.append("Đây là phản hồi demo dựa trên \(vehicle). Triệu chứng có thể do nhiều nguyên nhân; hãy đặt lịch kiểm tra trước khi sửa chữa hoặc tiếp tục vận hành nếu có cảnh báo an toàn."); question = "" }
}

