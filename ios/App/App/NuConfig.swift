import Foundation

/// Values to fill in by hand. Neither is a secret: both ship inside the app.
enum NuConfig {
    /// TelemetryDeck App ID (TelemetryDeck dashboard → the app → App ID). Empty: no analytics are sent.
    static let telemetryDeckAppID = "EEA37A30-ACFD-4B9D-B341-36386CF8607A"

    /// Where "Send feedback" emails go. Empty: the feedback link is hidden.
    static let feedbackEmail = "nuuuudh@gmail.com"
}
