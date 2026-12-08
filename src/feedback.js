// "Send feedback" link at the bottom of the main screen, and the one-question survey card shown
// once, on the first launch a week after install. Both need the native app (versions, install
// date), so neither appears in the browser build.
import { getAppInfo, markSurveyDone, track, EVENT } from './analytics.js';
import { t } from './i18n.js';

export const SURVEY_AFTER_DAYS = 7;
export const SURVEY_ANSWERS = ['work', 'study', 'chores', 'endOfDay', 'other'];

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** True from the calendar day that is SURVEY_AFTER_DAYS after the first launch. */
export function surveyDue(firstLaunchAt, now = Date.now()) {
  if (!firstLaunchAt) return false;
  return Math.round((startOfDay(now) - startOfDay(firstLaunchAt)) / DAY_MS) >= SURVEY_AFTER_DAYS;
}

/** mailto: link with the app and iOS versions at the very bottom of the body. */
export function feedbackMailto({ feedbackEmail, appVersion, osVersion }) {
  const body = `\n\n\n—\nnu. ${appVersion}\n${osVersion}`;
  return `mailto:${encodeURIComponent(feedbackEmail)}`
    + `?subject=${encodeURIComponent(t('feedback.subject'))}&body=${encodeURIComponent(body)}`;
}

function initFeedbackLink(info, { tap }) {
  if (!info.feedbackEmail) return; // no address set in NuConfig.swift yet
  const btn = document.getElementById('feedbackBtn');
  btn.hidden = false;
  btn.addEventListener('click', () => {
    tap();
    window.location.href = feedbackMailto(info);
  });
}

function initSurvey(info, { tap }) {
  if (info.surveyDone || !surveyDue(info.firstLaunchAt)) return;
  const card = document.getElementById('surveyCard');
  const options = document.getElementById('surveyOptions');
  options.replaceChildren(...SURVEY_ANSWERS.map(answer => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'survey-option';
    btn.dataset.answer = answer;
    btn.textContent = t(`survey.${answer}`);
    btn.addEventListener('click', () => {
      tap();
      track(EVENT.surveyAnswered, { question: 'usageTime', answer });
      card.classList.add('answered');
      setTimeout(() => { card.hidden = true; }, 1400);
    });
    return btn;
  }));
  document.getElementById('surveyClose').addEventListener('click', () => {
    tap();
    card.hidden = true;
  });
  card.hidden = false;
  markSurveyDone(); // shown once: answered, closed or ignored, it does not come back
}

export async function initFeedback(deps) {
  const info = await getAppInfo();
  if (!info) return;
  initFeedbackLink(info, deps);
  initSurvey(info, deps);
}
