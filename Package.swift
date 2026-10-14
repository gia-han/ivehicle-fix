// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "iVehicleWorkspace",
    platforms: [
        .iOS(.v18), .macOS(.v15)
    ],
    products: [
        .library(name: "iVehicleDomain", targets: ["iVehicleDomain"]),
        .executable(name: "domain-verifier", targets: ["DomainVerifier"])
    ],
    targets: [
        // App state from the Xcode app, compiled here so `swift test` covers it.
        .target(name: "iVehicleAppCore", dependencies: ["iVehicleDomain"], path: "iVehicle/App", sources: ["AppStore.swift", "APIClient.swift"]),
        .target(name: "iVehicleDomain", path: "iVehicle/Domain"),
        .executableTarget(name: "DomainVerifier", dependencies: ["iVehicleDomain"], path: "Verification"),
        .testTarget(
            name: "iVehicleAppTests",
            dependencies: ["iVehicleAppCore"],
            path: "Tests/iVehicleAppTests"
        ),
        .testTarget(name: "iVehicleDomainTests", dependencies: ["iVehicleDomain"], path: "Tests/iVehicleDomainTests")
    ]
)
