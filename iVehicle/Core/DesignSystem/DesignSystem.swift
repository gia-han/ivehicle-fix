import SwiftUI
import UIKit

enum IVSpacing { static let xs: CGFloat = 6, sm: CGFloat = 10, md: CGFloat = 16, lg: CGFloat = 24, xl: CGFloat = 32 }
enum IVRadius { static let card: CGFloat = 22, control: CGFloat = 14 }

/// Blue = trust, orange = action, red = SOS only, green = success. Pairs checked against WCAG 2.1 (≥ 4.5:1 for text).
enum IVColor {
    static let primary = dynamic(0x1D4ED8, 0x60A5FA)      // text/tint
    static let primaryFill = Color(hex: 0x1D4ED8)          // fill under white text in both modes (6.7:1)
    static let accent = Color(hex: 0xF97316)               // CTA fill; label uses onAccent (white would be 2.8:1)
    static let onAccent = Color(hex: 0x0F172A)
    static let accentText = dynamic(0xC2410C, 0xFB923C)
    static let sos = Color(hex: 0xDC2626)                  // SOS fill, white label 4.8:1
    static let sosText = dynamic(0xDC2626, 0xF87171)
    static let success = dynamic(0x15803D, 0x4ADE80)
    static let background = dynamic(0xF8FAFC, 0x020617)
    static let surface = dynamic(0xFFFFFF, 0x0F172A)
    static let ink = dynamic(0x0F172A, 0xF1F5F9)
    static let border = dynamic(0xE2E8F0, 0x334155)

    private static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(Color(hex: dark)) : UIColor(Color(hex: light)) })
    }
}

// The app ships in Vietnamese only, so dates follow Vietnamese formatting even on English-language phones.
extension Locale { static let vi = Locale(identifier: "vi_VN") }

extension Color {
    init(hex: UInt32) { self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255) }
}

struct IVSurface: ViewModifier {
    func body(content: Content) -> some View { content.padding(IVSpacing.md).background(IVColor.surface, in: RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous)).overlay { RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous).stroke(IVColor.border) } }
}
extension View { func ivSurface() -> some View { modifier(IVSurface()) } }

/// The one main action on a screen.
struct IVPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).frame(maxWidth: .infinity).padding(.vertical, 14)
            .foregroundStyle(IVColor.onAccent)
            .background(IVColor.accent.opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4), in: RoundedRectangle(cornerRadius: IVRadius.control, style: .continuous))
    }
}
extension ButtonStyle where Self == IVPrimaryButtonStyle { static var ivPrimary: IVPrimaryButtonStyle { .init() } }

struct IVSectionHeader: View {
    let title: String
    var body: some View { Label { Text(title.uppercased()).font(.footnote.weight(.bold)).tracking(0.6) } icon: { RoundedRectangle(cornerRadius: 2).frame(width: 8, height: 8) }.foregroundStyle(IVColor.ink).accessibilityAddTraits(.isHeader) }
}

struct IVStatusBadge: View {
    let text: String; var color: Color = IVColor.primary
    var body: some View { Text(text).font(.caption.weight(.semibold)).padding(.horizontal, 10).padding(.vertical, 6).foregroundStyle(color).background(color.opacity(0.13), in: Capsule()).accessibilityLabel("Trạng thái: \(text)") }
}

struct IVEmptyState: View { let icon: String; let title: String; let detail: String; var body: some View { ContentUnavailableView(title, systemImage: icon, description: Text(detail)) } }

struct RescueButton: View {
    var action: () -> Void
    var body: some View { Button(action: action) { Label("Cứu hộ ngay", systemImage: "cross.case.fill").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 14) }.buttonStyle(.borderedProminent).tint(IVColor.sos).accessibilityHint("Mở quy trình yêu cầu cứu hộ") }
}
