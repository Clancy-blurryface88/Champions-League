// Handler (mounted via POST /api/football?source=goal-webhook — Hobby plan caps
// us at 12 functions) — receives GOAL API webhooks and sends OneSignal pushes:
//   goal.scored    → "⚽ גול! …" + how many players currently hold the exact score
//   score.changed  → correction push (goal ruled out by VAR) with the new count
//   match.finished → once the night's last CL match ends, a personal summary to
//                    each participant — their points tonight, places moved, and
//                    where they stand — delivered at 00:20 Israel time; opens
//                    that night's replay (/Replay?date=).
// Goal pushes go to every subscriber; the night summary is per user (_personal.js). Each push carries
// an idempotency key, so GOAL's retries (and two matches finishing together)
// never send the same push twice.
import crypto from 'crypto';
import { waitUntil } from '@vercel/functions';
import { TEAM_BY_GOAL_ID } from '../src/data/goalTeamIds.js';
import { calculateScore } from '../src/utils/scoring.js';
import { participants, latestPredictions, sendPersonal } from './_personal.js';
import { personalForGoal, personalForFinish } from './_personalGoal.js';
import { splitByPrefs, broadcastFilters, liveMinute } from './_prefs.js';

const GOAL_BASE = 'https://api.goal-api.com/v1';
const CL_LEAGUE = 'cmr77dw3900f5rx06j05wgzv4';
export const ONESIGNAL_APP_ID ='9c8b733e-9d73-41bb-b092-ae462aa5cdb1';
const SITE = 'https://champions-league-2026.vercel.app';

const norm = (s) => (s || '').trim().toLowerCase();

export async function goal(path) {
  const r = await fetch(`${GOAL_BASE}${path}`, { headers: { Authorization: `Bearer ${process.env.GOAL_API_KEY}` } });
  const j = await r.json();
  if (!j.success) throw new Error(`GOAL ${path}: ${j.error || j.message || r.status}`);
  return j.data;
}

export async function supa(path) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_SERVICE_KEY;
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`Supabase ${path}: ${r.status}`);
  return r.json();
}

// Our DB match for a GOAL fixture (same two teams, kickoff within ±6h), with
// a flag telling whether our team_a is GOAL's away side.
export async function findOurMatch(fx) {
  const home = TEAM_BY_GOAL_ID[fx.homeTeamId];
  const away = TEAM_BY_GOAL_ID[fx.awayTeamId];
  if (!home || !away) return null;
  const t = new Date(fx.kickoffUtc).getTime();
  const from = new Date(t - 6 * 3600e3).toISOString();
  const to = new Date(t + 6 * 3600e3).toISOString();
  const rows = await supa(`matches?select=id,team_a,team_b&match_date=gte.${from}&match_date=lte.${to}`);
  for (const m of rows) {
    if (norm(m.team_a) === norm(home) && norm(m.team_b) === norm(away)) return { match: m, swapped: false };
    if (norm(m.team_a) === norm(away) && norm(m.team_b) === norm(home)) return { match: m, swapped: true };
  }
  return null;
}

// user_ids whose prediction for our match is exactly this score.
async function exactHitters(our, homeScore, awayScore) {
  const preds = await supa(`predictions?select=user_id,predicted_score_a,predicted_score_b&match_id=eq.${our.match.id}`);
  const [a, b] = our.swapped ? [awayScore, homeScore] : [homeScore, awayScore];
  return preds.filter((p) => p.predicted_score_a === a && p.predicted_score_b === b).map((p) => p.user_id);
}

async function countExact(our, homeScore, awayScore) {
  return (await exactHitters(our, homeScore, awayScore)).length;
}

// `hour`:00 Israel time, `days` days after the Israel date of d.
export function ilAt(d, days, hour) {
  const TZ = 'Asia/Jerusalem';
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d.getTime() + days * 864e5));
  const guess = new Date(`${ymd}T${String(hour).padStart(2, '0')}:00:00Z`);
  const shown = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(guess));
  return new Date(guess.getTime() - ((shown - hour + 24) % 24) * 3600e3);
}

// Round-summary push: when tonight was the round's last night, everyone gets
// "your round summary is ready" at 10:00 the next morning; the tap opens the
// cinematic summary (?open=summary). The wording is the one saved in the admin
// panel (app_settings.round_summary_push) — none saved → nothing is sent.
async function roundSummaryPush(rows, lastKickoff, mode) {
  const roundId = rows[0]?.round_id;
  if (!roundId) return { skipped: 'no round' };
  const all = await supa(`matches?select=match_date&round_id=eq.${roundId}`);
  const last = Math.max(...all.map((m) => new Date(m.match_date).getTime()));
  if (last > lastKickoff.getTime() + 60e3) return { skipped: 'round not over' };
  return sendRoundSummary(roundId, mode, mode === 'test' ? undefined : ilAt(lastKickoff, 1, 10));
}

// The round-summary push itself. Both senders (match.finished webhook and the
// 10:00 reminders check) share one key per round, so the round gets it once.
export async function sendRoundSummary(roundId, mode, sendAfter) {
  const [cfg] = await supa('app_settings?select=round_summary_push&limit=1');
  const t = cfg?.round_summary_push;
  if (!t?.heading || !t?.body) return { skipped: 'no wording saved' };
  return push({
    heading: t.heading, body: t.body, url: `${SITE}/?open=summary&round=${roundId}`,
    key: `round-summary:${roundId}`, mode, sendAfter, pref: 'summary',
  });
}

// Deterministic UUID from a string — OneSignal's idempotency_key must be a UUID.
function uuidFrom(str) {
  const h = crypto.createHash('sha1').update(str).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// mode: 'live' → every subscriber · 'test' → only devices marked as Test
// Users in OneSignal (never deduped, so a test can be re-sent) · 'dry' →
// build the payload, send nothing. sendAfter (Date) schedules delivery.
// externalIds (Supabase user ids) → only those users' devices, instead of a
// segment (needs OneSignal.login to have linked them). onesignalIds → those
// OneSignal users' devices (works for unlinked users too).
// pref = which bell-menu toggle this push belongs to ('goal', 'night', ...; none =
// always sent, like the reminders), minute = the match minute for live pushes.
// Personal sends drop users who turned it off; a broadcast gets OneSignal tag
// filters only when somebody turned it off, and falls back to the whole segment
// if that filtered send fails (_prefs.js: when in doubt, send).
export async function push({ heading, body, url, key, mode = 'live', sendAfter, externalIds, onesignalIds, pref, minute }) {
  if (pref && externalIds?.length && mode !== 'test') {
    const { keep } = await splitByPrefs(externalIds.map((userId) => ({ userId })), pref, minute);
    if (!keep.length) return { skipped: `turned off (${pref})` };
    externalIds = keep.map((m) => m.userId);
  }
  const filters = pref && mode !== 'test' && !externalIds?.length && !onesignalIds?.length
    ? await broadcastFilters(pref, minute) : null;
  // Every real send gets a push_log row; its id rides in the link (?pn=) so the
  // app can record who opened it (push_opens) for the admin report.
  const logId = crypto.randomUUID();
  if (mode !== 'dry' && url) url = `${url}${url.includes('?') ? '&' : '?'}pn=${logId}`;
  const idem = uuidFrom(mode === 'test' ? `test:${key}:${Date.now()}` : key);
  const payload = {
    app_id: ONESIGNAL_APP_ID,
    target_channel: 'push',
    ...(externalIds?.length
      ? { include_aliases: { external_id: externalIds } }
      : onesignalIds?.length
        ? { include_aliases: { onesignal_id: onesignalIds } }
        : filters
          ? { filters }
          : { included_segments: [mode === 'test' ? 'Test Users' : 'Total Subscriptions'] }),
    headings: { en: heading, he: heading },
    contents: { en: body, he: body },
    url,
    idempotency_key: idem,
    // Own topic per push: web push replaces a shown notification that shares
    // a topic, so without this a goal push wiped out the reminder above it.
    web_push_topic: uuidFrom(`topic:${key}:${mode === 'test' ? Date.now() : ''}`),
    // A transparent image instead of OneSignal's default icon: the system already shows the
    // app's icon, so the default one made a second, identical icon beside the text (4.11).
    chrome_web_icon: `${SITE}/champions/push-blank.png`,
    firefox_icon: `${SITE}/champions/push-blank.png`,
  };
  if (sendAfter && sendAfter > new Date()) payload.send_after = sendAfter.toISOString();
  if (mode === 'dry') return { dryRun: true, payload };
  const send = async (p) => {
    const r = await fetch('https://api.onesignal.com/notifications?c=push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Key ${process.env.ONESIGNAL_REST_API_KEY}` },
      body: JSON.stringify(p),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  let res = await send(payload);
  if (filters && (res.status !== 200 || !res.body?.id)) {
    // the filtered broadcast failed or reached nobody: send it to everyone instead
    console.error('[push] filtered send failed — sending to the whole segment', res.status, JSON.stringify(res.body?.errors || ''));
    const { filters: _f, ...plain } = payload;
    res = await send({ ...plain, included_segments: ['Total Subscriptions'], idempotency_key: uuidFrom(`${key}:unfiltered`) });
    res.fallback = true;
  } else if (filters) res.filtered = pref;
  await logPush({ logId, idem, key, heading, body, url, mode, sendAfter, externalIds, onesignalIds, res });
  return res;
}

// One push_log row per send. A retry with the same key (same idem) is ignored, so
// the row of the first send — the one whose ?pn= OneSignal actually delivers — stays.
// Never lets logging stop a push.
async function logPush({ logId, idem, key, heading, body, url, mode, sendAfter, externalIds, onesignalIds, res }) {
  try {
    const errs = res.body?.errors;
    const row = {
      id: logId, idem, key, heading, body, url, mode,
      user_id: externalIds?.length === 1 ? externalIds[0] : null,
      audience: externalIds?.length ? 'user' : onesignalIds?.length ? 'onesignal' : mode === 'test' ? 'test' : 'all',
      onesignal_id: res.body?.id || null,
      recipients: typeof res.body?.recipients === 'number' ? res.body.recipients : null,
      // no id from OneSignal = nobody matched (e.g. the user never linked a device)
      error: res.status !== 200 ? `HTTP ${res.status}` : !res.body?.id ? (errs?.invalid_aliases ? 'not linked' : JSON.stringify(errs || 'no recipients').slice(0, 200)) : null,
      send_after: sendAfter && sendAfter > new Date() ? sendAfter.toISOString() : null,
    };
    const base = process.env.VITE_SUPABASE_URL;
    const k = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_SERVICE_KEY;
    await fetch(`${base}/rest/v1/push_log?on_conflict=idem`, {
      method: 'POST',
      headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(row),
    });
  } catch (e) {
    console.error('[push-log]', e.message);
  }
}

// GOAL sometimes delivers the same goal.scored twice ~30s apart (seen live:
// Feyenoord 1-1 at 17:07:00 and 17:07:30), and the idempotency key can differ
// between the two because the scorer/minute lookup may not be ready the first
// time. So before a goal push, look at this match's newest push from the last
// 10 minutes: if it already announced this exact score, skip. A VAR "goal
// ruled out" push in between makes the newest one different, so a re-scored
// goal at the same score still goes out. If OneSignal can't be read, send.
async function alreadyAnnounced(home, away, scoreText) {
  try {
    const r = await fetch(`https://api.onesignal.com/notifications?app_id=${ONESIGNAL_APP_ID}&limit=20&kind=1`, {
      headers: { Authorization: `Key ${process.env.ONESIGNAL_REST_API_KEY}` },
    });
    if (!r.ok) return false;
    const { notifications = [] } = await r.json();
    const since = Date.now() / 1000 - 600;
    const forMatch = notifications
      .filter((n) => (n.queued_at || 0) >= since)
      .map((n) => ({ at: n.queued_at, h: n.headings?.he || n.headings?.en || '' }))
      .filter((n) => n.h.includes(home) && n.h.includes(away))
      .sort((a, b) => b.at - a.at);
    const newest = forMatch[0];
    return !!newest && newest.h.startsWith('⚽') && newest.h.includes(scoreText);
  } catch {
    return false;
  }
}

// GOAL's short display names ("Lille", "Atl. Madrid") — our DB names carry typos.
const teamLabel = (fx, side) => (side === 'home' ? fx.homeTeamName : fx.awayTeamName).trim();

// cta=false (goal ruled out): the line without the "go to the live table" call
function hitsLine(n, cta = true) {
  if (n === 0) return `😱 אף אחד לא פוגע כרגע בתוצאה המדויקת${cta ? ' — כנסו לטבלת הלייב 👉' : ''}`;
  if (n === 1) return `🎯 משתתף אחד פוגע כרגע בתוצאה המדויקת${cta ? ' — כנסו לגלות מי בטבלת הלייב 👉' : ''}`;
  return `🎯 ${n} משתתפים פוגעים כרגע בתוצאה המדויקת${cta ? ' — כנסו לגלות מי בטבלת הלייב 👉' : ''}`;
}

async function onGoal(fixtureId, data, mode, sendAfter) {
  const fx = await goal(`/fixtures/${fixtureId}`);
  // The payload's score wins when present — the fixture row can lag a few seconds.
  const hs = Number(data?.homeScore ?? data?.score?.home ?? fx.homeTeamScore);
  const as = Number(data?.awayScore ?? data?.score?.away ?? fx.awayTeamScore);
  const our = await findOurMatch(fx);
  if (!our) return { skipped: 'match not in our DB' };
  const hits = await countExact(our, hs, as);
  // Only goals that touch someone's exact score are worth a push: the new score
  // is someone's prediction, or the score before this goal was (the goal broke it).
  const events = await goal(`/fixtures/${fixtureId}/events`).catch(() => []);
  const goals = events.filter((e) => e.type === 'GOAL');
  const thisIdx = goals.map((e) => e.score?.replace(/\s/g, '')).lastIndexOf(`${hs}-${as}`);
  const before = (thisIdx > 0 ? goals[thisIdx - 1].score?.replace(/\s/g, '') : null)
    || (hs + as === 1 ? '0-0' : null);
  const broke = before ? await countExact(our, ...before.split('-').map(Number)) : 0;
  const touches = hits > 0 || broke > 0;
  // Personal messages (first place, overtaken, hit, broken hit) replace the regular
  // push for whoever they concern — one message per person per goal.
  let scorer = data?.scorer || data?.player || null;
  let minute = data?.minute || data?.time || null;
  if (!scorer) {
    const last = goals.filter((e) => e.score?.replace(/\s/g, '') === `${hs}-${as}`).pop();
    if (last) { scorer = last.homeScorer || last.awayScorer; minute = last.time; }
  }

  const scorerTeam = before && Number(before.split('-')[0]) < hs ? teamLabel(fx, 'home') : teamLabel(fx, 'away');
  // the match and the scorer, for the personal messages
  const game = { match: `${teamLabel(fx, 'home')} ${hs}-${as} ${teamLabel(fx, 'away')}`, scorer: scorer ? `⚽ ${scorer}${minute ? ` ${minute}'` : ''}` : '' };
  const mine = before
    ? await personalForGoal(fx, our, before.split('-').map(Number), [hs, as], scorerTeam, game).catch((e) => { console.error('[personal-goal]', e.message); return null; })
    : null;
  if (!touches && !mine?.personal.length) return { skipped: 'the goal touches nobody' };

  if (mode === 'live' && await alreadyAnnounced(teamLabel(fx, 'home'), teamLabel(fx, 'away'), ` ${hs}-${as} `)) {
    return { skipped: 'duplicate — this score was already announced' };
  }
  // GOAL re-sends goals after the whistle, sometimes with a corrected minute (3.11:
  // Raphinha 65' announced at 23:25, again as 64' at 23:57), so the minute key misses it.
  if (fx.matchStatus === 'FINISHED') return { skipped: 'match already finished — a repeat, not a live goal' };
  // This score was announced and no VAR call has cancelled it since: a repeat. A goal
  // re-scored at the same score after a cancellation still goes out.
  if (mode === 'live') {
    // goal: is the broadcast, pgoal: the personal messages (a goal that only broke a hit has no broadcast)
    const sent = await supa(`push_log?select=key&or=(key.like.*goal:${fixtureId}:${hs}-${as}:*,key.like.fix:${fixtureId}:*)&order=created_at.desc&limit=1`).catch(() => []);
    if (sent[0]?.key?.includes('goal:')) return { skipped: 'duplicate — this score was already announced (push_log)' };
  }

  const heading = `⚽ גול! ${teamLabel(fx, 'home')} ${hs}-${as} ${teamLabel(fx, 'away')}${scorer ? ` (${scorer}${minute ? ` ${minute}'` : ''})` : ''}`;
  // Minute in the key: a goal ruled out by VAR and then re-scored at the same
  // score is a new goal and must not be deduped against the cancelled one.
  const key = `goal:${fixtureId}:${hs}-${as}:${minute || ''}`;
  const url = `${SITE}/?open=live`;
  const out = {};
  const min = liveMinute(minute);
  // whoever turned their personal kind off goes back to the regular goal push below
  let kept = 0, dropped = [];
  if (mine?.personal.length) {
    out.personal = await sendPersonal(mine.personal, { url, key: `p${key}`, mode, sendAfter, minute: min });
    kept = out.personal.count;
    dropped = out.personal.dropped || [];
  }
  // A goal that only broke a hit (nobody hits the new score): the ones it
  // concerns got their personal message — no broadcast to everyone else
  // (the user's rule, 2026-11-03: Villarreal 0-3 PSG went to all with "nobody hits").
  if (touches && hits === 0 && mine?.personal.length) out.general = { skipped: 'broke a hit, nobody hits now — personal messages only' };
  else if (touches) {
    // nobody got a personal one → the usual broadcast (reaches unlinked devices too);
    // otherwise only the rest of the participants
    const rest = [...(mine?.rest || []), ...dropped];
    out.general = !kept
      ? await push({ heading, body: hitsLine(hits), url, key, mode, sendAfter, pref: 'goal', minute: min })
      : rest.length && mode !== 'test'
        ? await push({ heading, body: hitsLine(hits), url, key, mode, sendAfter, externalIds: rest, pref: 'goal', minute: min })
        : { skipped: mode === 'test' ? 'test: personal messages only' : 'everyone got a personal message' };
  }
  return out;
}

// score.changed = the score moved WITHOUT going up — in practice a goal ruled
// out (VAR). Tells everyone the corrected score and who's hitting it now.
async function onScoreChanged(fixtureId, data, mode, sendAfter) {
  const fx = await goal(`/fixtures/${fixtureId}`);
  const hs = Number(data?.homeScore ?? data?.score?.home ?? fx.homeTeamScore);
  const as = Number(data?.awayScore ?? data?.score?.away ?? fx.awayTeamScore);
  // GOAL also fires score.changed at kickoff (SCHEDULED → LIVE, 0-0 → 0-0) —
  // that sent a false "goal ruled out" push for Shakhtar–AEK. Only a real
  // drop in the score is a cancelled goal: the payload must carry the previous
  // score and it must have had more goals on one side.
  const prev = data?.previousScore;
  if (!prev || prev.home == null || prev.away == null) return { skipped: 'no previous score — not a cancellation' };
  const ph = Number(prev.home), pa = Number(prev.away);
  if (!(ph > hs || pa > as) || ph < hs || pa < as) return { skipped: `score did not drop (${ph}-${pa} → ${hs}-${as})` };
  // GOAL re-sent the same cancellation after the final whistle (Galatasaray–
  // Stuttgart 2-1 → 2-0: once at 21:23, again at 21:55) — a finished match
  // gets no VAR push, and one cancellation is announced once (see the key below).
  if (fx.matchStatus === 'FINISHED') return { skipped: 'match already finished — a repeat, not a live VAR call' };

  // GOAL can blip the score down for a moment while it rebuilds a match's
  // data (Aston Villa–Fenerbahçe 2-0: both goals re-written at once, a false
  // "goal ruled out" went out). So on a live webhook, wait 45s and re-check:
  // the score must still be below the previous one, and the cut goal must be
  // gone from the events (or marked as cancelled).
  if (mode === 'live') {
    await new Promise((r) => setTimeout(r, 45e3));
    const again = await goal(`/fixtures/${fixtureId}`);
    const nh = Number(again.homeTeamScore), na = Number(again.awayTeamScore);
    if (nh >= ph && na >= pa) return { skipped: `score back to ${nh}-${na} after 45s — data blip, not VAR` };
    const events = await goal(`/fixtures/${fixtureId}/events`).catch(() => []);
    const stillThere = events.some((e) => e.type === 'GOAL'
      && e.score?.replace(/\s/g, '') === `${ph}-${pa}`
      && !/var|cancel|disallow/i.test(e.info || ''));
    if (stillThere) return { skipped: `goal ${ph}-${pa} still in the events after 45s — not VAR` };
  }

  const our = await findOurMatch(fx);
  if (!our) return { skipped: 'match not in our DB' };
  const hits = await countExact(our, hs, as);
  // Only when it touches someone's exact score: the cut goal had given someone a
  // hit, or the corrected score is someone's prediction again.
  const announced = (await countExact(our, ph, pa)) > 0 || hits > 0;
  if (!announced) return { skipped: 'the cancelled goal touches nobody\'s exact score' };
  const heading = `🖥️❌ השער נפסל — ${teamLabel(fx, 'home')} ${hs}-${as} ${teamLabel(fx, 'away')}`;
  return push({ heading, body: hitsLine(hits, false), url: `${SITE}/?open=live`, key: `fix:${fixtureId}:${ph}-${pa}>${hs}-${as}`, mode, sendAfter, pref: 'var', minute: liveMinute(data?.minute ?? data?.time) });
}

// late=true: a manual re-send the day after ("אתמול" instead of "הערב").
async function onFinished(fixtureId, mode, sendAfter, late = false) {
  const fx = await goal(`/fixtures/${fixtureId}`);
  const date = fx.matchDate;
  // Final whistle of this match: 🎯 to whoever hit its exact score (not on a late re-send).
  let hitPush;
  if (!late) {
    const ourFx = await findOurMatch(fx);
    const hitters = ourFx ? await personalForFinish(fx, ourFx).catch((e) => { console.error('[personal-finish]', e.message); return []; }) : [];
    if (hitters.length) hitPush = await sendPersonal(hitters, { url: `${SITE}/`, key: `hit:${fixtureId}`, mode, sendAfter, pref: 'final' });
  }
  const night = await goal(`/fixtures/date/${date}?leagueId=${CL_LEAGUE}&limit=100`);
  if (night.some((f) => f.matchStatus !== 'FINISHED')) return { skipped: 'night not over yet', hitPush };

  // Tonight's matches in our DB, with their final scores (in our team_a/team_b order).
  const games = [];
  for (const f of night) {
    const our = await findOurMatch(f);
    if (!our) continue;
    const [h, w] = [Number(f.homeTeamScore), Number(f.awayTeamScore)];
    games.push({ id: our.match.id, a: our.swapped ? w : h, b: our.swapped ? h : w });
  }
  if (!games.length) return { skipped: 'no matches of ours tonight' };
  // Scoring fields for the points calculation (same function as the app).
  const rows = await supa(`matches?select=*&id=in.(${games.map((g) => g.id).join(',')})`);
  const people = await participants();
  const preds = await latestPredictions(games.map((g) => g.id), 'user_id,match_id,created_at,predicted_score_a,predicted_score_b,points_earned');

  // Per participant: tonight's points (computed from the final scores), what of
  // tonight is already inside their stored total (if scores were calculated
  // already), and exact hits — so "before" = stored total − tonight-as-counted.
  const me = people.map((p) => {
    let tonight = 0, counted = 0, exact = 0, played = 0;
    games.forEach((g) => {
      const pr = preds[p.id]?.[g.id];
      if (!pr) return;
      played++;
      const m = rows.find((r) => r.id === g.id);
      tonight += m ? calculateScore(pr, { ...m, actual_score_a: g.a, actual_score_b: g.b }).totalPoints : 0;
      counted += Number(pr.points_earned) || 0;
      if (pr.predicted_score_a === g.a && pr.predicted_score_b === g.b) exact++;
    });
    const before = p.total - counted;
    return { ...p, tonight, exact, played, before, after: before + tonight };
  });
  // places (ties share a place), before and after tonight
  const place = (key) => { const sorted = [...me].sort((x, y) => y[key] - x[key]); const at = {};
    sorted.forEach((x, i) => { at[x.id] = i > 0 && Math.abs(x[key] - sorted[i - 1][key]) < 1e-9 ? at[sorted[i - 1].id] : i + 1; }); return at; };
  const was = place('before'), now = place('after');
  // Personal best: each participant's best earlier night (points of calculated matches
  // grouped by Israel date). Tonight above it → a line in their night message.
  const ilDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(d));
  const past = await supa(`matches?select=id,match_date&is_score_calculated=eq.true&match_date=lt.${date}T00:00:00Z`).catch(() => []);
  const pastPreds = past.length ? await latestPredictions(past.map((m) => m.id), 'user_id,match_id,created_at,points_earned') : {};
  const bestBefore = Object.fromEntries(people.map((p) => {
    const nights = {};
    past.forEach((m) => { const pr = pastPreds[p.id]?.[m.id]; if (pr) nights[ilDay(m.match_date)] = (nights[ilDay(m.match_date)] || 0) + (Number(pr.points_earned) || 0); });
    return [p.id, Math.max(0, ...Object.values(nights))];
  }));
  const pts = (n) => (Math.round(n * 100) / 100).toFixed(2);
  const moved = (d) => (d > 1 ? `עלית ${d} מקומות` : d === 1 ? 'עלית מקום אחד' : d < -1 ? `ירדת ${-d} מקומות` : d === -1 ? 'ירדת מקום אחד' : 'נשארת באותו מקום');
  const evening = late ? 'אתמול' : 'הערב';
  const list = me.map((p) => ({
    userId: p.id, name: p.name,
    heading: `🏁 ${late ? 'סיכום ערב ליגת האלופות של אתמול' : 'ערב ליגת האלופות הסתיים!'}`,
    body: p.played
      ? `סיימת את ${evening} עם ${pts(p.tonight)} נק׳${p.exact ? ` · 🎯 ${p.exact === 1 ? 'פגיעה מדויקת' : `${p.exact} פגיעות מדויקות`}` : ''} · ${moved(was[p.id] - now[p.id])} · מקום ${now[p.id]} בטבלה${bestBefore[p.id] > 0 && p.tonight > bestBefore[p.id] ? ' · 📈 הערב הכי טוב שלך בטורניר 🏆' : ''} 👉`
      : `לא ניחשת ${evening} · מקום ${now[p.id]} בטבלה. כנסו לראות מה קרה 👉`,
  }));
  // Delivered at 00:20 Israel time after the match night (OneSignal send_after), so the
  // last matches are already closed in the app when people tap it (at 23:59 they were
  // not, 3.11); if the night runs past that, push() sends right away. A manual &at=
  // or a test/late re-send keeps its own timing.
  const lastKickoff = new Date(Math.max(...night.map((f) => new Date(f.kickoffUtc).getTime())));
  if (!sendAfter && !late && mode !== 'test') sendAfter = new Date(ilAt(lastKickoff, 1, 0).getTime() + 20 * 60e3);
  const out = await sendPersonal(list, { url: `${SITE}/Replay?date=${String(date).slice(0, 10)}`, key: `night:${date}`, mode, sendAfter, pref: 'night' });
  out.roundSummary = late ? { skipped: 'late re-send' } : await roundSummaryPush(rows, lastKickoff, mode).catch((e) => ({ error: e.message }));
  return out;
}

async function readRaw(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  // Body already consumed by the runtime's parser — re-serialise (GOAL sends compact JSON).
  return raw || (req.body ? JSON.stringify(req.body) : '');
}

function verify(raw, header) {
  const secret = process.env.GOAL_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex');
  const a = Buffer.from(parts.v1, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function goalWebhookHandler(req, res) {
  // Manual run (GET, keyed with our GOAL API key) — builds the push for any
  // past fixture; &send=test delivers it to Test Users only, &send=live to
  // everyone (only when the owner explicitly asks for a broadcast).
  // /api/football?source=goal-webhook&event=goal.scored&fixtureId=…[&send=test]
  if (req.method === 'GET') {
    if (req.headers['x-admin-key'] !== process.env.GOAL_API_KEY) return res.status(401).json({ error: 'unauthorized' });
    const { event, fixtureId } = req.query;
    const mode = ['test', 'live'].includes(req.query.send) ? req.query.send : 'dry';
    // &at=<ISO time> schedules the test push (OneSignal send_after).
    const sendAfter = req.query.at ? new Date(req.query.at) : undefined;
    try {
      const out = event === 'match.finished' ? await onFinished(fixtureId, mode, sendAfter, req.query.late === '1')
        : event === 'score.changed' ? await onScoreChanged(fixtureId, req.query.prevHome != null ? { previousScore: { home: req.query.prevHome, away: req.query.prevAway } } : {}, mode, sendAfter)
        : await onGoal(fixtureId, {}, mode, sendAfter);
      return res.status(200).json(out);
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
  if (req.method !== 'POST') return res.status(405).end();

  const raw = await readRaw(req);
  if (!verify(raw, req.headers['x-goal-signature'])) {
    console.warn('[goal-webhook] bad signature');
    return res.status(401).end();
  }

  let event;
  try { event = JSON.parse(raw); } catch { return res.status(400).end(); }
  const data = event.data || {};
  const fixtureId = data.fixtureId || data.fixture?.id || data.matchId || data.id;
  console.log('[goal-webhook]', event.event, JSON.stringify(data).slice(0, 800));

  // Answer 200 at once and do the work after the response (waitUntil). GOAL
  // gives a webhook 8s and turns it off after 20 failures in a row; the VAR
  // check alone waits 45s, and GOAL also fires score.changed at every kickoff,
  // so answering after the work got the webhook disabled (24.11 → 8.12, no
  // goal pushes in between). A failure here won't succeed on a retry anyway.
  if (!fixtureId) return res.status(200).json({ skipped: 'no fixture id' });
  const work = async () => {
    try {
      let out = { ignored: event.event };
      if (event.event === 'goal.scored') out = await onGoal(fixtureId, data, 'live');
      else if (event.event === 'score.changed') out = await onScoreChanged(fixtureId, data, 'live');
      else if (event.event === 'match.finished') out = await onFinished(fixtureId, 'live');
      console.log('[goal-webhook] result', JSON.stringify(out).slice(0, 500));
    } catch (e) {
      console.error('[goal-webhook] error', e.message);
    }
  };
  waitUntil(work());
  return res.status(200).json({ ok: true });
}
