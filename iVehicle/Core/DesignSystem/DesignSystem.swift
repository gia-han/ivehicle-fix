import SwiftUI

enum IVSpacing { static let xs: CGFloat = 6, sm: CGFloat = 10, md: CGFloat = 16, lg: CGFloat = 24, xl: CGFloat = 32 }
enum IVRadius { static let card: CGFloat = 22, control: CGFloat = 14 }

struct IVSurface: ViewModifier {
    func body(content: Content) -> some View { content.padding(IVSpacing.md).background(.regularMaterial, in: RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous)).overlay { RoundedRectangle(cornerRadius: IVRadius.card).stroke(.white.opacity(0.14)) } }
}
extension View { func ivSurface() -> some View { modifier(IVSurface()) } }

struct IVStatusBadge: View {
    let text: String; var color: Color = .blue
    var body: some View { Text(text).font(.caption.weight(.semibold)).padding(.horizontal, 10).padding(.vertical, 6).foregroundStyle(color).background(color.opacity(0.13), in: Capsule()).accessibilityLabel("Trạng thái: \(text)") }
}

struct IVEmptyState: View { let icon: String; let title: String; let detail: String; var body: some View { ContentUnavailableView(title, systemImage: icon, description: Text(detail)) } }

struct RescueButton: View {
    var action: () -> Void
    var body: some View { Button(action: action) { Label("Cứu hộ ngay", systemImage: "cross.case.fill").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 14) }.buttonStyle(.borderedProminent).tint(.red).accessibilityHint("Mở quy trình yêu cầu cứu hộ") }
}

