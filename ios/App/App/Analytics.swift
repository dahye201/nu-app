import Foundation
import UIKit
import StoreKit
import Capacitor
import TelemetryDeck

/// Privacy-preserving usage analytics (TelemetryDeck). Every signal nu. sends goes through `send`.
///
/// Only event names and a fixed set of parameter values are sent: never entry text, emoji or
/// dates. Each event lists the parameters it may carry and the values they may take; anything
/// else is dropped here, so a wrong call site cannot leak journal content. No account or name is
/// involved (TelemetryDeck only sees its own hashed, anonymous device ID).
enum Analytics {
    enum Event: String, CaseIterable {
        case logCreated = "log.created"
        case logEdited = "log.edited"
        case logDeleted = "log.deleted"
        case reminderTapped = "reminder.tapped"
        case reminderSettingsChanged = "reminder.settingsChanged"
        case themeChanged = "theme.changed"
        case historyOpened = "history.opened"
        case paywallViewed = "paywall.viewed"
        case purchaseCompleted = "purchase.completed"
        case purchaseRestored = "purchase.restored"
        case surveyAnswered = "survey.answered"

        /// Parameter name → the values it may take. Everything else is dropped before sending.
        var allowedParameters: [String: Set<String>] {
            switch self {
            case .logCreated:
                return ["source": ["app", "notification", "widget"],
                        "todayCountBucket": ["1", "2-4", "5+"]]
            case .reminderSettingsChanged:
                return ["mode": ["random", "custom"]]
            case .themeChanged:
                return ["themeName": ["dark", "light", "cyberpunk", "neon", "deepblue", "paper", "snow", "christmas"]]
            case .paywallViewed:
                return ["trigger": ["history", "theme", "reminder", "settings"]]
            case .surveyAnswered:
                return ["question": ["usageTime"],
                        "answer": ["work", "study", "chores", "endOfDay", "other"]]
            case .logEdited, .logDeleted, .reminderTapped, .historyOpened, .purchaseCompleted, .purchaseRestored:
                return [:]
            }
        }
    }

    private static let lock = NSLock()
    private static var started = false

    /// From application(_:didFinishLaunchingWithOptions:), before anything can send a signal.
    static func start() {
        NuInstall.recordFirstLaunch()
        let appID = NuConfig.telemetryDeckAppID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !appID.isEmpty else { return } // not set up yet: nothing is sent
        TelemetryDeck.initialize(config: TelemetryDeck.Config(appID: appID))
        lock.lock(); started = true; lock.unlock()
    }

    static func send(_ event: Event, _ parameters: [String: String] = [:]) {
        if event == .logCreated { ReviewPrompt.noteLogCreated() }
        lock.lock(); let isStarted = started; lock.unlock()
        guard isStarted else { return }
        let allowed = event.allowedParameters
        let clean = parameters.filter { key, value in allowed[key]?.contains(value) == true }
        TelemetryDeck.signal(event.rawValue, parameters: clean)
    }
}

/// When nu. first ran on this device (for the one-time survey card a week after install).
/// Devices that already had nu. count from the first launch of the version that added this.
enum NuInstall {
    private static let firstLaunchKey = "nu.firstLaunchAt"   // ms since 1970
    private static let surveyDoneKey = "nu.surveyDone"

    static func recordFirstLaunch() {
        let defaults = UserDefaults.standard
        if defaults.object(forKey: firstLaunchKey) == nil {
            defaults.set(Date().timeIntervalSince1970 * 1000, forKey: firstLaunchKey)
        }
    }

    static var firstLaunchMs: Double { UserDefaults.standard.double(forKey: firstLaunchKey) }

    static var surveyDone: Bool {
        get { UserDefaults.standard.bool(forKey: surveyDoneKey) }
        set { UserDefaults.standard.set(newValue, forKey: surveyDoneKey) }
    }
}

/// Asks once for an App Store rating, when the 10th entry is written (counted from this version on).
/// If the app is not in front at that moment, the next entry asks instead.
enum ReviewPrompt {
    static let threshold = 10
    private static let countKey = "nu.logsCreated"
    private static let askedKey = "nu.reviewRequested"

    static func noteLogCreated() {
        DispatchQueue.main.async {
            let defaults = UserDefaults.standard
            guard !defaults.bool(forKey: askedKey) else { return }
            let count = defaults.integer(forKey: countKey) + 1
            defaults.set(count, forKey: countKey)
            guard count >= threshold,
                  let scene = UIApplication.shared.connectedScenes
                    .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
            else { return }
            defaults.set(true, forKey: askedKey)
            SKStoreReviewController.requestReview(in: scene)
        }
    }
}

/// JS bridge: `registerPlugin('NuAnalytics')` in src/analytics.js.
@objc(NuAnalyticsPlugin)
public class NuAnalyticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NuAnalyticsPlugin"
    public let jsName = "NuAnalytics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "track", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "markSurveyDone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openFeedbackMail", returnType: CAPPluginReturnPromise)
    ]

    /// `{ event: "log.created", params: { source: "app", ... } }`. Unknown events are ignored.
    @objc func track(_ call: CAPPluginCall) {
        guard let name = call.getString("event"), let event = Analytics.Event(rawValue: name) else {
            call.resolve(); return
        }
        var params: [String: String] = [:]
        for (key, value) in call.getObject("params") ?? [:] {
            if let text = value as? String { params[key] = text }
        }
        Analytics.send(event, params)
        call.resolve()
    }

    /// What the web app needs for the feedback email and the survey card.
    @objc func getInfo(_ call: CAPPluginCall) {
        let info = Bundle.main.infoDictionary ?? [:]
        let version = info["CFBundleShortVersionString"] as? String ?? "?"
        let build = info["CFBundleVersion"] as? String ?? "?"
        DispatchQueue.main.async {
            call.resolve([
                "appVersion": "\(version) (\(build))",
                "osVersion": "iOS \(UIDevice.current.systemVersion)",
                "feedbackEmail": NuConfig.feedbackEmail.trimmingCharacters(in: .whitespacesAndNewlines),
                "firstLaunchAt": NuInstall.firstLaunchMs,
                "surveyDone": NuInstall.surveyDone
            ])
        }
    }

    @objc func markSurveyDone(_ call: CAPPluginCall) {
        NuInstall.surveyDone = true
        call.resolve()
    }

    /// `{ url: "mailto:…" }`. Opens the Mail app. When no app can take it (Mail deleted, or the
    /// simulator), the feedback address is copied instead. Resolves `{ opened, copied }`.
    @objc func openFeedbackMail(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), url.scheme == "mailto" else {
            call.resolve(["opened": false, "copied": false]); return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in
                var copied = false
                let email = NuConfig.feedbackEmail.trimmingCharacters(in: .whitespacesAndNewlines)
                if !opened && !email.isEmpty {
                    UIPasteboard.general.string = email
                    copied = true
                }
                call.resolve(["opened": opened, "copied": copied])
            }
        }
    }
}
