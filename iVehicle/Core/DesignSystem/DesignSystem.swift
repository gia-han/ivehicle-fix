import SwiftUI
import UIKit
import CoreText

enum IVSpacing { static let xs: CGFloat = 6, sm: CGFloat = 10, md: CGFloat = 16, lg: CGFloat = 24, xl: CGFloat = 32 }
enum IVRadius { static let card: CGFloat = 22, control: CGFloat = 14 }

/// Vietnamese road-sign palette: warm sign-paper ground, asphalt ink, sign blue for information, sign yellow for the one action,
/// rescue red for SOS only. Every text pair checked against WCAG 2.1 (≥ 4.5:1) in both modes.
enum IVColor {
    static let primary = dynamic(0x0A4FA3, 0x82B4F2)      // text/tint
    static let primaryFill = Color(hex: 0x0A4FA3)          // fill under white text in both modes (7.9:1)
    static let accent = Color(hex: 0xF6C026)               // sign yellow, CTA fill; label uses onAccent (10.6:1)
    static let onAccent = Color(hex: 0x16181B)
    static let accentText = dynamic(0x8A5A00, 0xF6C026)
    static let sos = Color(hex: 0xC81E1E)                  // SOS fill, white label 5.7:1
    static let sosText = dynamic(0xB3261E, 0xFF8A80)
    static let success = dynamic(0x1F6B45, 0x6FCF97)
    static let background = dynamic(0xF3F0E8, 0x14171A)
    static let surface = dynamic(0xFFFFFF, 0x1C1C1E)       // matches grouped-list rows so forms and cards read as one surface
    static let ink = dynamic(0x16181B, 0xEDEAE2)
    static let muted = dynamic(0x5E5A50, 0xA39E92)         // secondary text, warm instead of system gray
    static let border = dynamic(0xD9D4C7, 0x3A3F45)
    static let asphalt = Color(hex: 0x16181B)              // fixed dark panel (quote waiting for approval)

    private static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(Color(hex: dark)) : UIColor(Color(hex: light)) })
    }
}

// The app ships in Vietnamese only, so dates follow Vietnamese formatting even on English-language phones.
extension Locale { static let vi = Locale(identifier: "vi_VN") }

/// Be Vietnam Pro (SIL OFL, Resources/Fonts): designed for Vietnamese diacritics. Sizes follow Dynamic Type.
enum IVFont {
    static func name(_ weight: Font.Weight) -> String {
        switch weight {
        case .black, .heavy, .bold: "BeVietnamPro-Bold"
        case .semibold: "BeVietnamPro-SemiBold"
        case .medium: "BeVietnamPro-Medium"
        default: "BeVietnamPro-Regular"
        }
    }
    /// iOS default sizes at the standard text size.
    static func size(_ style: Font.TextStyle) -> CGFloat {
        switch style {
        case .largeTitle: 34; case .title: 28; case .title2: 22; case .title3: 20; case .headline, .body: 17
        case .callout: 16; case .subheadline: 15; case .footnote: 13; case .caption: 12; case .caption2: 11
        @unknown default: 17
        }
    }
    /// Registers the bundled fonts for this process (no Info.plist entry needed).
    static func register() {
        for url in Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [] { CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) }
        let title = UIFont(name: name(.bold), size: 17) ?? .boldSystemFont(ofSize: 17)
        UINavigationBar.appearance().titleTextAttributes = [.font: UIFontMetrics(forTextStyle: .headline).scaledFont(for: title)]
        UINavigationBar.appearance().largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: title.withSize(32))]
        UITabBarItem.appearance().setTitleTextAttributes([.font: UIFont(name: name(.medium), size: 10) ?? .systemFont(ofSize: 10)], for: .normal)
    }
}

extension Font {
    /// App font for a text style; headline defaults to semibold like the system style.
    static func iv(_ style: Font.TextStyle, _ weight: Font.Weight? = nil) -> Font {
        .custom(IVFont.name(weight ?? (style == .headline ? .semibold : .regular)), size: IVFont.size(style), relativeTo: style)
    }
}

extension Color {
    init(hex: UInt32) { self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255) }
}

/// Neo-brutalist block: solid fill, thick ink outline and a hard offset shadow. `pressed` sinks it into its shadow.
struct IVBrutal: ViewModifier {
    var fill: Color; var radius: CGFloat; var shadow: CGFloat; var pressed: Bool
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        let depth = pressed ? 0 : shadow
        content
            .background(fill, in: shape)
            .background(IVColor.surface, in: shape) // opaque base so a translucent fill doesn't show the shadow through
            .overlay { shape.strokeBorder(IVColor.ink, lineWidth: 2) }
            .background { shape.fill(IVColor.ink).offset(x: depth, y: depth) }
            .offset(x: shadow - depth, y: shadow - depth)
    }
}
extension View {
    func ivBrutal(_ fill: Color = IVColor.surface, radius: CGFloat = IVRadius.card, shadow: CGFloat = 4, pressed: Bool = false) -> some View { modifier(IVBrutal(fill: fill, radius: radius, shadow: shadow, pressed: pressed)) }
    func ivSurface() -> some View { padding(IVSpacing.md).ivBrutal() }
}

/// The one main action on a screen.
struct IVPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.iv(.headline, .heavy)).frame(maxWidth: .infinity).padding(.vertical, 14)
            .foregroundStyle(isEnabled ? IVColor.onAccent : IVColor.muted)
            .ivBrutal(isEnabled ? IVColor.accent : IVColor.border, radius: IVRadius.control, shadow: isEnabled ? 4 : 0, pressed: configuration.isPressed)
            .animation(.snappy(duration: 0.12), value: configuration.isPressed)
    }
}
extension ButtonStyle where Self == IVPrimaryButtonStyle { static var ivPrimary: IVPrimaryButtonStyle { .init() } }

/// Small outlined chip button (e.g. "Đổi xe", "Sửa đổi").
struct IVChipButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.iv(.subheadline, .bold)).padding(.horizontal, 12).padding(.vertical, 7).foregroundStyle(IVColor.ink)
            .ivBrutal(IVColor.surface, radius: 10, shadow: 3, pressed: configuration.isPressed)
            .animation(.snappy(duration: 0.12), value: configuration.isPressed)
    }
}
extension ButtonStyle where Self == IVChipButtonStyle { static var ivChip: IVChipButtonStyle { .init() } }

/// Sinks a custom card into its shadow while pressed.
struct IVPressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.offset(x: configuration.isPressed ? 3 : 0, y: configuration.isPressed ? 3 : 0).animation(.snappy(duration: 0.12), value: configuration.isPressed) }
}
extension ButtonStyle where Self == IVPressableStyle { static var ivPressable: IVPressableStyle { .init() } }

/// Circular progress coloured by urgency.
struct IVRing: View {
    let progress: Double; let color: Color
    var body: some View {
        ZStack {
            Circle().stroke(IVColor.ink.opacity(0.12), lineWidth: 6)
            Circle().trim(from: 0, to: progress).stroke(color, style: StrokeStyle(lineWidth: 6, lineCap: .round)).rotationEffect(.degrees(-90))
        }.frame(width: 44, height: 44).accessibilityHidden(true)
    }
}

/// Floating SOS button for root screens.
struct SOSFloatingButton: View {
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "sos").font(.iv(.title3, .black)).foregroundStyle(.white).symbolEffect(.bounce, options: .repeat(.periodic(delay: 3))) // bounce, not breathe: breathe fades the label and drops contrast
                .frame(width: 64, height: 64).ivBrutal(IVColor.sos, radius: 32)
        }.buttonStyle(.ivPressable).accessibilityLabel("Gọi cứu hộ").accessibilityHint("Mở quy trình yêu cầu cứu hộ")
    }
}

struct IVSectionHeader: View {
    let title: String
    var body: some View { Text(title).font(.iv(.title3, .bold)).foregroundStyle(IVColor.ink).padding(.top, 6).accessibilityAddTraits(.isHeader) }
}

struct IVStatusBadge: View {
    let text: String; var color: Color = IVColor.primary
    var body: some View { Text(text).font(.iv(.caption, .bold)).padding(.horizontal, 10).padding(.vertical, 5).foregroundStyle(color).background(color.opacity(0.13), in: Capsule()).overlay { Capsule().strokeBorder(color, lineWidth: 1.5) }.accessibilityLabel("Trạng thái: \(text)") }
}

extension View {
    /// Grouped lists and forms sit on the app's sign-paper ground instead of system gray.
    func ivList() -> some View { scrollContentBackground(.hidden).background(IVColor.background) }
}

struct IVEmptyState: View { let icon: String; let title: String; let detail: String; var body: some View { ContentUnavailableView(title, systemImage: icon, description: Text(detail)) } }

struct RescueButton: View {
    var action: () -> Void
    var body: some View { Button(action: action) { Label("Cứu hộ ngay", systemImage: "sos").font(.iv(.headline, .heavy)).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 14).ivBrutal(IVColor.sos, radius: IVRadius.control) }.buttonStyle(.ivPressable).accessibilityHint("Mở quy trình yêu cầu cứu hộ") }
}

/// Opens this app's page in the Settings app (permissions the user turned off).
struct OpenSettingsButton: View {
    @Environment(\.openURL) private var openURL
    var body: some View { Button { if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) } } label: { Label("Mở Cài đặt", systemImage: "gear") } }
}
