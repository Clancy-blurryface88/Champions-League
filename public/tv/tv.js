// Champions League LIVE for TV — the predictions table, live matches and who predicted what.
// Real mode: live scores from the app's server, points counted like the app (scoring.js).
// Demo mode: replays the last finished match night — goals land minute by minute.
(function () {
  const SB = 'https://ystqjbvlrrahzmvelafu.supabase.co/rest/v1/';
  const KEY = 'sb_publishable_F6wpd58Vzw0uXcnum6m1OA_oCURSQSJ';
  // the app's server; a local preview goes through its own pass-through (serve.mjs)
  const API = location.hostname === 'localhost' ? '/api/football' : 'https://champions-league-2026.vercel.app/api/football';
  const q = new URLSearchParams(location.search);
  // snap=1 (the settings simulator page): the demo night comes from a saved copy beside the page instead of the internet
  if (q.get('snap') === '1') {
    const real = window.fetch.bind(window); let map = null;
    window.fetch = async (u, o) => {
      map = map || await real('snap.json').then((r) => r.json());
      const k = String(u).replace(/^https?:\/\/[^/]+/, '');
      return k in map ? new Response(map[k], { headers: { 'Content-Type': 'application/json' } }) : real(u, o);
    };
  }
  const PANEL = q.get('mode') === 'panel';
  const LAYOUT = Number(q.get('layout') || (PANEL && window.Android && window.Android.getLayout && window.Android.getLayout()) || 0);
  const OV = PANEL && LAYOUT > 0;
  const PIP = q.get('pip') === '1'; // the small window (picture-in-picture): one card filling it
  const SIZE = q.get('size') || (window.Android && window.Android.getSize && window.Android.getSize()) || 'm';
  // table and score designs of the floating screen (0 = the glass default)
  // the table is the broadcast design (1) for good; the scores keep the glass default
  if (OV) { const td = q.get('td') || '1', sd = q.get('sd'); if (td && td !== '0') document.documentElement.classList.add('td' + td); if (sd && sd !== '0') document.documentElement.classList.add('sd' + sd); }
  // background transparency of the floating cards
  const ALPHA = 'n'; // background transparency: the normal one (the setting was removed)
  // more settings: the URL wins (the floating window gets them from the TV app), else the TV app's saved value
  const opt = (k, d) => q.get(k) || (window.Android && window.Android.getPref ? window.Android.getPref(k, d) : d);
  const OLDHIDE = opt('hide', '');
  const HIDE = '';
  // next to the scorer's name: the starball mark (ball=0 brings back the ball emoji)
  const BM = q.get('ball') !== '0' ? '<img class="sball" src="img/ucl-ball.png" alt="">' : '⚽'; // the table's quiet modes (see-through, a line at the edge) are off for now
  const PEEK_MS = 10000; // how long things stay up after a goal or a change: 10 seconds
  const TICKER = opt('ticker', '0') === '1';        // a scores strip at the bottom runs as a moving ticker
  const BIGLOGO = false;                            // big logos: removed
  const BONUS = opt('bonus', '1') !== '0';          // the green "+points tonight" beside each name (a switch in the settings)
  const ME = opt('me', '');
  let NEED = opt('need', '0') === '1';              // "what do I need" under the table: only when switched on
  const TICKMODE = opt('tickmode', 'scores');       // the ticker: scores only, or each match with everyone's predictions
  const SMODE0 = opt('smode', opt('one', '0') === '1' ? 'one' : 'list');
  const SQUIET = opt('squiet', SMODE0 === 'icon' ? 'clock' : '');   // the scores when nothing happens: '' always · clock (opens on a goal)
  const SMODE = SQUIET === 'clock' ? 'icon' : SMODE0 === 'icon' ? 'list' : SMODE0; // list · one (bigger, taking turns) · icon
  const ONE = SMODE === 'one';
  const MINE = opt('mine', '1') !== '0';             // before kickoff: "my predictions tonight" in place of the table (needs "who am I")
  const GOALSHOW = opt('goalshow', 'one');          // icon mode, on a goal: just that match (one) or the whole list (all)                         // "who am I": a participant id, a name, or @N = whoever is Nth
  if (HIDE) document.documentElement.classList.add('hide-' + HIDE);
  if (q.get('peek') === '1') document.documentElement.classList.add('peek');
  if (BIGLOGO) document.documentElement.classList.add('biglogo');
  if (!BONUS) document.documentElement.classList.add('no-bonus');
  if (OV) { document.documentElement.style.setProperty('--ova', { o: 0.95, n: 0.62, t: 0.35, x: 0.12 }[ALPHA] || 0.62); document.documentElement.classList.add('a-' + ALPHA); }
  // sizes of the floating screen, each part on its own (settings): table and scores
  const ZOOM = { s: 0.64, s2: 0.72, s3: 0.82, m: 0.82, ml: 0.91, l: 1 }; // ml: between medium and large
  if (OV) { const st = q.get('tsize') || SIZE; document.documentElement.style.setProperty('--ovt', ZOOM[st] || 0.82); document.documentElement.style.setProperty('--ovsc', ZOOM[q.get('ssize') || st] || 0.82); }
  // the floating screen's own placement (layout 99): where the table is, where the scores are
  // where things sit: only along the bottom of the screen (right, middle, left); the same place for both = the scores above the table
  // the small window keeps its own fixed arrangement
  const BOTTOM = ['br', 'bc', 'bl'];
  const TPOS = PIP ? (q.get('tpos') || 'tl') : BOTTOM.includes(q.get('tpos')) ? q.get('tpos') : 'br';
  // together in one place only at the bottom middle (two strips); in a corner the scores go to the other corner
  const SPOS0 = BOTTOM.includes(q.get('spos')) ? q.get('spos') : 'bc';
  const SPOS = PIP ? (q.get('spos') || 'in') : SPOS0 === TPOS && TPOS !== 'bc' ? (TPOS === 'br' ? 'bl' : 'br') : SPOS0;
  // how the floating screen shows: the table and the scores (split), one card that turns (cube), or a clock that opens (clock)
  const VIEW = PIP ? 'split' : ['cube', 'clock', 'hidden'].includes(opt('view', 'split')) ? opt('view', 'split') : 'split';
  // the card folds away when nothing happens: behind the small clock (clock), or into nothing at all (hidden), and opens on a goal
  const FOLD = VIEW === 'clock' || VIEW === 'hidden';
  // what the small clock shows when nothing happens: the minute (min), the minute in a ring filling up to 90 (ring), the starball alone (ball),
  // LIVE over a bar filling up (bar), each match's score in turn every 4 seconds (rotate), a red broadcast LIVE badge (live),
  // all the scores running through it (ticker), the minute alone and big (big), or nothing at all (none: the card opens only on a goal)
  const PILL = ['min', 'ring', 'ball', 'bar', 'rotate', 'live', 'ticker', 'big', 'none'].includes(opt('pill', 'min')) ? opt('pill', 'min') : 'min';
  const HIDDEN = VIEW === 'hidden' || (VIEW === 'clock' && PILL === 'none');
  const SCORES = q.get('scores') !== '0';           // the scores are always shown (the old switch is gone)
  const Android = window.Android;
  let theme = 2; // the glass design (2) is the app's look
  let demo = q.get('demo') === '1' || (Android && Android.getDemo && Android.getDemo());

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => (Math.round(n * 100) / 100).toFixed(2);
  const HE = { 'AEK Athens': 'א.א.ק', 'AS Roma': 'רומא', Arsenal: 'ארסנל', 'Aston villa': 'אסטון וילה', 'Atletico Madrid': 'אתלטיקו', Barcelona: 'ברצלונה',
    'Bayern Munich': 'באיירן', 'Bodø/Glimt': 'בודה גלימט', 'Club Brugge': 'ברוז׳', Como: 'קומו', Dortmund: 'דורטמונד', Fenerbahce: 'פנרבחצ׳ה',
    Feyenoord: 'פיינורד', Galatasaray: 'גלאטסראיי', Inter: 'אינטר', 'LOSC LIlle': 'ליל', Lask: 'לינץ', Leipzig: 'לייפציג', Liverpool: 'ליברפול',
    'Manchaster City': 'מנצ׳סטר סיטי', 'Manchester City': 'מנצ׳סטר סיטי', 'Manchester United': 'מנצ׳סטר יונייטד', Napoli: 'נאפולי', PSV: 'פ.ס.וו', Paris: 'פריז', Porto: 'פורטו',
    'RC Lens': 'לאנס', 'Real Betis': 'בטיס', 'Real Madrid': 'ריאל מדריד', 'Sabah FC': 'סבאח', 'Shakhtar Donetsk': 'שחטאר', 'Slavia Prague': 'סלביה פראג',
    'Slovan Bratislava': 'סלובן', 'Sporting Lisbon': 'ספורטינג', Stuttgart: 'שטוטגרט', Viking: 'ויקינג', Villarreal: 'ויאריאל' };
  // team names in English, short (as the app's English table, src/utils/teamHe.js)
  const EN = { 'AEK Athens': 'AEK', 'AS Roma': 'Roma', 'Aston villa': 'Aston Villa', 'Atletico Madrid': 'Atlético', 'Bayern Munich': 'Bayern', 'Club Brugge': 'Brugge',
    'LOSC LIlle': 'Lille', 'Manchaster City': 'Man City', 'Manchester City': 'Man City', 'Manchester United': 'Man Utd', 'RC Lens': 'Lens', 'Real Betis': 'Betis',
    'Sabah FC': 'Sabah', 'Shakhtar Donetsk': 'Shakhtar', 'Slavia Prague': 'Slavia', 'Slovan Bratislava': 'Slovan', 'Sporting Lisbon': 'Sporting', Fenerbahce: 'Fenerbahçe', Paris: 'PSG' };
  const he = (n = '') => EN[n.trim()] || n.trim();

  // ── scale the 1920×1080 stage (or the 440px panel) to the window ──
  function fit() {
    const s = PIP ? Math.min(innerWidth / 300, innerHeight / 534) : PANEL && !OV ? innerWidth / 440 : Math.min(innerWidth / 1920, innerHeight / 1080);
    $('stage').style.transform = `scale(${s})`;
  }
  addEventListener('resize', fit);

  // ── data ──
  async function sb(path) {
    const r = await fetch(SB + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.json();
  }
  // the app's scoring (src/utils/scoring.js)
  function score(p, m, aA, aB) {
    if (aA == null || aB == null) return { total: 0, exact: false, dir: false };
    const pA = p.predicted_score_a, pB = p.predicted_score_b;
    let t = 0;
    const exact = pA === aA && pB === aB;
    if (exact) t += m.score_odds ? (m.score_odds[`${aA}:${aB}`] ?? m.score_odds.other ?? 0) : (m.exact_score_points || 0);
    const d = (a, b) => (a > b ? 'h' : a < b ? 'a' : 'd');
    const dir = d(pA, pB) === d(aA, aB);
    if (dir) t += d(aA, aB) === 'h' ? (m.home_win_points || 0) : d(aA, aB) === 'a' ? (m.away_win_points || 0) : (m.draw_points || 0);
    const ab = aA > 0 && aB > 0, pb = pA > 0 && pB > 0;
    if (ab === pb) t += ab ? (m.btts_yes_points || 0) : (m.btts_no_points || 0);
    const rg = (g) => (g <= 2 ? 0 : g <= 4 ? 1 : 2);
    if (rg(pA + pB) === rg(aA + aB)) t += [m.goals_0_2_points, m.goals_3_4_points, m.goals_5_plus_points][rg(aA + aB)] || 0;
    return { total: Math.round(t * 100) / 100, exact, dir };
  }
  const norm = (n = '') => {
    const b = n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return ({ manchastercity: 'manchestercity', sportinglisbon: 'sportingcp', bayernmunich: 'bayernmunchen', slaviaprague: 'slaviapraha' })[b] || b;
  };
  const same = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

  const S = { users: {}, matches: [], live: [], preds: {}, base: {}, prevRank: {}, focusId: null, focusPinned: 0, flashAt: {}, lastGoal: {}, label: '' };

  const MATCHES_Q = 'matches?select=*&is_finished=eq.false&order=match_date.asc&limit=60';
  async function loadUsers(withMatches) {
    const [stats, profs, ms] = await Promise.all([
      sb('user_stats?select=user_id,total_points'),
      sb('public_profiles?select=user_id,display_name'),
      withMatches ? sb(MATCHES_Q) : null,
    ]);
    if (ms) S.matches = ms;
    const names = {}; profs.forEach((p) => { names[p.user_id] = p.display_name; });
    const users = {};
    stats.forEach((s) => {
      const pts = s.total_points || 0;
      if (!users[s.user_id] || pts > users[s.user_id].official) users[s.user_id] = { id: s.user_id, name: names[s.user_id] || 'שחקן', official: pts };
    });
    S.users = users;
    // anon=1 (videos, demos): made-up names instead of the participants' real ones
    if (q.get('anon') === '1') { const fake = ['אלון', 'בני', 'גיל', 'דני', 'הדר', 'ורד', 'זיו', 'חן', 'טל']; Object.values(users).sort((a, b) => b.official - a.official).forEach((u, i) => { u.name = fake[i % fake.length]; }); }
  }
  async function loadPreds(ids) {
    if (!ids.length) return {};
    const rows = await sb(`predictions?select=user_id,match_id,predicted_score_a,predicted_score_b,created_at&match_id=in.(${ids.join(',')})`);
    const out = {};
    rows.forEach((p) => {
      const k = p.match_id + '|' + p.user_id;
      if (!out[k] || new Date(p.created_at) > new Date(out[k].created_at)) out[k] = p;
    });
    return out;
  }

  // ── demo: the last match night, replayed ──
  const CYCLE = 600000, PLAY = 570000; // 90 minutes in 9½ minutes, then the final whistle holds
  let demoNight = null;
  function seeded(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 1000) / 1000; }
  async function loadDemo() {
    const fin = await sb('matches?select=*&is_finished=eq.true&order=match_date.desc&limit=40');
    if (!fin.length) return null;
    const day = fin[0].match_date.slice(0, 10);
    const night = fin.filter((m) => m.match_date.slice(0, 10) === day && m.actual_score_a != null)
      .sort((a, b) => a.match_date.localeCompare(b.match_date) || (a.order || 0) - (b.order || 0));
    const rounds = await sb(`rounds?select=id,name&id=eq.${night[0].round_id}`).catch(() => []);
    const preds = await loadPreds(night.map((m) => m.id));
    // what each participant had before this night = official total minus the night's points
    const base = {};
    Object.values(S.users).forEach((u) => {
      let got = 0;
      night.forEach((m) => { const p = preds[m.id + '|' + u.id]; if (p) got += score(p, m, m.actual_score_a, m.actual_score_b).total; });
      base[u.id] = u.official - got;
    });
    // the night's real goals (minute, scorer) from the app's replay source; made up only where it has none
    const real = {};
    try { (await fetch(`${API}?source=replay&date=${day}`).then((r) => r.json())).fixtures.forEach((fx) => { real[fx.matchId] = fx.goals; }); } catch (e) { /* no replay: made-up minutes */ }
    night.forEach((m) => {
      const rg = real[m.id];
      if (rg && rg.length === m.actual_score_a + m.actual_score_b) { m._goals = rg.map((g) => ({ side: g.side, min: Math.min(89, Math.max(1, g.minute)), scorer: g.scorer })); return; }
      const r = seeded(m.id), goals = [];
      for (let i = 0; i < m.actual_score_a; i++) goals.push({ side: 'a', min: 3 + Math.floor(r() * 86) });
      for (let i = 0; i < m.actual_score_b; i++) goals.push({ side: 'b', min: 3 + Math.floor(r() * 86) });
      m._goals = goals.sort((x, y) => x.min - y.min);
    });
    const rn = rounds[0]?.name?.match(/(\d+)\s*$/)?.[1];
    return { night, preds, base, label: `הדגמה · שידור חוזר של ערב ${day.split('-').reverse().slice(0, 2).join('.')}${rn ? ' · מחזור ' + rn : ''}` };
  }
  function demoState() {
    const t = Date.now() % CYCLE;
    const minute = Math.min(90, Math.floor((t / PLAY) * 90));
    const ended = t >= PLAY;
    return demoNight.night.map((m) => {
      let a = 0, b = 0;
      let last = null;
      m._goals.forEach((g) => { if (g.min <= minute) { g.side === 'a' ? a++ : b++; last = g; } });
      const st = ended ? 'FT' : minute === 45 ? 'HT' : 'LIVE';
      return { m, a, b, minute: st === 'LIVE' ? minute + "'" : st, st, scorer: last && last.scorer, goalMin: last && last.min, side: last && last.side };
    });
  }

  // ── real live ──
  async function liveState() {
    const d = new Date(), day = (x) => x.toLocaleDateString('sv-SE');
    const r = await fetch(`${API}?competition=CL&filter=LIVE&dateFrom=${day(new Date(d - 864e5))}&dateTo=${day(d)}`);
    const j = await r.json();
    if (!r.ok || !Array.isArray(j.matches)) throw new Error('live feed: no answer');
    const list = [];
    (j.matches || []).forEach((am) => {
      const m = S.matches.find((x) => !x.is_finished && (same(am.homeTeam?.name, x.team_a) || same(am.homeTeam?.shortName, x.team_a)) && (same(am.awayTeam?.name, x.team_b) || same(am.awayTeam?.shortName, x.team_b)));
      if (!m) return;
      const sc = am.score?.fullTime?.home != null ? am.score.fullTime : am.score?.halfTime || {};
      // half time: HT; added time: 90+3 (from the feed's injury minutes, or a minute past 90)
      const ht = am.status === 'PAUSED', mn = am.minute, inj = am.injuryTime;
      const minute = ht ? 'HT' : mn ? (inj ? `${mn}+${inj}'` : mn > 90 ? `90+${mn - 90}'` : mn + "'") : 'חי';
      // the scorer of the latest goal comes in the same answer as the score (the replay source only catches up minutes later)
      const gl = Array.isArray(am.goals) && am.goals.length ? am.goals[am.goals.length - 1] : null, scorer = gl && gl.scorer ? gl.scorer.shortName || gl.scorer.name || '' : '';
      list.push({ m, a: sc.home ?? 0, b: sc.away ?? 0, minute, st: ht ? 'HT' : 'LIVE', scorer });
    });
    const now = Date.now(); S.kept = S.kept || {};
    list.forEach((L) => { S.kept[L.m.id] = { L, at: now, seen: now }; });
    Object.entries(S.kept).forEach(([id, k]) => {
      const open = S.matches.some((x) => String(x.id) === id && !x.is_finished);
      if (!open || now - k.at > 3 * 3600e3) { delete S.kept[id]; return; }
      // gone from the live feed but not closed yet by the app: the final whistle (FT) until the app counts its points
      if (!list.some((L) => String(L.m.id) === id)) list.push(parseInt(k.L.minute, 10) >= 85 ? { ...k.L, minute: 'FT', st: 'FT' } : now - k.seen > 5 * 60e3 ? { ...k.L, st: 'STOP' } : k.L);
    });
    return list;
  }

  // ── one pass: scores → points → ranks → screen ──
  let live = [], preds = {}, base = {};
  const closed = (L) => !demo && Array.isArray(S.matches) && !S.matches.some((x) => String(x.id) === String(L.m.id) && !x.is_finished);
  function compute(liveList = live) {
    const rows = Object.values(S.users).map((u) => {
      let bonus = 0, exact = 0; const per = [];
      liveList.forEach((L) => {
        // a match the app already closed is in the official points: counting it here too would lift someone for a moment and drop him back
        if (closed(L)) return;
        const p = preds[L.m.id + '|' + u.id];
        if (!p) return;
        const s = score(p, L.m, L.a, L.b);
        bonus += s.total; if (s.exact) exact++;
        per.push({ L, p, s });
      });
      const b = base[u.id] ?? u.official;
      return { u, base: b, bonus: Math.round(bonus * 100) / 100, total: Math.round((b + bonus) * 100) / 100, exact, per };
    });
    rows.sort((x, y) => y.total - x.total || y.base - x.base || String(x.u.id).localeCompare(String(y.u.id)));
    const official = [...rows].sort((x, y) => y.base - x.base);
    rows.forEach((r, i) => { r.rank = i + 1; r.offRank = official.indexOf(r) + 1; });
    return rows;
  }

  const rowEls = {}, shown = {};
  function drawBoard(rows, box, compact, maxRows) {
    const H = compact ? 50 : 66, max = maxRows || (compact ? 8 : 12);
    const key = compact ? 'p' : 'f';
    // "who am I": your row is marked; on a short table you get the last line when you're below it
    const meRow = rows.find((r) => r.u.id === S.meId), meOut = meRow && meRow.rank > max;
    const passes = []; // { up, down }: someone moved up past someone else
    rows.forEach((r) => {
      const id = key + r.u.id;
      let el = rowEls[id];
      if (!el) {
        el = document.createElement('div');
        el.className = 'row';
        el.innerHTML = '<div class="rk"><b></b></div><div class="nm"><span class="flash"></span><span class="bar"></span><span class="name"></span><span class="bonus"></span><span class="delta"></span></div><div class="pt"><b></b></div>';
        if (!compact) { el.tabIndex = 0; el.addEventListener('click', () => openPlayer(r.u.id)); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') openPlayer(r.u.id); }); }
        el.style.transform = `translateY(${(r.rank - 1) * H}px)`;
        box.appendChild(el); rowEls[id] = el;
      }
      const prev = shown[id] || { rank: r.rank, total: r.total, exact: 0 };
      // only what changed is written: any write makes the TV redraw that row
      const put = (sel, v) => { const e = sel ? el.querySelector(sel) : el; if (e.textContent !== String(v)) e.textContent = v; };
      const tog = (e, c, on) => { if (e.classList.contains(c) !== !!on) e.classList.toggle(c, !!on); };
      tog(el, 'up', r.rank < prev.rank); tog(el, 'down', r.rank > prev.rank);
      const slot = meOut && r === meRow ? max : r.rank;
      const tf = 'translateY(' + (slot - 1) * H + 'px)'; if (el.style.transform !== tf) el.style.transform = tf;
      const disp = (meOut ? (r !== meRow && r.rank >= max) : r.rank > max) ? 'none' : ''; if (el.style.display !== disp) el.style.display = disp;
      tog(el, 'me', r.u.id === S.meId);
      put('.rk b', r.rank); if (el.dataset.rank !== String(r.rank)) el.dataset.rank = r.rank;
      put('.name', r.u.name);
      put('.bonus', r.bonus ? '+' + fmt(r.bonus) : '');
      const d = r.offRank - r.rank, dl = el.querySelector('.delta'), dc = 'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'same');
      if (dl.className !== dc) dl.className = dc;
      put('.delta', d > 0 ? '▲' + d : d < 0 ? '▼' + -d : '–');
      tog(el, 'exact', r.exact > 0);
      if (r.exact > prev.exact) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
      tween(el.querySelector('.pt b'), prev.total, r.total);
      if (shown[id] && r.rank < prev.rank) passes.push({ up: r, from: prev.rank, el });
      shown[id] = { rank: r.rank, total: r.total, exact: r.exact };
    });
    if (passes.length) overtake(passes, rows, key, box, compact);
  }
  // The overtake (as in the app's live table): the row that went up swells, lights green and slides over;
  // the one it passed dims for a moment. About 2.6 seconds, no caption.
  function overtake(passes, rows, key, box, compact) {
    const p = passes.sort((a, b) => (b.up.u.id === S.meId) - (a.up.u.id === S.meId) || (b.from - b.up.rank) - (a.from - a.up.rank))[0];
    const passed = rows.filter((r) => r.rank > p.up.rank && r.rank <= p.from && r.u.id !== p.up.u.id);
    const run = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); clearTimeout(el['_' + cls]); el['_' + cls] = setTimeout(() => el.classList.remove(cls), 2700); };
    run(p.el, 'ovt-up');
    passed.forEach((r) => run(rowEls[key + r.u.id], 'ovt-down'));
  }
  // the floating table moves once at a time: a change that arrives while a move is still playing waits for it to end,
  // and then the table goes straight to the newest order (in-between orders are skipped, so nobody passes and passes back)
  const BD = { rows: null, t: 0 };
  function boardDraw(rows) {
    const b = $('ovBoard'); BD.rows = rows; if (!b) return;
    if ([...b.querySelectorAll('.row')].some((e) => e.classList.contains('ovt-up') || e.classList.contains('ovt-down'))) {
      if (!BD.t) BD.t = setTimeout(() => { BD.t = 0; boardDraw(BD.rows); }, 300);
      return;
    }
    drawBoard(rows, b, true, ROWS[LAYOUT] || 8); b.style.height = Math.min(rows.length, ROWS[LAYOUT] || 8) * 50 - 6 + 'px';
  }
  function tween(el, from, to) {
    if (Math.abs(from - to) < 0.005) { const v = fmt(to); if (el.textContent !== v) el.textContent = v; return; }
    const t0 = performance.now(), D = 1400;
    const step = (t) => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  const teamHtml = (name, logo, cls) => `<div class="team ${cls}">${logo ? `<img src="${logo}" alt="">` : ''}<span>${he(name)}</span></div>`;
  function matchRow(L, focus) {
    return `<div class="mrow${focus ? ' focus' : ''}" data-id="${L.m.id}" tabindex="${PANEL ? -1 : 0}"><span class="minute">${L.minute}</span>${teamHtml(L.m.team_a, L.m.team_a_logo, 'home')}<div class="score">${L.b} - ${L.a}</div>${teamHtml(L.m.team_b, L.m.team_b_logo, 'away')}</div>`;
  }
  function drawMatches() {
    const box = PANEL ? $('pMatch') : $('matchList');
    if (!live.length) { box.innerHTML = PANEL ? '' : '<div class="empty">אין משחקים חיים כרגע<br>אפשר לראות איך זה נראה בזמן משחק: הגדרות ← מצב תצוגה ← הדגמה</div>'; return; }
    const list = PANEL ? live.filter((L) => L.m.id === S.focusId).slice(0, 1) : live;
    const had = document.activeElement?.dataset?.id;
    box.innerHTML = list.map((L) => matchRow(L, L.m.id === S.focusId)).join('');
    box.querySelectorAll('.mrow').forEach((el) => {
      const pick = () => { S.focusId = el.dataset.id; S.focusPinned = Date.now(); render(); };
      el.addEventListener('click', pick); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      el.addEventListener('focus', pick);
      if (had && el.dataset.id === had) el.focus({ preventScroll: true });
    });
  }
  function drawPreds(rows) {
    const L = live.find((x) => x.m.id === S.focusId);
    if (!L) { $('focusMatch').innerHTML = ''; $('predList').innerHTML = '<div class="empty">כאן יופיע מה כל אחד ניחש למשחק החי, ומה הוא מרוויח ממנו עכשיו</div>'; return; }
    $('focusMatch').innerHTML = `<div class="fm">${teamHtml(L.m.team_a, L.m.team_a_logo, 'home')}<div class="score">${L.b} - ${L.a}</div>${teamHtml(L.m.team_b, L.m.team_b_logo, 'away')}</div>`;
    const list = rows.map((r) => ({ r, x: r.per.find((e) => e.L.m.id === L.m.id) })).filter((o) => o.x)
      .sort((a, b) => b.x.s.total - a.x.s.total || a.r.rank - b.r.rank);
    $('predList').innerHTML = list.map(({ r, x }) => `<div class="prow ${x.s.exact ? 'exact' : x.s.dir ? 'dir' : 'miss'}"><span class="pn">${r.u.name}</span><span class="ps">${x.p.predicted_score_b} - ${x.p.predicted_score_a}</span><span class="pp">${x.s.total ? '+' + fmt(x.s.total) : '0.00'}</span></div>`).join('')
      || '<div class="empty">אף אחד לא ניחש את המשחק הזה</div>';
  }

  // a participant's card: what they predicted in each live match and what it earns now
  function openPlayer(uid) {
    const r = lastRows.find((x) => x.u.id === uid); if (!r) return;
    let m = $('playerCard');
    if (!m) { m = document.createElement('div'); m.id = 'playerCard'; document.getElementById('stage').appendChild(m); }
    m.innerHTML = `<div class="pc-box"><div class="pc-head"><div class="rk"><b>${r.rank}</b></div><div class="pc-name">${r.u.name}</div><div class="pc-pts">${fmt(r.total)}</div></div>
      <div class="pc-sub">לפני הערב ${fmt(r.base)} · הערב <span class="g">+${fmt(r.bonus)}</span> · ${r.exact} מדויקות</div>
      <div class="pc-list">${r.per.map((e) => `<div class="prow ${e.s.exact ? 'exact' : e.s.dir ? 'dir' : 'miss'}"><span class="pn">${he(e.L.m.team_a)} - ${he(e.L.m.team_b)} <small dir="ltr">(${e.L.a} - ${e.L.b})</small></span><span class="ps">${e.p.predicted_score_b} - ${e.p.predicted_score_a}</span><span class="pp">+${fmt(e.s.total)}</span></div>`).join('') || '<div class="empty">אין ניחושים למשחקים החיים</div>'}</div>
      <button class="btn" id="pcClose">סגור</button></div>`;
    m.className = 'show';
    const back = document.activeElement;
    const close = () => { m.className = ''; back && back.focus && back.focus(); };
    $('pcClose').onclick = close; $('pcClose').focus();
    m.onkeydown = (e) => { if (e.key === 'Escape' || e.key === 'Backspace' || e.keyCode === 4) { e.preventDefault(); close(); } };
  }

  // ── the floating screen: 10 layouts of table + live scores over the broadcast ──
  // scores here are logos only (home on the right, each number beside its own team)
  const scoreChip = (L) => `<div class="sc"><img src="${L.m.team_a_logo || ''}" alt=""><span class="mid"><i>${L.minute}</i><b>${L.b} - ${L.a}</b></span><img src="${L.m.team_b_logo || ''}" alt=""></div>`;
  const NAMES = ['', 'טבלה + תוצאות צמודות, פינה ימנית', 'טבלה משמאל · תוצאות מימין', 'טבלה מימין · פס תוצאות בתחתית', 'פס תוצאות למעלה · טבלה בפינה הימנית התחתונה',
    'טבלה בפינה השמאלית התחתונה · תוצאות בפינה הימנית התחתונה', 'טור אחד מימין: טבלה ומתחתיה תוצאות', 'תוצאות משמאל · טבלה מימין', 'פס אחד בתחתית: טבלה בשורה + תוצאות',
    'כרטיס אחד מתחלף: טבלה ↔ תוצאות', 'מינימלי: 5 ראשונים + תוצאות בשורה אחת'];
  const ROWS = { 99: HIDE === 'top3' || HIDE === 'rotate' ? 4 : PIP ? 7 : SPOS === 'in' ? 6 : 7, 1: 8, 2: 8, 3: 7, 4: 5, 5: 5, 6: 6, 7: 8, 9: 7, 10: 5, 12: 7, 13: 7, 14: 7, 15: 5, 16: 7, 17: 5, 18: 7, 19: 3, 20: 6, 21: 7, 22: 7 };
  function buildOverlay() {
    const ov = $('ov'); ov.className = 'L' + LAYOUT + (SCORES ? '' : ' no-scores');
    const table = `<div class="ov-card ov-table"><div class="ov-head"><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>LIVE</b><span class="ov-tag" id="ovTag"></span></div><div class="board compact" id="ovBoard"></div><div class="ov-need" id="ovNeed"></div></div>`;
    const scores = (dir) => `<div class="ov-card ov-scores ${dir}" id="ovScores"></div>`;
    const sbTable = sbTableTpl();
    if (LAYOUT === 99 && HIDE === 'rotate') { ov.innerHTML = `<div class="grp ${['bandT', 'bandB', 'tc', 'bc'].includes(TPOS) ? 'tr' : TPOS} flip"><div class="face" id="faceA">${table}</div><div class="face" id="faceB">${scores('col')}</div></div>`; return; }
    if (LAYOUT === 99 && VIEW !== 'split') { ov.innerHTML = oneCardHtml(); return; }
    if (LAYOUT === 99) { ov.innerHTML = placeOverlay(table, sbTable, scores) + (HIDE === 'tab' ? `<div class="grp ${['tr', 'tl', 'br', 'bl', 'mr', 'ml'].includes(TPOS) ? TPOS : 'tr'} tabgrp"><div class="ov-card ov-tab" id="ovTab"></div></div>` : ''); return; }
    ov.innerHTML = {
      1: `<div class="grp tr">${scores('col')}${table}</div>`,
      2: `<div class="grp tl">${table}</div><div class="grp tr">${scores('col')}</div>`,
      3: `<div class="grp tr">${table}</div><div class="grp bottom">${scores('hrow')}</div>`,
      4: `<div class="grp top">${scores('hrow')}</div><div class="grp br">${table}</div>`,
      5: `<div class="grp bl">${table}</div><div class="grp br">${scores('hrow wrap')}</div>`,
      6: `<div class="grp tr colstack">${table}${scores('grid')}</div>`,
      7: `<div class="grp tl">${scores('col')}</div><div class="grp tr">${table}</div>`,
      8: `<div class="grp bottom band"><div class="ov-card ov-band" id="ovBand"></div>${scores('hrow')}</div>`,
      11: `<div class="grp topband band"><div class="ov-card ov-band" id="ovBand"></div>${scores('hrow')}</div>`,
      12: `<div class="grp tl">${table}</div><div class="grp bottom">${scores('hrow')}</div>`,
      9: `<div class="grp tr flip"><div class="face" id="faceA">${table}</div><div class="face" id="faceB">${scores('col')}</div></div>`,
      10: `<div class="grp tr mini">${table.replace('</div><div class="board', `</div><div class="ov-scores hrow tiny" id="ovScores"></div><div class="board`)}</div>`,
      // 13-22: the second set — the app's compact scoreboard inside the table card, corners, and the middle of the edges
      13: `<div class="grp tr">${sbTable}</div>`,
      14: `<div class="grp tl">${sbTable}</div>`,
      15: `<div class="grp br">${sbTable}</div>`,
      16: `<div class="grp tl">${table}${scores('col')}</div>`,
      17: `<div class="grp br">${scores('col')}${table}</div>`,
      18: `<div class="grp ml">${table}</div><div class="grp mr">${scores('col')}</div>`,
      19: `<div class="grp tr mini3">${sbTable}</div>`,
      20: `<div class="grp tl">${table}</div><div class="grp br">${scores('hrow wrap')}</div>`,
      21: `<div class="grp tl">${scores('hrow wrap')}</div><div class="grp tr">${table}</div>`,
      22: `<div class="grp ml">${scores('col')}</div><div class="grp mr">${table}</div>`,
    }[LAYOUT] || '';
  }
  // layout 99: the table and the scores each where the settings put them.
  // Positions: tr mr br tc (top centre) tl ml bl bc (bottom centre); the table also bandT / bandB,
  // the scores also "in" (the app's scoreboard inside the table card) and "side" (attached to the table).
  // Scores at top / bottom centre are a strip in one row; anywhere else a column.
  const OLD_SPOS = { top: 'tc', bottom: 'bc', right: 'mr', left: 'ml' }; // values saved by the earlier version
  function placeOverlay(table, sbTable, scores) {
    if (!PIP) {
      if (TPOS === 'bc') table = '<div class="ov-card ov-band chips" id="ovBand"></div>';
      if (SPOS === TPOS) return `<div class="grp ${TPOS} stack">${scores(TPOS === 'bc' ? 'hrow' + (TICKER ? ' ticker' : '') : 'col')}${table}</div>`;
      return `<div class="grp ${TPOS}">${table}</div><div class="grp ${SPOS}${TICKER && SPOS === 'bc' ? ' tick' : ''}">${SPOS === 'bc' ? scores('hrow' + (TICKER ? ' ticker' : '')) : scores('col')}</div>`;
    }
    const S = OLD_SPOS[SPOS] || SPOS, T = TPOS;
    const shape = (p) => (p === 'tc' || p === 'bc' ? scores('hrow' + (TICKER && (p === 'bc' || p === 'tc') ? ' ticker' : '')) : scores('col'));
    if (T === 'bandT' || T === 'bandB') {
      const edge = T === 'bandT' ? 'tc' : 'bc';
      const together = S === 'in' || S === 'side' || S === edge;
      let out = `<div class="grp ${T === 'bandT' ? 'topband' : 'bottom'} band"><div class="ov-card ov-band" id="ovBand"></div>${together ? scores('hrow' + (TICKER ? ' ticker' : '')) : ''}</div>`;
      if (!together) out += `<div class="grp ${S}">${shape(S)}</div>`;
      return out;
    }
    if (S === 'in') return `<div class="grp ${T}">${sbTable}</div>`;
    // attached (or asked for the table's own spot): one group, the scores on the side facing the screen's middle
    if (S === 'side' || S === T) {
      if (T === 'tc' || T === 'bc') return `<div class="grp ${T}">${table}${scores('hrow')}</div>`;
      return `<div class="grp ${T}">${T[1] === 'r' ? table + scores('col') : scores('col') + table}</div>`;
    }
    return `<div class="grp ${T}">${table}</div><div class="grp ${S}${TICKER && (S === 'bc' || S === 'tc') ? ' tick' : ''}">${shape(S)}</div>`;
  }
  // ── one card (settings "how it shows"): a cube of four sides — the matches, the predictions, the table, the matches again.
  // Quiet: the matches (cube) or only a small clock with the minute (clock). A goal: the match's row lights up and its digit turns gold,
  // the cube turns to what everyone predicted, then to the table, which moves, then back to the matches (the clock folds away).
  const OC = { goal: null, lock: false, preds: '' };
  const ocBig = (L, inner) => `<div class="gl-big"><span class="gl-ls"><img src="${L.m.team_a_logo || ''}" alt=""><b class="gl-sc">${inner}</b><img src="${L.m.team_b_logo || ''}" alt=""></span><div class="gl-who"><span class="gm-who">${BM} ${scorerOf(L) || ''}</span></div></div>`;
  function oneCardHtml() {
    const tableFace = `<div class="ov-card ov-table oc-face oc-t" style="--k:1"><div class="ov-head"><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>LIVE</b><span class="ov-tag" id="ovTag"></span></div><div class="board compact" id="ovBoard"></div><div class="ov-need" id="ovNeed"></div></div>`;
    return `<div class="grp ${TPOS} has-table oc ocv-${HIDDEN ? 'clock ocv-hidden' : VIEW}">${FOLD ? `<div class="ov-card oc-pill px-${PILL}" id="ocPill"></div>` : ''}<div class="oc-pers"><div class="oc-cube" id="ocCube"><div class="ov-card oc-face oc-m oc-m0" style="--k:0" id="ocM0"></div>${tableFace}<div class="ov-card oc-face oc-m" style="--k:2" id="ocM3"></div></div></div></div>`;
  }
  function drawOneCard() {
    if (!$('ocM0')) return;
    // before kickoff (nothing live yet): tonight's matches and the predictions, the card open; once a match starts it becomes the turning card
    const grp = $('ocM0').closest('.grp'), night = !live.length && upcomingNight();
    grp.classList.toggle('oc-pre', !!night);
    if (night) {
      const mine = MINE && S.meId ? mineOcHtml() : '';
      const html = mine || `<div class="ov-head"><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>הערב</b></div>` + night.list.map((m) => `<div class="gm-r oc-mr"><div class="gm-k oc-mn"><span>${new Date(m.match_date).toTimeString().slice(0, 5)}</span></div><div class="gm-k oc-pl"${crBg(m)}><span class="gm-ls"><img src="${m.team_a_logo || ''}" alt=""><b class="oc-sc">–</b><img src="${m.team_b_logo || ''}" alt=""></span></div></div>`).join('');
      if (OC.html !== html) { OC.html = html; $('ocM0').innerHTML = html; $('ocM3').innerHTML = html; }
      return;
    }
    const g0 = OC.goal, g2 = OC.goal2;
    const rows = live.map((L) => {
      const g = g0 && g0.L.m.id === L.m.id ? g0 : g2 && g2.L.m.id === L.m.id ? g2 : g0;
      const hit = !!g && g.L.m.id === L.m.id;
      // a goal still waiting its turn keeps the score from before it, so its digit turns when its own moment comes
      const wq = !hit && GM.queue.find((x) => x.L.m.id === L.m.id), cur = wq ? wq.was : L;
      const st = L.st === 'HT' || L.st === 'FT' ? `<span class="oc-st ${L.st}">${L.st}</span>` : L.st === 'STOP' ? '<span class="oc-st STOP">הופסק</span>' : '';
      const dig = (t) => (hit && t === g.L.side ? `<span class="gm-fd"><b class="o">${g.was[t]}</b><b class="n">${g.L[t]}</b></span>` : `<span>${hit ? g.L[t] : cur[t]}</span>`);
      const sc = `${dig('a')} - ${dig('b')}`;
      return `<div class="gm-r oc-mr${hit ? ' goal' : ''}"><div class="gm-k oc-mn"><span>${hit ? g.L.minute : L.minute}</span></div><div class="gm-k oc-pl"${crBg(L.m)}><span class="gm-ls"><img src="${L.m.team_a_logo || ''}" alt=""><b class="oc-sc">${sc}</b><img src="${L.m.team_b_logo || ''}" alt=""></span></div>${st}${hit ? ocBig(g.L, sc) : ''}</div>`;
    }).join('');
    const clk = ocClock();
    const html = `<div class="ov-head"><b class="oc-clk">${clk}</b><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>LIVE</b></div>` + (rows || '<div class="oc-none">אין משחקים חיים כרגע</div>') + (g0 && OC.preds ? `<div class="gl-preds">${OC.preds}</div>` : '');
    // written only when it changed: a write makes the TV redraw the card
    // while a goal plays out the side isn't rewritten (a rewrite restarts what is moving); only the clock changes
    if (OC.lock) { document.querySelectorAll('.oc-clk').forEach((e) => { if (e.textContent !== clk) e.textContent = clk; }); }
    else if (OC.html !== html) { OC.html = html; $('ocM0').innerHTML = html; $('ocM3').innerHTML = html; }
    if (!GM.busy && !OC.lock) ocSize();
    if ($('ocPill')) {
      const p = pillHtml(clk);
      if ($('ocPill').innerHTML !== p) { $('ocPill').innerHTML = p; pillOutline(); }
    }
  }
  // one size for the card in every state: the height the tallest of them needs — the matches with a goal opened,
  // the score at the top with everyone's predictions under it, the table — so the card never grows or shrinks
  function ocSize() {
    const grp = document.querySelector('.grp.oc'), m = $('ocM0'), t = grp && grp.querySelector('.oc-t'); if (!m || !t || !m.offsetWidth) return;
    const bottom = (face) => { const last = [...face.children].filter((e) => e.offsetHeight).pop(); return last ? last.offsetTop + last.offsetHeight : 0; };
    const head = m.querySelector('.ov-head'), headEnd = head ? head.offsetTop + head.offsetHeight + parseFloat(getComputedStyle(head).marginBottom || 0) : 50;
    const people = Math.min(Object.keys(S.users).length, ROWS[LAYOUT] || 7);
    const h = Math.ceil(Math.max(bottom(m) + (112 - 44), headEnd + 112 + 10 + people * 50, bottom(t)) + 14);
    const v = h + 'px'; if (grp.style.getPropertyValue('--ocH') !== v) grp.style.setProperty('--ocH', v);
  }
  // the one clock at the top: the minute most of the matches still being played are at (45+2, 90+3 included);
  // a match at half time or already over doesn't hold it back; only when none is playing it shows HT / FT
  function ocClock() {
    if (S.stale) return 'אין עדכון';
    const playing = live.filter((L) => L.st !== 'HT' && L.st !== 'FT' && L.st !== 'STOP'), pool = (playing.length ? playing : live).map((L) => L.minute);
    return pool.sort((x, y) => pool.filter((m) => m === y).length - pool.filter((m) => m === x).length || (parseInt(y, 10) || 0) - (parseInt(x, 10) || 0))[0] || '';
  }
  // the live order as it was before goals still to be shown, so the table moves for one goal at a time
  const asOf = (pending) => live.map((x) => { const p = pending.find((e) => e.L.m.id === x.m.id); return p ? { ...x, a: p.was.a, b: p.was.b } : x; });
  function pillHtml(clk, kind = PILL, list = live, preview = false) {
    const stale = !preview && S.stale;
    const dot = '<span class="dot"></span>', k = Math.min(1, (parseInt(clk, 10) || 0) / 90);
    if (kind === 'ball' && !stale) return '<img class="px-solo" src="img/ucl-ball.png" alt="">';
    if (kind === 'live' && !stale) return '<span class="px-live">LIVE</span>';
    if (kind === 'ticker' && !stale && list.length) return `<span class="px-mq"><span>${list.concat(list).map((L) => `<img src="${L.m.team_a_logo || ''}" alt=""><b>${L.b} - ${L.a}</b><img src="${L.m.team_b_logo || ''}" alt="">`).join('<u></u>')}</span></span>`;
    if (kind === 'big' && !stale && /\d/.test(clk)) return `<b class="px-huge">${clk.replace("'", '')}</b>`;
    if (kind === 'rotate' && !stale && list.length) { const L = list[Math.floor(Date.now() / 4000) % list.length]; return `<span class="px-ls"><img src="${L.m.team_a_logo || ''}" alt=""><b class="px-sc">${L.b} - ${L.a}</b><img src="${L.m.team_b_logo || ''}" alt=""></span>`; }
    if (stale || !/\d/.test(clk) || kind === 'min' || kind === 'none') return `${dot}<b>${clk || 'LIVE'}</b>`;
    if (kind === 'ring') { const C = 2 * Math.PI * 17, t = clk.replace("'", ''); return `<span class="px-ring"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" class="bg"/><circle cx="20" cy="20" r="17" class="fg" stroke-dasharray="${(C * k).toFixed(1)} ${C.toFixed(1)}"/></svg><b${t.length > 3 ? ' class="sm"' : ''}>${t}</b></span>`; }
    return `<span class="px-prog"><span>${dot}<b>LIVE</b></span><i style="--k:${k.toFixed(3)}"></i></span>`;
  }
  // the clock's exact outline inside the card, so the card's glass grows out of it and shrinks back onto it
  function pillOutline() {
    const pill = $('ocPill'), pers = pill && pill.parentNode.querySelector('.oc-pers'); if (!pers || !pers.offsetWidth) return;
    const a = pers.getBoundingClientRect(), b = pill.getBoundingClientRect(), k = a.width / parseFloat(getComputedStyle(pers).width) || 1, px = (n) => Math.max(0, n / k).toFixed(1) + 'px';
    const v = { '--cT': px(b.top - a.top), '--cR': px(a.right - b.right), '--cB': px(a.bottom - b.bottom), '--cL': px(b.left - a.left), '--cRad': px(b.height / 2) };
    Object.entries(v).forEach(([n, x]) => { if (pers.style.getPropertyValue(n) !== x) pers.style.setProperty(n, x); });
  }
  // a match row shows its two crests large and bright behind the score (home on the left, away on the right, as the score reads)
  const crBg = (m) => (m.team_a_logo && m.team_b_logo ? ` style="--rl:url('${m.team_a_logo}');--rr:url('${m.team_b_logo}')"` : '');
  async function ocMoment(L, was) {
    const g = document.querySelector('.grp.oc'); if (!g || q.get('gm') === '0') return;
    // goals at the same time: one at a time, each with its own moment and its own move in the table, in the order they came
    if (GM.busy) { GM.queue.push({ L, was }); return; }
    GM.busy = true; GM.rows = GM.rows || compute(asOf([{ L, was }, ...GM.queue])); OC.goal = { L, was }; OC.goal2 = null; OC.html = '';
    await new Promise((res) => setTimeout(res, 80));  // a goal from the same pass lands in the queue meanwhile
    { const j = GM.queue.findIndex((x) => x.L.m.id !== L.m.id); if (j >= 0) { OC.goal2 = GM.queue.splice(j, 1)[0]; GM.rows = compute(asOf([{ L, was }, OC.goal2, ...GM.queue])); } }
    const cube = $('ocCube'), sign = g.classList.contains('bl') ? 1 : -1;
    const tmp = document.createElement('div'); tmp.innerHTML = OC.goal2 ? gmPairHtml(OC.goal, OC.goal2) : gmPredsHtml(L, was);
    OC.preds = [...tmp.querySelectorAll('.gm-r')].map((e) => e.outerHTML).join('');
    g.classList.toggle('gl-two', !!OC.goal2);
    drawOneCard(); OC.lock = true;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), on = (c) => g.classList.add(c), turn = (i) => cube.style.setProperty('--ry', sign * 90 * i + 'deg');
    if (FOLD && !g.classList.contains('oc-in')) { pillOutline(); if (VIEW === 'clock') { on('oc-alarm'); await wait(1100); g.classList.remove('oc-alarm'); } on('oc-open'); await wait(420); on('oc-in'); await wait(700); }
    on('gl-h'); await wait(1300);                        // a white wave runs along the match's row
    on('oc-digit'); await wait(1100);                    // the digit turns in the row itself (the row stays the same row throughout)
    // the other matches are drawn into the goal one after another, then the goal rises to the top (the score box, the predictions open under it)
    { const M = $('ocM0'), grs = [...M.querySelectorAll('.oc-mr.goal')], gr = grs[0], rows = [...M.querySelectorAll('.oc-mr:not(.goal)')];
      if (gr) {
        const cen = (r) => r.offsetTop + r.offsetHeight / 2, gc = grs.reduce((n, x) => n + cen(x), 0) / grs.length, y0s = grs.map((x) => x.offsetTop);
        g.classList.add('nt'); on('gl-up'); void g.offsetWidth; const y1s = grs.map((x) => x.offsetTop); g.classList.remove('gl-up'); void g.offsetWidth; g.classList.remove('nt');
        const far = Math.max(1, ...rows.map((r) => Math.abs(cen(r) - gc)));
        const an = rows.map((r) => r.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${gc - cen(r)}px) scale(.25)`, opacity: 0 }], { duration: 420, delay: (Math.abs(cen(r) - gc) / far) * 160, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' }));
        grs.forEach((x, k) => an.push(x.animate([{ transform: 'none' }, { transform: 'scale(1.04)', offset: .35 }, { transform: `translateY(${y1s[k] - y0s[k]}px)` }], { duration: 700, delay: 260 + k * 70, easing: 'cubic-bezier(.45,0,.1,1)', fill: 'forwards' })));
        await Promise.all(an.map((x) => x.finished));
        // the same picture, now laid out: the others folded away, the goal at the top
        g.classList.add('nt'); on('gl-fade'); on('gl-up'); void g.offsetWidth; an.forEach((x) => x.cancel()); g.classList.remove('nt');
      } else { on('gl-fade'); on('gl-up'); }
      await wait(150); }
    on('gl-g'); await wait(450); on('gl-s'); { const gs = [...$('ocM0').querySelectorAll('.oc-mr.goal')]; fillScorer(gs[0] || $('ocM0'), L); if (OC.goal2 && gs[1]) fillScorer(gs[1], OC.goal2.L); } await wait(1700);   // at the top a new cell opens under the row with the scorer
    on('gl-p'); await wait(1000 + (GM.queue.length ? 2500 : GM_HOLD));  // shorter while more goals wait their turn              // everyone's predictions drop open under it, one after another
    // into 3D without animating there: only the turn itself moves (an animated start made the card swell and shrink)
    g.classList.add('nt'); on('oc-3d'); void g.offsetWidth; g.classList.remove('nt'); await wait(60);
    turn(1); await wait(1000);                           // the table…
    // the table goes straight to the real order now, every goal so far counted (as the phone app shows it): no in-between order
    // that the next goal would undo; it then stays as shown until the moment is over
    GM.rows = compute(live); render(); await wait(1500); await tableQuiet(1500);
    g.classList.add('nt'); g.classList.remove('gl-g', 'gl-s', 'gl-fade', 'gl-up', 'gl-p'); void g.offsetWidth; g.classList.remove('nt');
    turn(2); await wait(1100);                           // on to the matches, the new score kept (the third side is the same as the first)
    g.classList.add('nt'); cube.style.setProperty('--ry', '0deg'); g.classList.remove('oc-3d', 'oc-digit', 'gl-h');
    g.classList.remove('gl-two'); OC.lock = false; OC.goal = null; OC.goal2 = null; OC.preds = ''; OC.html = ''; drawOneCard(); void g.offsetWidth; g.classList.remove('nt');
    // the card folds away only after the last goal waiting: between goals in a row it stays open
    if (FOLD && !GM.queue.length) { await wait(1200); pillOutline(); g.classList.remove('oc-in'); await wait(260); g.classList.remove('oc-open', 'oc-alarm'); await wait(900); }
    GM.busy = false;
    if (GM.queue.length) { const n = GM.queue.shift(); await wait(600); ocMoment(n.L, n.was); }  // the next goal waiting
    else { GM.rows = null; render(); }  // nothing waiting: the table follows the live state again
  }

  // the app's live scoreboard strip: a small card per match, home goals on top, a gold top edge after a goal
  const sbTableTpl = () => `<div class="ov-card ov-table sbcard"><div class="ov-head"><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>LIVE</b><span class="ov-tag" id="ovTag"></span></div><div class="sb" id="ovSb"></div><div class="board compact" id="ovBoard"></div><div class="ov-need" id="ovNeed"></div></div>`;
  function sbHtml(list) {
    const cols = list.length; // all matches in one row
    return `<div class="sbg" dir="ltr" style="grid-template-columns:repeat(${Math.max(cols, 1)},minmax(0,1fr))">` + list.map((L) => {
      const lit = Date.now() - (S.flashAt[L.m.id] || 0) < 6000;
      return `<div class="sbc${lit ? ' lit' : ''}"><div class="ln"><img src="${L.m.team_a_logo || ''}" alt=""><b>${L.a}</b></div><div class="ln"><img src="${L.m.team_b_logo || ''}" alt=""><b>${L.b}</b></div></div>`;
    }).join('') + '</div>';
  }
  function drawOverlay(rows) {
    if (!$('ovBoard') && !$('ovBand')) { buildOverlay(); document.querySelectorAll('#ov .grp').forEach((g) => g.classList.toggle('has-table', !!g.querySelector('.ov-table, .ov-band'))); }
    if ($('ovBoard')) boardDraw(rows);
    if ($('ovBand') && $('ovBand').classList.contains('chips')) {
      // each participant a chip like a score chip: the place, the name small on top, the points big, tonight's points beside
      const html = rows.slice(0, ROWS[LAYOUT] || 7).map((r) => `<div class="sc tchip${r.u.id === S.meId ? ' me' : ''}${r.exact ? ' ex' : ''}"><b class="trk">${r.rank}</b><span class="mid"><i>${r.u.name}</i><b>${fmt(r.total)}</b></span>${BONUS && r.bonus ? `<em>+${fmt(r.bonus)}</em>` : ''}</div>`).join('');
      if (S.bandHtml !== html) { S.bandHtml = html; $('ovBand').innerHTML = html; }
    } else if ($('ovBand')) $('ovBand').innerHTML = `<div class="ov-head"><img src="img/ch-trophy.webp" alt=""><span class="dot"></span><b>LIVE</b></div>` +
      rows.slice(0, 6).map((r) => `<div class="bchip${r.exact ? ' ex' : ''}"><span class="brk">${r.rank}</span><span class="bnm">${r.u.name}</span><span class="bpt">${fmt(r.total)}</span></div>`).join('');
    drawOneCard();
    const sc = $('ovScores');
    if (sc && sc.classList.contains('ticker')) {
      // the ticker: just the scores, or each match followed by what everyone predicted for it
      const ids = live.map((L) => L.m.id).join(',') + '|' + TICKMODE, n = live.length;
      const byId = {}; live.forEach((L) => { byId[L.m.id] = L; });
      if (sc.dataset.ids !== ids) {
        const one = live.map((L) => TICKMODE === 'preds'
          ? `<div class="tkm" data-m="${L.m.id}">${scoreChip(L)}${Object.values(S.users).sort((x, y) => x.name.localeCompare(y.name, 'he')).map((u) => { const p = preds[L.m.id + '|' + u.id]; return p ? `<div class="pc" data-m="${L.m.id}" data-u="${u.id}"><span>${u.name}</span><b>${p.predicted_score_b} - ${p.predicted_score_a}</b></div>` : ''; }).join('')}<span class="tsep"></span></div>`
          : scoreChip(L)).join('');
        sc.innerHTML = n ? `<div class="tk-run">${one}${one}${one}</div>` : '';
        sc.dataset.ids = ids;
        const run = sc.querySelector('.tk-run');
        if (run) requestAnimationFrame(() => { run.style.animationDuration = Math.max(20, run.scrollWidth / 3 / 90) + 's'; }); // about 90px a second
      }
      // write only what changed: a text change redraws the whole running strip
      const setT = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
      sc.querySelectorAll('.sc').forEach((c, i) => { const L = live[i % n]; setT(c.querySelector('b'), `${L.b} - ${L.a}`); setT(c.querySelector('i'), L.minute); });
      sc.querySelectorAll('.pc').forEach((c) => {
        const L = byId[c.dataset.m], p = preds[c.dataset.m + '|' + c.dataset.u]; if (!L || !p) return;
        const r = score(p, L.m, L.a, L.b), cls = 'pc ' + (r.exact ? 'exact' : r.dir ? 'dir' : 'miss'); if (c.className !== cls) c.className = cls;
      });
    } else if (sc && TICKMODE === 'preds' && SMODE !== 'icon' && sc.classList.contains('hrow') && sc.closest('.grp.tc, .grp.bc, .grp.band') && live.length) {
      // a strip that doesn't move: one match and everyone's predictions for it, then the next (8 seconds each; a goal holds it)
      const goalNow = live.find((L) => Date.now() - (S.flashAt[L.m.id] || 0) < 12000);
      const L = goalNow || live[Math.floor(Date.now() / 8000) % live.length];
      const chips = Object.values(S.users).sort((x, y) => x.name.localeCompare(y.name, 'he')).map((u) => {
        const p = preds[L.m.id + '|' + u.id]; if (!p) return '';
        const r = score(p, L.m, L.a, L.b);
        return `<div class="pc ${r.exact ? 'exact' : r.dir ? 'dir' : 'miss'}"><span>${u.name}</span><b>${p.predicted_score_b} - ${p.predicted_score_a}</b></div>`;
      }).join('');
      const fresh = sc.dataset.pm !== L.m.id; sc.dataset.pm = L.m.id;
      sc.innerHTML = `<div class="pgm${fresh ? ' enter' : ''}">${scoreChip(L).replace('class="sc"', `class="sc${goalNow ? ' lit' : ''}"`)}<span class="tsep"></span>${chips}</div>`;
    } else if (sc && SMODE === 'icon' && live.length) {
      const fresh = q.get('peek') === '0' ? [] : live.filter((L) => Date.now() - (S.flashAt[L.m.id] || 0) < PEEK_MS); // peek=0: stay quiet (pictures)
      sc.classList.add('iconmode');
      // quiet: a match clock (the minute most matches are at), like the clock in a broadcast
      if (!fresh.length) { const mins = live.map((L) => L.minute), clock = mins.sort((x, y) => mins.filter((m) => m === y).length - mins.filter((m) => m === x).length)[0]; sc.innerHTML = `<div class="sc-icon clock"><span class="ball">⏱</span><b>${clock}</b><span class="dot"></span></div>`; }
      else {
        const g = fresh[fresh.length - 1], who = scorerOf(g);
        const cap = `<div class="scorer">${BM} ${who ? `<b>${who}</b>` : 'שער'}${g.goalMin ? ` · ${g.goalMin}'` : ''} · ${he(g.side === 'b' ? g.m.team_b : g.m.team_a)}</div>`;
        sc.innerHTML = GOALSHOW === 'all'
          ? live.map((L) => scoreChip(L).replace('class="sc"', `class="sc${fresh.includes(L) ? ' lit' : ''}"`)).join('') + cap
          : scoreChip(g).replace('class="sc"', 'class="sc big1 lit"') + cap;
      }
    } else if (sc && ONE && live.length) {
      // one match, bigger: the one with a fresh goal, else each in turn for 6 seconds
      const goalNow = live.find((L) => Date.now() - (S.flashAt[L.m.id] || 0) < 12000);
      const L = goalNow || live[Math.floor(Date.now() / 6000) % live.length];
      sc.classList.add('one');
      sc.innerHTML = scoreChip(L).replace('class="sc"', `class="sc big1${goalNow ? ' lit' : ''}"`) + (goalNow && scorerOf(L) ? `<div class="scorer">${BM} <b>${scorerOf(L)}</b>${L.goalMin ? ` · ${L.goalMin}'` : ''}</div>` : '');
    } else if (sc) sc.innerHTML = live.map(scoreChip).join('');
    if ($('ovNeed')) $('ovNeed').innerHTML = needHtml(rows);
    const card = $('ovBoard') && $('ovBoard').closest('.ov-table');
    if (card) {
      const on = mineActive(); card.classList.toggle('mine-mode', on);
      let mc = card.querySelector('.mine-wrap'); if (!mc) { mc = document.createElement('div'); mc.className = 'mine-wrap'; card.appendChild(mc); }
      mc.innerHTML = on ? mineHtml() : '';
    }
    if ($('ovTab')) { const me = rows.find((r) => r.u.id === S.meId), top = rows[0]; $('ovTab').innerHTML = `<span class="dot"></span><b>LIVE</b>` + (me ? `<span>אתה במקום <b>${me.rank}</b></span><span class="tp">${fmt(me.total)}</span>` : top ? `<span>1. ${top.u.name}</span><span class="tp">${fmt(top.total)}</span>` : ''); }
    if ($('ovSb')) $('ovSb').innerHTML = SCORES && live.length ? sbHtml(live) : '';
    if ($('ovTag')) $('ovTag').textContent = ''; // no demo tag in the header: the minute keeps its place
    if ($('faceA') && (LAYOUT === 9 || HIDE === 'rotate')) { const showB = SCORES && live.length && Math.floor(Date.now() / 8000) % 2 === 1; $('faceA').classList.toggle('off', !!showB); $('faceB').classList.toggle('off', !showB); }
    // measuring forces a layout: only when what's on screen changed (or every 10 seconds), not every second
    const sig = live.map((L) => L.m.id).join() + '|' + rows.map((r) => r.u.id).join() + '|' + innerWidth;
    if (S.fitSig !== sig || Date.now() - (S.fitAt || 0) > 10000) { S.fitSig = sig; S.fitAt = Date.now(); keepApart(); fitStrips(); }
    drawEdge(rows);
  }
  // quiet state "a line at the screen's edge" (ט26): a thin rail on the table's side; a tick per participant
  // in table order (top = first), yours gold; it slides when your place changes. The table opens on a change.
  function drawEdge(rows) {
    if (HIDE !== 'edge') return;
    let el = $('edgeLine');
    if (!el) { el = document.createElement('div'); el.id = 'edgeLine'; el.className = 'edgeline ' + (TPOS[1] === 'l' || TPOS === 'ml' ? 'left' : 'right'); $('ov').appendChild(el); }
    const n = rows.length, at = (rank) => (n > 1 ? 8 + ((rank - 1) / (n - 1)) * 84 : 50);
    if (el.childElementCount !== n + 1) el.innerHTML = rows.map(() => '<i class="tk"></i>').join('') + '<i class="mk"></i>';
    const ticks = el.querySelectorAll('.tk');
    rows.forEach((r, i) => { ticks[i].style.top = at(r.rank) + '%'; ticks[i].classList.toggle('lead', r.rank === 1); });
    const me = rows.find((r) => r.u.id === S.meId), mk = el.querySelector('.mk');
    mk.style.display = me ? '' : 'none';
    if (me) mk.style.top = at(me.rank) + '%';
  }
  function fitStrips() {
    const k = $('stage').getBoundingClientRect().width / 1920, GAP = 18, EDGE = 28;
    const tb = document.querySelector('#ov .ov-table, #ov .ov-band');
    document.querySelectorAll('#ov .grp.tick').forEach((g) => {
      // always clear of the screen's sides (the broadcast's own score, the corners): about a sixth in from each side
      const BASE = 330;
      g.style.left = BASE + 'px'; g.style.right = BASE + 'px';
      if (!tb || tb.closest('.grp') === g) return;
      const a = tb.getBoundingClientRect(), b = g.getBoundingClientRect();
      if (!(a.top < b.bottom && b.top < a.bottom)) return;            // the table isn't on the ticker's level
      // the same distance on both sides: the ticker ends as far from the other edge as it ends from the table
      const inset = Math.max(BASE, Math.round((a.left + a.right) / 2 / k > 960 ? 1920 - a.left / k + GAP : a.right / k + GAP));
      g.style.left = g.style.right = inset + 'px';
    });
    // a one-row strip (not a ticker) wider than the screen shrinks to fit
    document.querySelectorAll('#ov .grp.tc .ov-scores.hrow:not(.ticker), #ov .grp.bc .ov-scores.hrow:not(.ticker)').forEach((sc) => {
      const max = (1920 - 2 * EDGE) * k, w = sc.getBoundingClientRect().width;
      if (w > max) sc.style.zoom = (parseFloat(sc.style.zoom) || parseFloat(getComputedStyle(sc).zoom) || 1) * (max / w) * 0.98;
    });
  }
  // When the table and the scores share an edge and the sizes are large, they could cover each other:
  // the scores shrink step by step (to half at most) until they clear the table.
  function keepApart() {
    const sc = $('ovScores'), tb = document.querySelector('#ov .ov-table, #ov .ov-band');
    if (!sc || !tb || sc.closest('.grp') === tb.closest('.grp') || sc.classList.contains('ticker')) return;
    const hit = () => { const a = tb.getBoundingClientRect(), b = sc.getBoundingClientRect(); return b.width > 0 && a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2; };
    const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ovsc')) || 0.82;
    let z = parseFloat(sc.style.zoom) || base;
    for (let i = 0; i < 12 && hit() && z > base * 0.5; i++) { z *= 0.92; sc.style.zoom = z; }
    if (!hit()) return;
    // still in the way (a big table and a column on its own side): the column moves off the table, below or above it
    const g = sc.closest('.grp'), k = $('stage').getBoundingClientRect().width / 1920, a = tb.getBoundingClientRect();
    g.style.translate = '0 0';
    if ((a.top + a.bottom) / 2 / k < 540) { g.style.top = Math.round(a.bottom / k + 12) + 'px'; g.style.bottom = 'auto'; }
    else { g.style.top = 'auto'; g.style.bottom = Math.round(1080 - a.top / k + 12) + 'px'; }
  }

  // ── "my predictions tonight": before kickoff, what you predicted for each match of the night ──
  function upcomingNight() {
    const now = Date.now(), soon = (S.matches || []).filter((m) => !m.is_finished && new Date(m.match_date).getTime() > now - 3 * 3600e3);
    if (!soon.length) return null;
    const first = new Date(soon[0].match_date).getTime();
    if (first - now > 12 * 3600e3 && q.get('pre') !== '1') return null;
    const day = soon[0].match_date.slice(0, 10);
    return { first, list: soon.filter((m) => m.match_date.slice(0, 10) === day) };
  }
  function mineActive() {
    if (!MINE || !S.meId) return false;
    if (q.get('pre') === '1') return true;
    return !live.length && !!upcomingNight();
  }
  async function loadMine() {
    const night = upcomingNight(); if (!night) return;
    if (S.mineAt && Date.now() - S.mineAt < 300000 && S.mineIds === night.list.map((m) => m.id).join()) return;
    S.mineAt = Date.now(); S.mineIds = night.list.map((m) => m.id).join();
    try { S.minePreds = await loadPreds(night.list.map((m) => m.id)); render(); } catch (e) { S.mineAt = 0; }
  }
  function mineHtml() {
    const night = upcomingNight(); if (!night) return '';
    if (!S.minePreds) { loadMine(); return ''; }
    loadMine();
    const left = Math.max(0, Math.round((night.first - Date.now()) / 1000));
    const clock = [Math.floor(left / 3600), Math.floor(left % 3600 / 60), left % 60].map((x) => String(x).padStart(2, '0')).join(':');
    let missing = [];
    const rowsHtml = night.list.map((m) => {
      const p = S.minePreds[m.id + '|' + S.meId];
      if (!p) missing.push(he(m.team_a) + ' · ' + he(m.team_b));
      const t = new Date(m.match_date).toTimeString().slice(0, 5);
      return `<div class="mm${p ? '' : ' miss'}"><span class="t"><img src="${m.team_a_logo || ''}" alt="">${he(m.team_a)}</span><b class="d sc">${p ? p.predicted_score_a + ' - ' + p.predicted_score_b : '?'}</b><span class="t a">${he(m.team_b)}<img src="${m.team_b_logo || ''}" alt=""></span><span class="tm">${t}</span></div>`;
    }).join('');
    return `<div class="mine"><div class="mh"><b>הניחושים שלי הערב</b></div><div class="cd">עד שריקת הפתיחה <span class="d">${clock}</span></div>${rowsHtml}${missing.length ? `<div class="warn">${missing.length === 1 ? 'חסר לך ניחוש: ' + missing[0] : 'חסרים לך ' + missing.length + ' ניחושים'}</div>` : ''}</div>`;
  }

  // the floating card's "my predictions tonight": the very same rows as the live results (kick-off time, crests behind the score),
  // the score being my prediction
  function mineOcHtml() {
    const night = upcomingNight(); if (!night) return '';
    if (!S.minePreds) { loadMine(); return ''; }
    loadMine();
    const left = Math.max(0, Math.round((night.first - Date.now()) / 1000));
    const clock = [Math.floor(left / 3600), Math.floor(left % 3600 / 60), left % 60].map((x) => String(x).padStart(2, '0')).join(':');
    const missing = [];
    const rows = night.list.map((m) => {
      const p = S.minePreds[m.id + '|' + S.meId];
      if (!p) missing.push(he(m.team_a) + ' · ' + he(m.team_b));
      const t = new Date(m.match_date).toTimeString().slice(0, 5);
      return `<div class="gm-r oc-mr${p ? '' : ' miss'}"><div class="gm-k oc-mn"><span>${t}</span></div><div class="gm-k oc-pl"${crBg(m)}><span class="gm-ls"><img src="${m.team_a_logo || ''}" alt=""><b class="oc-sc">${p ? p.predicted_score_a + ' - ' + p.predicted_score_b : '?'}</b><img src="${m.team_b_logo || ''}" alt=""></span></div></div>`;
    }).join('');
    return `<div class="ov-head mine-h"><b>הניחושים שלי הערב</b></div><div class="mine-cd">עד שריקת הפתיחה <b>${clock}</b></div>` + rows +
      (missing.length ? `<div class="mine-warn">${missing.length === 1 ? 'חסר לך ניחוש: ' + missing[0] : 'חסרים לך ' + missing.length + ' ניחושים'}</div>` : '');
  }

  // ── "who am I" and "what do I need" ──
  function resolveMe(rows) {
    if (!OV && !q.get('me')) { const saved = window.Android && Android.getPref ? Android.getPref('me', '') : (window.__me || ''); if (!saved) { S.meId = null; return; } S.meId = saved; return; }
    if (!ME) { S.meId = null; return; }
    if (S.meId && rows.some((r) => r.u.id === S.meId)) return;
    const m = ME.match(/^@(\d+)$/);
    const r = m ? [...rows].sort((x, y) => y.base - x.base)[Number(m[1]) - 1] : rows.find((x) => x.u.id === ME || x.u.name === ME);
    S.meId = r ? r.u.id : null;
    if (r && q.get('anon') === '1') r.u.name = 'אני';
  }
  // For every match in play: one more goal for each side, and where that would put you.
  function needs(rows) {
    const me = rows.find((r) => r.u.id === S.meId);
    if (!me || !live.length) return [];
    const out = [];
    live.forEach((L, i) => ['a', 'b'].forEach((side) => {
      const alt = live.map((x, j) => (j === i ? { ...x, a: x.a + (side === 'a' ? 1 : 0), b: x.b + (side === 'b' ? 1 : 0) } : x));
      const mine = compute(alt).find((r) => r.u.id === S.meId);
      const d = me.rank - mine.rank;
      if (d) out.push({ team: he(side === 'a' ? L.m.team_a : L.m.team_b), logo: side === 'a' ? L.m.team_a_logo : L.m.team_b_logo, to: mine.rank, d });
    }));
    return out.sort((x, y) => y.d - x.d);
  }
  function needHtml(rows) {
    const me = rows.find((r) => r.u.id === S.meId);
    if (!me || !NEED) return '';
    const n = S.needs || [], up = n[0] && n[0].d > 0 ? n[0] : null, down = n.length && n[n.length - 1].d < 0 ? n[n.length - 1] : null;
    const line = (x, cls, verb) => `<div class="need ${cls}"><img src="${x.logo || ''}" alt=""><span>עוד שער ל-<b>${x.team}</b> ← ${verb} למקום <b>${x.to}</b></span></div>`;
    return `<div class="need-head">אתה במקום <b>${me.rank}</b></div>` + (up ? line(up, 'up', 'אתה עולה') : '') + (down ? line(down, 'down', 'אתה יורד') : '') +
      (!up && !down ? '<div class="need same">כרגע אף שער לא יזיז אותך</div>' : '');
  }
  // the low-cover modes come up for a few seconds when something happens (a goal, a change in your place)
  function peek(ms = PEEK_MS) {
    if (!HIDE || q.get('peek') === '0') return; // peek=0: stay quiet (for pictures of the idle state)
    document.documentElement.classList.add('peek');
    clearTimeout(peek.h); if (q.get('peek') !== '1') peek.h = setTimeout(() => document.documentElement.classList.remove('peek'), ms);
  }

  // one clock for all the matches (they start together), in every header of the floating screen
  function syncHeads() {
    const clk = ocClock();
    document.querySelectorAll('#ov .ov-head').forEach((h) => {
      let c = h.querySelector('.oc-clk');
      if (!c) { c = document.createElement('b'); c.className = 'oc-clk'; h.prepend(c); }
      if (c.textContent !== clk) c.textContent = clk;
    });
  }
  let lastRows = [];
  function render() {
    if (!S.focusId || !live.some((L) => L.m.id === S.focusId)) S.focusId = live[0]?.m.id || null;
    // with nobody choosing, who-predicted-what moves to the next match every 10s (a goal holds it 15s)
    if (live.length > 1 && Date.now() - S.focusPinned > 15000 && Date.now() - (S.cycleAt || 0) > 10000) { S.cycleAt = Date.now(); const i = live.findIndex((L) => L.m.id === S.focusId); S.focusId = live[(i + 1) % live.length].m.id; }
    const rows = compute(); lastRows = rows;
    resolveMe(rows);
    const myRank = rows.find((r) => r.u.id === S.meId)?.rank;
    if (S.lastMeRank && myRank && myRank !== S.lastMeRank) peek();
    S.lastMeRank = myRank;
    const order = rows.map((r) => r.u.id).join(',');
    if (S.lastOrder && order !== S.lastOrder) peek();
    S.lastOrder = order;
    S.needs = needs(rows);
    if (OV) { drawOverlay(GM.rows || rows); syncHeads(); return; }
    if ($('needFull')) $('needFull').innerHTML = needHtml(rows);
    drawBoard(rows, PANEL ? $('pBoard') : $('board'), PANEL);
    if (!PANEL && document.body.classList.contains('sb-main')) $('sbFull').innerHTML = live.length ? sbHtml(live) : '';
    drawMatches();
    if (!PANEL) drawPreds(rows);
    if (!PANEL && mineActive()) { const h = mineHtml(); if (h) { $('focusMatch').innerHTML = ''; $('predList').innerHTML = h; } }
    const status = demo ? (demoNight?.label || 'הדגמה') : live.length ? `${live.length} משחקים חיים` : 'אין משחקים חיים כרגע';
    if (PANEL) $('pStatus').textContent = demo ? 'הדגמה' : live.length ? 'חי' : '';
    else { $('statusLine').textContent = status; $('boardHint').textContent = live.length ? 'הנקודות הירוקות = מה שכל אחד מרוויח עכשיו' : ''; }
  }

  // ── the goal moment on the floating table ──
  // red GOAL comes in from the table's edge of the screen and steps back to the match with the score before the goal;
  // the scored digit turns over in gold; the card turns like a cube to what everyone predicted for this match
  // (a bull's-eye: the name lit green from the side and the prediction green); 5 seconds, it turns back, and only then the table moves.
  const GM = { rows: null, busy: false, queue: [] }, GM_HOLD = 5000;
  function gmCube() {
    const front = $('ovBoard') && $('ovBoard').closest('.ov-table');
    if (!front || PIP || HIDE === 'rotate' || LAYOUT === 9) return null;
    let cube = front.parentElement;
    if (!cube.classList.contains('gm-cube')) {
      const pers = document.createElement('div'); pers.className = 'gm-pers';
      cube = document.createElement('div'); cube.className = 'gm-cube';
      front.parentNode.insertBefore(pers, front); pers.appendChild(cube); cube.appendChild(front);
      front.classList.add('gm-front');
      const back = document.createElement('div'); back.className = 'ov-card gm-back'; cube.appendChild(back);
      const bn = document.createElement('div'); bn.className = 'gm-bn'; front.appendChild(bn);
    }
    return cube;
  }
  async function goalMoment(L, was) {
    if (GM.busy || q.get('gm') === '0') return;
    const cube = gmCube(); if (!cube) return;
    GM.busy = true; GM.rows = lastRows;
    const grp = cube.closest('.grp'), left = /(^|\s)(tl|ml|bl)(\s|$)/.test(grp.className);
    const front = cube.querySelector('.gm-front'), back = cube.querySelector('.gm-back'), bn = front.querySelector('.gm-bn');
    const w = parseFloat(getComputedStyle(front).width) || 300;
    cube.style.setProperty('--hz', w / 2 + 'px'); back.style.width = w + 'px';
    const side = L.side, before = { a: was.a, b: was.b };
    const logos = (inner) => `<img src="${L.m.team_a_logo || ''}" alt=""><span class="gm-sc">${inner}</span><img src="${L.m.team_b_logo || ''}" alt="">`;
    // the score as the app writes it beside Hebrew names: away-home, left to right
    const dig = (t) => (t === side ? `<span class="gm-fd"><b class="o">${before[t]}</b><b class="n">${L[t]}</b></span>` : `<span>${L[t]}</span>`);
    bn.innerHTML = `<div class="gm-tab"><span>שער</span></div><div class="gm-plate"><div class="gm-ln">${logos(dig('b') + ' - ' + dig('a'))}<i>${L.minute}</i></div></div>`;
    back.innerHTML = gmPredsHtml(L, was); fillScorer(back, L);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), on = (c) => grp.classList.add(c);
    peek(20000);
    grp.classList.remove('gm-sl', 'gm-sr'); on('gm'); on(left ? 'gm-sl' : 'gm-sr');
    on('gm-s1'); await wait(1500);              // red GOAL
    on('gm-s2'); await wait(1100);              // steps back: the match, the score before the goal
    on('gm-s3'); await wait(1700);              // the digit turns over, gold
    grp.classList.add('gm-nt'); on('gm-3d'); void grp.offsetWidth; grp.classList.remove('gm-nt'); await wait(60);
    on('gm-turn'); await wait(1000 + GM_HOLD);  // the cube turns to the predictions
    grp.classList.remove('gm-turn'); await wait(1000);
    GM.rows = null; render();                   // back on the table: now it moves
    await wait(1500); await tableQuiet(1000);
    on('gm-out'); await wait(500);              // the banner goes back to the edge
    grp.classList.remove('gm', 'gm-s1', 'gm-s2', 'gm-s3', 'gm-3d', 'gm-out');
    GM.busy = false;
  }
  // the table has stopped moving: no row still sliding or swelling (several changes at once can take a while), checked for a second
  async function tableSettled() {
    const t0 = Date.now(); let still = 0, last = '';
    while (Date.now() - t0 < 15000) {
      await new Promise((r) => setTimeout(r, 200));
      const b = $('ovBoard'); if (!b) return;
      const rows = [...b.querySelectorAll('.row')];
      const moving = rows.some((e) => e.classList.contains('ovt-up') || e.classList.contains('ovt-down') || e.getAnimations().length);
      const sig = rows.map((e) => e.style.transform).join();
      if (!moving && sig === last) { still += 200; if (still >= 1000) return; } else still = 0;
      last = sig;
    }
  }
  // settled, then a pause to take it in; if a new change started meanwhile (another goal), wait for that one too
  async function tableQuiet(pause) {
    for (let k = 0; k < 6; k++) {
      await tableSettled(); await new Promise((r) => setTimeout(r, pause));
      const b = $('ovBoard'); if (!b || ![...b.querySelectorAll('.row')].some((e) => e.classList.contains('ovt-up') || e.classList.contains('ovt-down') || e.getAnimations().length)) return;
    }
  }
  function fillScorer(box, L) {
    let n = 0; const t = setInterval(() => { const w = box.querySelector('.gm-who'), who = scorerOf(L); if (w && who && w.dataset.who !== who) { w.dataset.who = who; w.innerHTML = BM + ' ' + he(who); } if (who || ++n > 40) clearInterval(t); }, 500);
  }
  // the predictions side of the cube: the match with the scored digit gold, then name · prediction between the logos · points
  function gmPredsHtml(L, was) {
    const side = L.side, before = { a: was.a, b: was.b };
    const logos = (inner) => `<img src="${L.m.team_a_logo || ''}" alt=""><span class="gm-sc">${inner}</span><img src="${L.m.team_b_logo || ''}" alt="">`;
    const gold = (t) => (t === side ? `<span class="gd">${L[t]}</span>` : `<span>${L[t]}</span>`);
    const list = Object.values(S.users).map((u) => {
      const p = preds[L.m.id + '|' + u.id]; if (!p) return null;
      const now = score(p, L.m, L.a, L.b), old = score(p, L.m, before.a, before.b);
      return { u, p, ex: now.exact, d: now.total };
    }).filter(Boolean).sort((x, y) => y.d - x.d || y.ex - x.ex).slice(0, ROWS[LAYOUT] || 7);
    const who = scorerOf(L);
    return `<div class="gm-mh">${logos(gold('b') + ' - ' + gold('a'))}</div><div class="gm-scorer"><span class="gm-who">${who ? BM + ' ' + who : BM}</span><i>${L.minute}</i></div>` + list.map((x, i) =>
      `<div class="gm-r${x.ex ? ' ex' : ''}" style="--i:${i}"><div class="gm-k gm-nm"><span>${x.u.name}</span></div><div class="gm-k gm-ps"><span class="gm-ls"><img src="${L.m.team_b_logo || ''}" alt=""><b>${x.p.predicted_score_a} - ${x.p.predicted_score_b}</b><img src="${L.m.team_a_logo || ''}" alt=""></span></div><div class="gm-k gm-pt"><span>${x.d > 0 ? '<i class="pl">+</i>' + fmt(x.d) : '0'}</span></div></div>`).join('');
  }

  function gmPairHtml(A, B) {
    const list = Object.values(S.users).map((u) => {
      const pa = preds[A.L.m.id + '|' + u.id], pb = preds[B.L.m.id + '|' + u.id]; if (!pa && !pb) return null;
      const sa = pa ? score(pa, A.L.m, A.L.a, A.L.b) : null, sb = pb ? score(pb, B.L.m, B.L.a, B.L.b) : null;
      return { u, pa, pb, sa, sb, t: Math.round(((sa ? sa.total : 0) + (sb ? sb.total : 0)) * 100) / 100 };
    }).filter(Boolean).sort((x, y) => y.t - x.t).slice(0, ROWS[LAYOUT] || 7);
    const box = (p, sc) => `<div class="gm-k gm-p2${sc && sc.exact ? ' ex' : ''}"><span><b>${p ? p.predicted_score_b + '\u2009-\u2009' + p.predicted_score_a : '–'}</b></span></div>`;
    const lg = (L) => `<div class="gm-p2 gm-lg"><img src="${L.m.team_b_logo || ''}" alt=""><img src="${L.m.team_a_logo || ''}" alt=""></div>`;
    return `<div class="gm-r gm-h2" style="--i:0"><div class="gm-nm2"></div>${lg(A.L)}${lg(B.L)}<div class="gm-pt2">נקודות</div></div>` + list.map((x, i) =>
      `<div class="gm-r gm-r2" style="--i:${i + 1}"><div class="gm-k gm-nm"><span>${x.u.name}</span></div>${box(x.pa, x.sa)}${box(x.pb, x.sb)}<div class="gm-k gm-pt"><span>${x.t > 0 ? '<i class="pl">+</i>' + fmt(x.t) : '0'}</span></div></div>`).join('');
  }
  const scorerOf = (L) => (L.early ? '' : L.scorer || (S.scorers && S.scorers[L.m.id]) || '');
  // a goal taken back (VAR): nothing on the screen, the table just follows the score; a moment still waiting for that goal is dropped
  function disallowed(L) {
    GM.queue = GM.queue.filter((x) => !(x.L.m.id === L.m.id && (x.L.a > L.a || x.L.b > L.b)));
  }
  async function lookUpScorer(L) {
    if (demo) return;
    try {
      const day = new Date().toLocaleDateString('sv-SE');
      const fx = (await fetch(`${API}?source=replay&date=${day}`).then((r) => r.json())).fixtures.find((x) => x.matchId === L.m.id);
      const g = fx && fx.goals[fx.goals.length - 1];
      if (g) { S.scorers = S.scorers || {}; S.scorers[L.m.id] = g.scorer; render(); }
    } catch (e) { /* no scorer: the score alone */ }
  }
  function goal(L, was) {
    lookUpScorer(L);
    if (OV && was) (VIEW === 'split' ? goalMoment : ocMoment)(L, was);
    const t = $('goalToast');
    $('goalTeam').textContent = he(L.side === 'a' ? L.m.team_a : L.m.team_b) + ` · ${L.b} - ${L.a}`;
    t.classList.add('show'); clearTimeout(goal.h); goal.h = setTimeout(() => t.classList.remove('show'), 1800);
    S.focusId = L.m.id; S.focusPinned = Date.now(); S.flashAt[L.m.id] = Date.now();
    peek();
    setTimeout(() => { const el = document.querySelector(`.mrow[data-id="${L.m.id}"]`); if (el) { el.classList.add('goal'); } }, 30);
  }

  async function tick() {
    try {
      let next;
      if (demo) {
        if (!demoNight) { demoNight = await loadDemo(); }
        if (!demoNight) { demo = false; return tick(); }
        preds = demoNight.preds; base = demoNight.base;
        next = demoState();
      } else {
        base = {};
        next = await liveState();
        const ids = next.map((L) => L.m.id).sort().join(',');
        if (ids !== tick.ids) { preds = await loadPreds(next.map((L) => L.m.id)); tick.ids = ids; }
      }
      // goals since the last pass
      next.forEach((L) => {
        const was = S.lastGoal[L.m.id];
        if (was && (L.a < was.a || L.b < was.b)) disallowed(L);
        else if (was && (L.a > was.a || L.b > was.b)) {
          // two goals between two passes (2-2 from 1-1, or two by the same team): each its own moment, in turn
          const cur = { a: was.a, b: was.b };
          while (cur.a < L.a || cur.b < L.b) {
            const side = cur.a < L.a && (cur.a - was.a <= cur.b - was.b || cur.b >= L.b) ? 'a' : 'b', prev = { ...cur };
            cur[side]++;
            const last = cur.a === L.a && cur.b === L.b;
            goal(last ? Object.assign(L, { side }) : { ...L, a: cur.a, b: cur.b, side, early: true }, prev);
          }
        }
        S.lastGoal[L.m.id] = { a: L.a, b: L.b };
      });
      const mOf = (L) => (L.st === 'FT' ? 90 : parseInt(L.minute, 10) || 0), rewound = demo && live.length && next.length && mOf(next[0]) < mOf(live[0]) - 30;
      live = next; S.okAt = Date.now();
      if (rewound) { Object.keys(shown).forEach((k) => delete shown[k]); document.querySelectorAll('.board').forEach((b) => { b.classList.add('snap'); setTimeout(() => b.classList.remove('snap'), 120); }); }
      if (S.stale) { S.stale = false; document.body.classList.remove('ov-stale'); }
      render();
    } catch (e) {
      console.error(e); if (!PANEL) $('statusLine').textContent = 'אין חיבור — מנסה שוב';
      // over 45 seconds without an answer: say so on the screen, instead of a minute that stands still
      if (!demo && live.length && Date.now() - (S.okAt || 0) > 45000 && !S.stale) { S.stale = true; document.body.classList.add('ov-stale'); render(); }
    }
  }

  function setTheme(n) {
    theme = n; document.body.classList.remove('t1', 't2', 't3'); document.body.classList.add('t' + n);

    !PANEL && Android && Android.setTheme && Android.setTheme(n);
  }
  function setDemo(on) {
    demo = on; S.lastGoal = {}; tick.ids = null; tick.last = 0;
    Object.keys(shown).forEach((k) => delete shown[k]);
    Android && Android.setDemo && Android.setDemo(demo);
    tick();
  }
  window.onOverlay = (on) => { $('btnOverlay').setAttribute('aria-pressed', !!on); };

  function clock() { const d = new Date(); if (!PANEL) $('clock').textContent = d.toTimeString().slice(0, 5); }

  async function start() {
    const MAIN = Number(q.get('main') || 0); // the main screen: matches on the right
    const MAIN_X = { 2: 'ml-tiles', 3: 'ml-strip', 4: 'ml-strip', 5: 'no-matches sb-main', 6: 'ml-tiles no-preds', 7: 'no-matches', 8: 'pg-2', 9: 'sb-main no-matches no-preds hdr-s', 10: 'hdr-s ml-tiles tiles2' };
    // the main screen's arrangement (settings: matches strip on top = 3, at the bottom = 4)
    window.__applyMain = (n) => { document.body.classList.remove('m1','m2','m3','m4','m5','m6','m7','m8','m9','m10','ml-strip','ml-tiles','tiles2','no-preds','no-matches','sb-main','pg-2','hdr-s'); if (n) (' m' + n + ' ' + (MAIN_X[n] || '')).split(' ').filter(Boolean).forEach((c) => document.body.classList.add(c)); };
    if (!PANEL) window.__applyMain(MAIN);
    if (PANEL) { document.body.classList.add('panel-mode'); document.documentElement.style.background = document.body.style.background = 'transparent'; if (OV) document.body.classList.add('ov-mode'); if (PIP) document.body.classList.add('pip'); }
    setTheme(theme); fit(); clock(); setInterval(clock, 10000);
    if (!PANEL) {
      // on the TV the button starts the floating screen; in a computer browser it shows it over a sample pitch
      $('btnOverlay').onclick = () => { if (Android) Android.toggleOverlay(); else location.href = 'layouts.html?n=99&tpos=' + tpos + '&spos=' + spos + (scs ? '' : '&scores=0') + '&tsize=' + tsize + '&ssize=' + ssize + '&alpha=' + alpha + '&back=1'; };
      // ── settings screen ──
      const pref = (k, d) => (Android && Android.getPref ? Android.getPref(k, d) : (window['__' + k] || d));
      const setPref = (k, v) => { window['__' + k] = v; Android && Android.setPref && Android.setPref(k, v); };
      let tpos = pref('tpos', 'tr'), spos = pref('spos', 'side');
      spos = ({ top: 'tc', bottom: 'bc', right: 'mr', left: 'ml' })[spos] || spos;
      let scs = !(Android && Android.getScores && !Android.getScores());
      const fixSize = (v) => (v === 's3' ? 'm' : v || 'm'); // old 5-step values
      let tsize = fixSize(pref('tsize', (Android && Android.getSize && Android.getSize()) || 'm')), ssize = fixSize(pref('ssize', tsize));
      // the quiet clock's choices, each with a small live picture of how it looks (sample matches when none is live)
      const pillPreviews = () => {
        const sample = live.length ? live : (S.matches || []).slice(0, 4).map((m, i) => ({ m, a: i % 2, b: (i + 1) % 2, minute: "67'" }));
        document.querySelectorAll('#segPill button').forEach((btn) => {
          let pv = btn.querySelector('.pv'); if (!pv) { const lbl = btn.textContent; btn.innerHTML = '<span class="pv"></span><span class="pl"></span>'; btn.querySelector('.pl').textContent = lbl; pv = btn.querySelector('.pv'); }
          const k = btn.dataset.x;
          pv.innerHTML = k === 'none' ? '<span class="pv-none">—</span>' : `<span class="pv-pill px-${k}">${pillHtml("67'", k, sample, true)}</span>`;
        });
      };
      const showSettings = () => {
        updateSubs(); pillPreviews();
        // where this page came from: online (updates reach it by themselves) or the copy packed in the app
        if ($('stSrc')) $('stSrc').textContent = location.protocol === 'file:' ? 'מסך: העותק שבאפליקציה' : 'מסך: מהאינטרנט (מתעדכן לבד)';
        $('segLive').classList.toggle('on', !demo); $('segDemo').classList.toggle('on', !!demo);
      };
      let alpha = pref('alpha', 'n');
      // switches: ticker, big logos, tonight's points beside the name; and who you are
      const sw = (id, key, def, after) => { const b = $(id); let on = pref(key, def) === '1'; b.setAttribute('aria-pressed', on); b.onclick = () => { on = !on; setPref(key, on ? '1' : '0'); b.setAttribute('aria-pressed', on); after && after(on); }; };
      // how the floating screen behaves when nothing happens, and how long it stays up after a change
      const seg = (id, key, def, attr, after) => { let v = pref(key, def); const draw = () => $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset[attr] === v)); $(id).querySelectorAll('button').forEach((b) => { b.onclick = () => { v = b.dataset[attr]; setPref(key, v); draw(); after && after(); }; }); draw(); };
      // what only matters for some choices shows only then: moving or not (scores in a strip), what runs (a moving strip),
      // what opens on a goal (the match clock), how long things stay up (anything that hides)
      if (pref('view', 'split') === 'hidden') { setPref('view', 'clock'); setPref('pill', 'none'); }
      const updateSubs = () => {
        const view = pref('view', 'split'), tp = pref('tpos', 'br'), clock = pref('squiet', SQUIET) === 'clock';
        // the table and the scores share a place only at the bottom middle: in a corner, the table's corner isn't offered for the scores
        if (pref('spos', 'bc') === tp && tp !== 'bc') setPref('spos', tp === 'br' ? 'bl' : 'br');
        const sp = pref('spos', 'bc');
        $('segSPos').querySelectorAll('button').forEach((b) => { b.style.display = b.dataset.p === tp && tp !== 'bc' ? 'none' : ''; b.classList.toggle('on', b.dataset.p === sp); });
        $('blkS').style.display = view !== 'split' ? 'none' : '';
        $('subPill').style.display = view === 'clock' ? '' : 'none'; // a block's own display would beat the hidden attribute
        $('lblT').textContent = view === 'split' ? 'הטבלה' : 'מיקום הכרטיס';
        // the bottom middle on its own is a strip (still or moving); anywhere else a column (all the matches or one at a time)
        const strip = sp === 'bc'; // a strip at the bottom middle can always run as a moving ticker
        $('subTick').hidden = !strip; $('subCol').hidden = sp === 'bc';
        $('segGoalShow').hidden = $('goalLbl').hidden = !clock;
      };
      seg('segSize', 'tsize', ['s', 'm', 'ml', 'l'].includes(tsize) ? tsize : 'm', 's', () => { const v = pref('tsize', 'm'); setPref('ssize', v); });
      // old places (top, sides, inside, attached) become the bottom right
      if (!['br', 'bc', 'bl'].includes(pref('tpos', 'br'))) setPref('tpos', 'br');
      if (!['br', 'bc', 'bl'].includes(pref('spos', 'bc'))) setPref('spos', 'bc');
      seg('segView', 'view', 'split', 'v', updateSubs); seg('segPill', 'pill', 'min', 'x'); seg('segTPos', 'tpos', 'br', 'p', updateSubs); seg('segSPos', 'spos', 'bc', 'p', updateSubs);
      seg('segTick', 'ticker', TICKER ? '1' : '0', 'v', updateSubs); seg('segSQuiet', 'squiet', SQUIET, 'q', updateSubs); seg('segSMode', 'smode', SMODE, 'm'); seg('segGoalShow', 'goalshow', 'one', 'g'); seg('segTickMode', 'tickmode', 'scores', 'k');
      // tabs: one subject at a time
      const showTab = (t) => { document.querySelectorAll('#stTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); document.querySelectorAll('.st-panel').forEach((p) => { p.hidden = p.dataset.t !== t; }); };
      document.querySelectorAll('#stTabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.t); b.onfocus = () => showTab(b.dataset.t); });
      showTab('place');
sw('swNeed', 'need', '0', (on) => { NEED = on; render(); });
      sw('swMine', 'mine', '1');
      sw('swBonus', 'bonus', '1', (on) => document.documentElement.classList.toggle('no-bonus', !on));
      let meId = pref('me', '');
      const drawMe = () => {
        const names = Object.values(S.users).sort((a, b) => a.name.localeCompare(b.name, 'he'));
        $('segMe').innerHTML = '<button data-id="">אף אחד</button>' + names.map((u) => `<button data-id="${u.id}">${u.name}</button>`).join('');
        $('segMe').querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.id === meId); b.onclick = () => { meId = b.dataset.id; setPref('me', meId); S.meId = meId || null; drawMe(); render(); }; });
      };
      window.__drawMe = drawMe;
      let mainN = [0, 3, 4].includes(MAIN) ? MAIN : 0; // matches on the right (0), a strip on top (3) or at the bottom (4)
      let back = null;
      const openSettings = () => { back = document.activeElement; showSettings(); window.__drawMe && window.__drawMe(); $('settings').className = 'show'; $('full').inert = true; document.body.classList.add('settings-open'); setTimeout(() => document.querySelector('#stTabs button.on, #stTabs button').focus(), 50); };
      const closeSettings = () => { $('settings').className = ''; $('full').inert = false; document.body.classList.remove('settings-open'); (back && back.focus ? back : $('btnSettings')).focus(); };
      $('btnSettings').onclick = openSettings;
      $('btnPip').onclick = () => { if (Android && Android.enterPip) Android.enterPip(); else location.href = 'index.html?mode=panel&layout=99&tpos=tl&spos=in&pip=1' + (demo ? '&demo=1' : ''); };
      $('stClose').onclick = closeSettings;

      $('segLive').onclick = () => { if (demo) setDemo(false); showSettings(); };
      $('segDemo').onclick = () => { if (!demo) setDemo(true); showSettings(); };
      // the remote's Back closes the settings or the participant card first (MainActivity asks)
      // The remote's arrows in the settings: up/down go to the nearest control on the next row
      // (tabs → the first row of the open tab → … → Close), left/right stay on the same row.
      $('settings').addEventListener('keydown', (e) => {
        const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
        if (!dir) return;
        const all = [...$('settings').querySelectorAll('button')].filter((b) => b.offsetParent);
        const cur = document.activeElement, a = cur.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2;
        // up/down: the nearest row in that direction first, then the closest control across that row
        const cand = all.filter((b) => b !== cur).map((b) => { const r = b.getBoundingClientRect(); return { b, r, x: (r.left + r.right) / 2, sameRow: r.top < a.bottom - 4 && a.top < r.bottom - 4 }; });
        let best = null;
        if (dir === 'down' || dir === 'up') {
          const ahead = cand.filter((c) => !c.sameRow && (dir === 'down' ? c.r.top >= a.bottom - 4 : c.r.bottom <= a.top + 4));
          const gap = (c) => (dir === 'down' ? c.r.top - a.bottom : a.top - c.r.bottom);
          const nearest = Math.min(...ahead.map(gap));
          const row = ahead.filter((c) => gap(c) <= nearest + 12);
          row.sort((p, q) => Math.abs(p.x - ax) - Math.abs(q.x - ax));
          best = row[0] && row[0].b;
        } else {
          const side = cand.filter((c) => c.sameRow && (dir === 'left' ? c.x < ax - 2 : c.x > ax + 2));
          side.sort((p, q) => Math.abs(p.x - ax) - Math.abs(q.x - ax));
          best = side[0] && side[0].b;
        }
        // back up into the tab bar: the tab you're on, not whichever tab is closest
        if (best && best.closest('#stTabs') && !cur.closest('#stTabs')) best = document.querySelector('#stTabs button.on') || best;
        e.preventDefault(); e.stopPropagation();
        if (best) best.focus();
      }, true);
      window.__back = () => {
        if ($('settings').className === 'show') { closeSettings(); return 1; }
        const m = $('playerCard'); if (m && m.className === 'show') { $('pcClose').click(); return 1; }
        return 0;
      };
      window.onOverlay(!!(Android && Android.isOverlayOn && Android.isOverlayOn()));
      setTimeout(() => $('btnOverlay').focus(), 300);
    }
    await loadUsers();
    S.matches = await sb(MATCHES_Q);
    await tick();
    setInterval(() => tick(), 1000);
    // the countdown to kick-off ticks every second by itself, like a real timer (the screen around it redraws only when data changes)
    setInterval(() => {
      const night = upcomingNight(); if (!night) return;
      const left = Math.max(0, Math.round((night.first - Date.now()) / 1000));
      const clock = [Math.floor(left / 3600), Math.floor(left % 3600 / 60), left % 60].map((x) => String(x).padStart(2, '0')).join(':');
      document.querySelectorAll('.mine-cd b, .mine .cd .d').forEach((e) => { if (e.textContent !== clock) e.textContent = clock; });
    }, 1000);
    setInterval(() => { if (!demo) loadUsers(true).catch(() => {}); }, 60000);
  }
  // live mode only needs the server every 20s; demo moves every second
  const realTick = tick;
  tick = async function () { if (!demo && tick.last && Date.now() - tick.last < 20000) return; tick.last = Date.now(); return realTick(); };
  start();
})();
