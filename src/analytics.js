// Usage analytics, sent natively through TelemetryDeck (ios/App/App/Analytics.swift).
//
// Only an event name and a few fixed values (counts as buckets, a mode, a theme name…) ever leave
// the device: never entry text, emoji or dates. The native side drops any parameter or value it
// does not list for that event, so a mistake here cannot leak journal content either.
// Nothing is sent in the browser build or when the TelemetryDeck App ID is not set.
import { Capacitor, registerPlugin } from '@capacitor/core';

const NuAnalytics = registerPlugin('NuAnalytics');
const native = Capacitor.isNativePlatform();

export const EVENT = Object.freeze({
  logCreated: 'log.created',
  logEdited: 'log.edited',
  logDeleted: 'log.deleted',
  reminderSettingsChanged: 'reminder.settingsChanged',
  themeChanged: 'theme.changed',
  historyOpened: 'history.opened',
  paywallViewed: 'paywall.viewed',
  purchaseCompleted: 'purchase.completed',
  purchaseRestored: 'purchase.restored',
  surveyAnswered: 'survey.answered',
  // reminder.tapped is sent natively (NuReminders.swift), when a notification opens the app
});

/** Today's entry count after a new one, as a bucket: '1' | '2-4' | '5+'. */
export function countBucket(n) {
  if (n >= 5) return '5+';
  if (n >= 2) return '2-4';
  return '1';
}

/** Paywall source in app.js → the `trigger` value analytics uses. */
export function paywallTrigger(source) {
  return { older_entries: 'history', history: 'history', themes: 'theme', reminders: 'reminder' }[source] || 'settings';
}

export function track(event, params = {}) {
  if (!native) return;
  const clean = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') clean[key] = value;
  }
  NuAnalytics.track({ event, params: clean }).catch(() => {});
}

/** { appVersion, osVersion, feedbackEmail, firstLaunchAt, surveyDone }, or null in the browser. */
export async function getAppInfo() {
  if (!native) return null;
  try {
    return await NuAnalytics.getInfo();
  } catch {
    return null;
  }
}

/** Opens Mail with `url` (mailto:). { opened, copied }: copied = no mail app, address on the clipboard. */
export async function openFeedbackMail(url) {
  if (!native) return { opened: false, copied: false };
  try {
    return await NuAnalytics.openFeedbackMail({ url });
  } catch {
    return { opened: false, copied: false };
  }
}

export function markSurveyDone() {
  if (!native) return;
  NuAnalytics.markSurveyDone().catch(() => {});
}
