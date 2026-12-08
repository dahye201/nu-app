// "Ideas or bugs? Tell the developer" in the Reminders and Themes sheets, and the one-question
// survey card shown once, on the first launch a week after install. Both need the native app
// (versions, install date), so neither appears in the browser build.
import { getAppInfo, markSurveyDone, openFeedbackMail, track, EVENT } from './analytics.js';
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

let toastTimer = null;
function showToast(text) {
  const toast = document.getElementById('infoToast');
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
}

/** "Ideas or bugs? Tell the developer" in the Reminders and Themes sheets. */
function initFeedbackLinks(info, { tap }) {
  if (!info.feedbackEmail) return; // no address set in NuConfig.swift yet
  document.querySelectorAll('.feedback-line').forEach(line => {
    line.hidden = false;
    line.querySelector('.feedback-link').addEventListener('click', async () => {
      tap();
      const { copied } = await openFeedbackMail(feedbackMailto(info));
      // No mail app: the address is on the clipboard instead (never shown on screen)
      if (copied) showToast(t('feedback.copied'));
    });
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
  initFeedbackLinks(info, deps);
  initSurvey(info, deps);
}
