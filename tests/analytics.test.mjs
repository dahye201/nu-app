import { suite, openPage, wait, click, todayKey } from './helpers.mjs';

// Usage analytics and feedback: which signals are sent, that entry text, emoji and dates never are,
// the "Send feedback" link, and the one-time survey card a week after install.
const DAY = 24 * 60 * 60 * 1000;
const signals = p => p.evaluate(() => window.__signals);
const last = async p => (await signals(p)).at(-1);
const write = async (p, text) => {
  await p.focus('#journalInput');
  await p.keyboard.type(text);
  await p.keyboard.press('Enter');
  await wait(300);
};

export default async function run(browser, urls) {
  const t = suite('Analytics and feedback');
  const tk = todayKey();
  const SECRET = 'my secret diary line';

  t.section('signals');
  // Reminders already offered, so the "first one logged" sheet does not cover the list
  const p = await openPage(browser, urls.native, { local: { nu_reminders: { enabled: false, asked: true, mode: 'random', times: ['09:00'] } } });
  await p.$eval('.emoji-btn[data-emoji="😫"]', el => el.click());
  await write(p, SECRET);
  let s = await last(p);
  t.check('log.created: source app, bucket 1', s.event === 'log.created' && s.params.source === 'app' && s.params.todayCountBucket === '1', JSON.stringify(s));
  await write(p, 'second');
  t.check('second entry: bucket 2-4', (await last(p)).params.todayCountBucket === '2-4');
  for (const n of ['3', '4', '5']) await write(p, n);
  t.check('fifth entry: bucket 5+', (await last(p)).params.todayCountBucket === '5+');

  await p.evaluate(() => window.__openFromWidget()); await wait(300);
  await write(p, 'from widget');
  t.check('first entry after a widget tap: source widget', (await last(p)).params.source === 'widget');
  await write(p, 'after that');
  t.check('the one after: source app again', (await last(p)).params.source === 'app');

  await p.evaluate(() => document.activeElement.blur());
  const box = await p.$eval('#timeline .log-row .log-entry', el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, h: r.height }; });
  await p.touchscreen.tap(box.x + 120, box.y + box.h / 2); await wait(200);
  await p.keyboard.type(' edited'); await p.keyboard.press('Enter'); await wait(300);
  t.check('edit: log.edited', (await last(p)).event === 'log.edited');

  await p.evaluate(() => document.querySelector('#timeline .log-row .log-delete').click()); await wait(400);
  t.check('delete: log.deleted, no parameters', (await last(p)).event === 'log.deleted' && !Object.keys((await last(p)).params).length);

  await click(p, '#themeToggle'); await wait(200);
  s = await last(p);
  t.check('light/dark toggle: theme.changed with the theme name', s.event === 'theme.changed' && ['light', 'dark', 'snow', 'christmas'].includes(s.params.themeName), JSON.stringify(s));

  await click(p, '#historyBtn'); await wait(300); // free: paywall
  s = await last(p);
  t.check('History while free: paywall.viewed trigger history', s.event === 'paywall.viewed' && s.params.trigger === 'history', JSON.stringify(s));
  await click(p, '#closePaywallBtn'); await wait(200);

  const all = JSON.stringify(await signals(p));
  t.check('no entry text, emoji or date in any signal', !all.includes('secret') && !all.includes('😫') && !all.includes(tk) && !/\d{1,2}:\d{2}/.test(all), all);
  await p.close();

  t.section('notification replies');
  const r = await openPage(browser, urls.native, {
    session: { __pendingReplies: [{ id: 'r1', ts: Date.now() - 60000, text: 'replied from the lock screen' }] },
  });
  await wait(400);
  s = (await signals(r)).find(x => x.event === 'log.created');
  t.check('reply taken into the journal: log.created source notification', !!s && s.params.source === 'notification' && s.params.todayCountBucket === '1', JSON.stringify(s));
  t.check('reply text not sent', !JSON.stringify(await signals(r)).includes('lock screen'));
  await r.close();

  t.section('feedback link (Reminders and Themes sheets)');
  const REMINDERS_OFF = { nu_reminders: { enabled: false, asked: true, mode: 'random', times: ['09:00'] } };
  const line = sheet => `${sheet} .feedback-line`;
  const f = await openPage(browser, urls.native, { local: REMINDERS_OFF });
  t.check('not on the main screen', !(await f.$('.container .feedback-line')));

  await click(f, '#premiumBtn'); await wait(250);
  const themes = await f.$eval(line('#modalOverlay'), el => {
    const close = document.getElementById('closeModalBtn2').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { visible: !el.hidden && el.offsetParent !== null, align: getComputedStyle(el).textAlign, gap: Math.round(close.top - r.bottom), text: el.textContent };
  });
  t.check('Themes: shown below the swatches, left aligned', themes.visible && themes.align === 'left', JSON.stringify(themes));
  t.check('Themes: 16px above Close', themes.gap === 16, String(themes.gap));
  t.check('text: "Ideas or bugs? Tell the developer"', themes.text === 'Ideas or bugs? Tell the developer', themes.text);
  t.check('only the second part is the underlined link', await f.$eval(line('#modalOverlay') + ' .feedback-link', el => el.textContent === 'Tell the developer' && getComputedStyle(el).textDecorationLine === 'underline'));
  await click(f, line('#modalOverlay') + ' .feedback-link'); await wait(100);
  const mailto = await f.evaluate(() => window.__mailto || '');
  const body = decodeURIComponent(mailto.split('body=')[1] || '');
  t.check('opens Mail to the address', mailto.startsWith('mailto:hi%40example.com?subject='), mailto);
  t.check('app and iOS versions at the bottom of the body', body.trimEnd().endsWith('nu. 1.3 (7)\niOS 26.1'), JSON.stringify(body));
  t.check('Mail opened: no toast', await f.$eval('#infoToast', el => !el.classList.contains('visible')));
  await click(f, '#closeModalBtn2'); await wait(200);

  await click(f, '#remindBtn'); await wait(250);
  const rem = await f.$eval(line('#remindOverlay'), el => ({
    visible: !el.hidden && el.offsetParent !== null,
    align: getComputedStyle(el).textAlign,
    afterHints: el.getBoundingClientRect().top >= document.getElementById('remindHint').getBoundingClientRect().bottom,
    usable: !el.closest('.rm-disabled'),
  }));
  t.check('Reminders: shown under the hints, left aligned', rem.visible && rem.align === 'left' && rem.afterHints, JSON.stringify(rem));
  t.check('Reminders off: still tappable (not dimmed with the settings)', rem.usable);
  await f.evaluate(() => { window.__mailto = null; });
  await click(f, line('#remindOverlay') + ' .feedback-link'); await wait(100);
  t.check('Reminders link opens Mail too', (await f.evaluate(() => window.__mailto || '')).startsWith('mailto:'));
  await f.close();

  const nomail = await openPage(browser, urls.native, { local: { ...REMINDERS_OFF, __mockMailApp: '0' } });
  await click(nomail, '#premiumBtn'); await wait(250);
  await click(nomail, line('#modalOverlay') + ' .feedback-link'); await wait(100);
  t.check('no mail app: "Email address copied" toast', await nomail.$eval('#infoToast', el => el.classList.contains('visible') && el.textContent === 'Email address copied'));
  t.check('the address is never shown on screen', !(await nomail.evaluate(() => document.body.innerText.includes('@'))));
  await wait(2500);
  t.check('toast goes away', await nomail.$eval('#infoToast', el => !el.classList.contains('visible')));
  await nomail.close();

  const nf = await openPage(browser, urls.native, { local: { __mockFeedbackEmail: '' } });
  t.check('hidden when no address is set', await nf.$$eval('.feedback-line', els => els.length === 2 && els.every(el => el.hidden)));
  await nf.close();
  const web = await openPage(browser, urls.web);
  t.check('hidden in the browser build', await web.$$eval('.feedback-line', els => els.every(el => el.hidden)));
  t.check('no survey in the browser build', await web.$eval('#surveyCard', el => el.hidden));
  await web.close();

  t.section('survey card');
  const early = await openPage(browser, urls.native, { local: { __mockFirstLaunch: String(Date.now() - 3 * DAY) } });
  t.check('not shown 3 days after install', await early.$eval('#surveyCard', el => el.hidden));
  await early.close();

  const due = await openPage(browser, urls.native, { local: { __mockFirstLaunch: String(Date.now() - 7 * DAY) } });
  t.check('shown 7 days after install', await due.$eval('#surveyCard', el => !el.hidden));
  t.check('five answers', (await due.$$('#surveyOptions .survey-option')).length === 5);
  t.check('marked as shown right away', await due.evaluate(() => sessionStorage.getItem('__surveyDone') === '1'));
  t.check('input keeps focus (card does not block writing)', await due.evaluate(() => {
    document.getElementById('journalInput').focus();
    return document.activeElement.id === 'journalInput';
  }));
  await due.$eval('#surveyOptions .survey-option[data-answer="chores"]', el => el.click()); await wait(100);
  s = await last(due);
  t.check('answer: survey.answered with the answer key', s.event === 'survey.answered' && s.params.question === 'usageTime' && s.params.answer === 'chores', JSON.stringify(s));
  t.check('thanks shown, then the card goes away', await due.$eval('#surveyCard', el => el.classList.contains('answered')));
  await wait(1600);
  t.check('card hidden after thanks', await due.$eval('#surveyCard', el => el.hidden));
  await due.reload(); await wait(600);
  t.check('not shown again', await due.$eval('#surveyCard', el => el.hidden));
  await due.close();

  const closed = await openPage(browser, urls.native, { local: { __mockFirstLaunch: String(Date.now() - 9 * DAY) } });
  await click(closed, '#surveyClose'); await wait(100);
  t.check('close: hidden, nothing sent', await closed.$eval('#surveyCard', el => el.hidden) && !(await signals(closed)).some(x => x.event === 'survey.answered'));
  await closed.reload(); await wait(600);
  t.check('closed: not shown again', await closed.$eval('#surveyCard', el => el.hidden));
  await closed.close();

  const ko = await openPage(browser, urls.native, { language: 'ko-KR', local: { __mockFirstLaunch: String(Date.now() - 8 * DAY) } });
  t.check('Korean question', await ko.$eval('#surveyQuestion', el => el.textContent) === 'nu.를 주로 언제 쓰세요?');
  t.check('Korean answers', (await ko.$$eval('#surveyOptions .survey-option', els => els.map(e => e.textContent))).join('/') === '일하는 중/공부 중/집안일/하루 정리할 때/기타');
  t.check('Korean feedback line', await ko.$eval('#modalOverlay .feedback-line', el => el.textContent) === '아이디어나 불편한 점 있어요? 개발자에게 알려주기');
  await ko.close();

  return t.failures;
}
