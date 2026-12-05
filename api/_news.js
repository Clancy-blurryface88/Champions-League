// "לפני המשחק" (5.12.2026) — 3-5 short facts per match that can change a prediction, for the
// arena's forecast tab. Form, home/away record, goals and what's at stake are counted here from
// real data (GOAL's all-competitions results + UEFA's table); only missing players (injured or
// suspended) come from a web search. Claude Haiku 5.5 picks and phrases them (about 2.4¢ a match).
// GET /api/football?source=news&id=<match id>  →  { items: [{ side: 'home'|'away', kind, head, body }] }
// Kept at the CDN for 6 hours (and held in memory while the instance lives), so a match is worked
// out a few times a day at most, not on every opening of its arena.
import Anthropic from '@anthropic-ai/sdk';
import { supa } from './_goalWebhook.js';
import { getOfficialStandings, uefaName } from './_uefaContext.js';
import { goalTeamId } from '../src/data/goalTeamIds.js';
import { teamHe } from '../src/utils/teamHe.js';
import { LEAGUE_PHASE_MATCHDAYS } from '../src/config/tournament.js';

const GOAL = 'https://api.goal-api.com/v1';
const AHEAD_DAYS = 4;          // facts only for matches this close (older news would go stale)
const FRESH = 6 * 3600;        // seconds at the CDN
const KINDS = ['חסרים', 'השעיה', 'שערים', 'כושר', 'בית', 'חוץ', 'מה על הכף'];
const memo = new Map();        // match id → { at, promise } while this instance lives

// one team's finished games this season, every competition, newest first
async function results(dbName) {
  const id = goalTeamId(dbName);
  if (!id || !process.env.GOAL_API_KEY) return [];
  const r = await fetch(`${GOAL}/teams/${id}/results`, { headers: { Authorization: `Bearer ${process.env.GOAL_API_KEY}` } });
  if (!r.ok) return [];
  const d = await r.json();
  return (d.data || []).filter((m) => m.matchStatus === 'FINISHED' && m.matchDate >= '2026-07-01' && m.homeTeamScore != null)
    .sort((x, y) => (y.kickoffUtc || y.matchDate).localeCompare(x.kickoffUtc || x.matchDate))
    .map((m) => {
      const home = m.homeTeamId === id, f = +(home ? m.homeTeamScore : m.awayTeamScore), a = +(home ? m.awayTeamScore : m.homeTeamScore);
      return { home, f, a, r: f > a ? 'W' : f < a ? 'L' : 'D', opp: home ? m.awayTeamName : m.homeTeamName, comp: m.leagueName, date: m.matchDate };
    });
}

// everything counted here, so the model only has to choose and phrase
function teamFacts(name, games) {
  if (!games.length) return `${name}: אין נתוני משחקים.`;
  const run = (list, test) => { let n = 0; for (const g of list) { if (!test(g)) break; n++; } return n; };
  const home = games.filter((g) => g.home), away = games.filter((g) => !g.home), last = games.slice(0, 8);
  const rec = (list) => { const l = list.slice(0, 5); return `${l.length} משחקים: ${l.filter((g) => g.r === 'W').length} ניצחונות, ${l.filter((g) => g.r === 'D').length} תיקו, ${l.filter((g) => g.r === 'L').length} הפסדים, שערים ${l.reduce((x, g) => x + g.f, 0)}:${l.reduce((x, g) => x + g.a, 0)}`; };
  const avg = (k) => (last.reduce((x, g) => x + g[k], 0) / last.length).toFixed(1);
  return [
    `${name} — ${last.length} המשחקים האחרונים בכל המסגרות (מהחדש לישן): ${last.map((g) => `${g.r} ${g.f}:${g.a} מול ${g.opp} (${g.home ? 'בית' : 'חוץ'}, ${g.comp}, ${g.date.slice(5)})`).join('; ')}.`,
    `${name} — 5 משחקי הבית האחרונים: ${rec(home)}. 5 משחקי החוץ האחרונים: ${rec(away)}.`,
    `${name} — רצפים: ${run(games, (g) => g.r !== 'L')} משחקים ברצף בלי הפסד; ${run(games, (g) => g.r !== 'W')} ברצף בלי ניצחון; בבית ${run(home, (g) => g.r === 'W')} ניצחונות ברצף; בחוץ ${run(away, (g) => g.r !== 'W')} משחקים ברצף בלי ניצחון.`,
    `${name} — שערים ב-${last.length} האחרונים: כובשת ${avg('f')} וסופגת ${avg('a')} בממוצע; במשחקים שלה נכבשו יחד (שתי הקבוצות ביחד) 3 שערים ומעלה ב-${last.filter((g) => g.f + g.a >= 3).length} מ-${last.length}; היא עצמה כבשה 3 ומעלה ב-${last.filter((g) => g.f >= 3).length}; שתי הקבוצות כבשו ב-${last.filter((g) => g.f > 0 && g.a > 0).length}; שער נקי ב-${last.filter((g) => g.a === 0).length} (רצף נוכחי בלי שער נקי: ${run(games, (g) => g.a > 0)}); לא כבשה ב-${last.filter((g) => g.f === 0).length}.`,
  ].join('\n');
}

// the team's row in UEFA's table, by the same tolerant name matching as the rest of the server
function tableRow(table, dbName) {
  const n = uefaName(dbName);
  const names = (t) => [t.name, t.officialName].filter(Boolean).map((x) => x.toLowerCase());
  return table.find((t) => names(t).includes(n)) || table.find((t) => names(t).some((x) => x.startsWith(n) || n.startsWith(x) || x.includes(n))) || null;
}

// where the team stands against the qualifying lines, and whether anything is still at stake
function stakes(name, row, table) {
  if (!row) return `${name}: אין נתוני טבלה.`;
  const left = LEAGUE_PHASE_MATCHDAYS - row.played, at = (r) => table.find((t) => t.rank === r)?.points ?? 0;
  const max = row.points + 3 * left;
  const status = row.points > at(9) + 3 * left ? 'כבר הבטיחה מקום ב-8 הראשונות'
    : row.points > at(25) + 3 * left ? 'כבר הבטיחה לפחות מקום בפלייאוף (9–24)'
    : max < at(24) ? 'כבר מודחת, אין לה על מה לשחק'
    : max < at(8) ? 'כבר לא יכולה להגיע ל-8 הראשונות, נלחמת על הפלייאוף'
    : 'עוד לא הוכרע כלום';
  return `${name} — מקום ${row.rank} עם ${row.points} נק' אחרי ${row.played} משחקים, נשארו ${left} מחזורים. קווי החתך עכשיו: מקום 8 – ${at(8)} נק', מקום 9 – ${at(9)}, מקום 24 – ${at(24)}, מקום 25 – ${at(25)}. מצב: ${status}.`;
}

export async function buildNews(match) {
  const a = match.team_a.trim(), b = match.team_b.trim();
  const aHe = teamHe(a), bHe = teamHe(b);
  const [ra, rb, table] = await Promise.all([results(a), results(b), getOfficialStandings().catch(() => [])]);
  const rowA = tableRow(table, a), rowB = tableRow(table, b);
  const aEn = rowA?.name || a, bEn = rowB?.name || b;
  const facts = [teamFacts(aHe, ra), teamFacts(bHe, rb), stakes(aHe, rowA, table), stakes(bHe, rowB, table)].join('\n');
  const date = new Date(match.match_date).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const prompt = `המשחק: ${aHe} (בית) נגד ${bHe} (חוץ), ליגת האלופות, ${date}. היום ${new Date().toISOString().slice(0, 10)}.
נתונים אמיתיים, כבר מחושבים (השתמש בהם כמו שהם):
${facts}

משימה: בחר 4 עד 6 עובדות קצרות שהכי יכולות להשפיע על ניחוש התוצאה של המשחק הזה. חובה: עובדה אחת מסוג "בית" ל-${aHe} (side home) ועובדה אחת מסוג "חוץ" ל-${bHe} (side away), הן מוצגות זו מול זו. סוגים (kind):
- "חסרים": שחקני מפתח פצועים שלא ישחקו. "השעיה": שחקן מושעה (כרטיסים). את שני אלה בלבד חפש ברשת: "${aEn} injuries suspensions", "${bEn} injuries suspensions". רק מידע עדכני מהימים האחרונים.
- "שערים": פרופיל השערים או שער נקי.
- "כושר": רצף בולט.
- "בית": מאזן הבית של ${aHe}. "חוץ": מאזן החוץ של ${bHe}.
- "מה על הכף": לפי המצב בטבלה. אם קבוצה כבר הבטיחה עלייה או כבר מודחת, כתוב שאולי תעלה עם הרכב חלופי.
כל עובדה בשני חלקים: head – כותרת קצרה של 3 עד 6 מילים בלי נקודה בסוף (למשל "סאקה בחוץ עד דצמבר", "7 ניצחונות בית ברצף"); body – משפט אחד שמוסיף פרט או מספר (למשל "פציעת שריר מאז 22 באוקטובר, החזרה צפויה רק ב-15 בדצמבר.").
אסור: משפטים כלליים, "לא נמצא מידע", ולהזכיר תוצאה, יריבה או מספר שלא מופיעים בנתונים למעלה או בחיפוש. אם אין חסרים מאומתים, דלג על הסוג הזה.
כתוב בעברית פשוטה וזורמת, כמו פרשן ספורט. שמות קבוצות בעברית מלאה (מנצ׳סטר סיטי, לא סיטי). שמות שחקנים בעברית לפי ההגייה (Rice = רייס, Saka = סאקה, Haaland = הולאנד).
החזר JSON בלבד: [{"side": "home" (${aHe}) או "away" (${bHe}), "kind": "...", "head": "...", "body": "..."}]`;

  const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msgs = [{ role: 'user', content: prompt }];
  let res;
  for (let i = 0; i < 3; i++) {
    res = await claude.messages.create({ model: 'claude-haiku-5-5', max_tokens: 8000, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }], messages: msgs });
    if (res.stop_reason !== 'pause_turn') break;
    msgs.push({ role: 'assistant', content: res.content });
  }
  const txt = res.content.filter((x) => x.type === 'text').map((x) => x.text).join('');
  let items = [];
  try { items = JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1)); } catch { items = []; }
  items = items
    .filter((x) => x && (x.side === 'home' || x.side === 'away') && KINDS.includes(x.kind) && x.head && x.body)
    .map(({ side, kind, head, body }) => ({ side, kind, head: String(head).replace(/[.\s]+$/, ''), body: String(body).trim() }))
    .slice(0, 6);
  const u = res.usage || {}, searches = u.server_tool_use?.web_search_requests ?? 0;
  const cost = (u.input_tokens || 0) * 0.1e-6 + (u.output_tokens || 0) * 0.5e-6 + searches * 0.01;
  return { items, cost: Math.round(cost * 10000) / 10000, searches };
}

// The facts are kept on the match (matches.pre_news / pre_news_at), so every region and instance
// reads the same ones: stored facts younger than 8 hours are served as they are, otherwise they're
// worked out again and saved. Concurrent requests for one match share a single build.
const STALE_MS = 8 * 3600 * 1000;
const isFresh = (m) => m.pre_news_at && Date.now() - new Date(m.pre_news_at) < STALE_MS;

async function save(id, items) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_SERVICE_KEY;
  const r = await fetch(`${url}/rest/v1/matches?id=eq.${id}`, {
    method: 'PATCH', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ pre_news: items, pre_news_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`save news: ${r.status}`);
}

export async function storedOrBuild(match) {
  if (isFresh(match) && Array.isArray(match.pre_news)) return { items: match.pre_news, stored: true };
  const hit = memo.get(match.id);
  if (hit && Date.now() - hit.at < STALE_MS) return hit.promise;
  const promise = buildNews(match).then(async (r) => { await save(match.id, r.items); return r; });
  memo.set(match.id, { at: Date.now(), promise });
  promise.catch(() => memo.delete(match.id));
  return promise;
}

// Called by the 5-minute reminders trigger: matches kicking off within the next 10 hours get
// their facts ready (and refreshed once they're 8 hours old), up to 3 per run, so the first
// person to open a match night's arena never waits.
export async function newsSweep(now = new Date()) {
  const to = new Date(now.getTime() + 10 * 3600 * 1000).toISOString();
  const list = await supa(`matches?select=id,team_a,team_b,match_date,is_finished,pre_news,pre_news_at&is_finished=eq.false&match_date=gte.${now.toISOString()}&match_date=lte.${to}&order=match_date.asc`);
  const todo = list.filter((m) => !isFresh(m)).slice(0, 3);
  const done = await Promise.all(todo.map((m) => storedOrBuild(m).then((r) => ({ id: m.id, items: r.items.length, cost: r.cost })).catch((e) => ({ id: m.id, error: e.message }))));
  return { due: list.filter((m) => !isFresh(m)).length, done };
}

export async function newsHandler(req, res) {
  const id = String(req.query.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ items: [], error: 'Bad match id' });
  try {
    const [match] = await supa(`matches?id=eq.${id}&select=id,team_a,team_b,match_date,is_finished,pre_news,pre_news_at`);
    const days = match ? (new Date(match.match_date) - Date.now()) / 864e5 : -1;
    if (!match || match.is_finished || days < -0.2 || days > AHEAD_DAYS) {
      res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=3600');
      return res.status(200).json({ items: [] });
    }
    const { items, cost = 0, searches = 0 } = await storedOrBuild(match);
    // an empty answer is kept too (shorter), so a match the model can't fill isn't paid for on every opening
    res.setHeader('Cache-Control', items.length ? `s-maxage=${FRESH}, stale-while-revalidate=${FRESH}` : 's-maxage=1800, stale-while-revalidate=1800');
    return res.status(200).json({ items, cost, searches });
  } catch (err) {
    memo.delete(id);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ items: [], error: err.message });
  }
}
