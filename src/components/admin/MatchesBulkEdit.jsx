import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import { ChevronRight, ChevronLeft, Sparkles, Upload, Loader2, Check, Table2, Flag } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import TeamFlag from "@/components/TeamFlag";
import ScoreOddsDialog, { OddsGrid, analyzeScoringImage, cleanOddsTable, oddsTableCount } from "./ScoreOddsDialog";

// The admin's "all matches on one page" table and "one match" carousel. Both edit
// the same drafts (kept by AdminMatches, saved in one go); the actual result has
// its own pop-up per match and saves on its own.

export const POINT_INPUTS = [
  { key: 'home_win_points', short: '1', label: 'ניצחון בית', group: 'result' },
  { key: 'draw_points', short: 'X', label: 'תיקו', group: 'result' },
  { key: 'away_win_points', short: '2', label: 'ניצחון חוץ', group: 'result' },
  { key: 'btts_yes_points', short: 'כן', label: 'שתיהן מבקיעות — כן', group: 'btts' },
  { key: 'btts_no_points', short: 'לא', label: 'שתיהן מבקיעות — לא', group: 'btts' },
  { key: 'goals_0_2_points', short: '0-2', label: '0-2 שערים', group: 'goals' },
  { key: 'goals_3_4_points', short: '3-4', label: '3-4 שערים', group: 'goals' },
  { key: 'goals_5_plus_points', short: '5+', label: '5+ שערים', group: 'goals' },
  { key: 'exact_score_points', short: 'נק׳', label: 'תוצאה מדויקת', group: 'exact' },
];
const GROUPS = [
  { id: 'result', label: 'תוצאה' },
  { id: 'btts', label: 'שתיהן מבקיעות' },
  { id: 'goals', label: 'כמות שערים' },
  { id: 'exact', label: 'מדויקת' },
];
// phone cards: 1 X 2 / yes no exact / the three goal ranges
const CARD_ORDER = [0, 1, 2, 3, 4, 8, 5, 6, 7].map((n) => POINT_INPUTS[n]);
const GROUP_TINT = { result: '#60a5fa', btts: '#a78bfa', goals: '#34d399', exact: '#fbbf24' };

const fmtDate = (iso) => {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString('he-IL', { weekday: 'short' }).replace('יום ', ''),
    date: `${d.getDate()}.${d.getMonth() + 1}`,
    time: d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false }),
  };
};

// ---------- small pieces ----------

function PointInput({ value, dirty, onChange, big = false, label, optional = false }) {
  const empty = !optional && (value === '' || value === null || value === undefined);
  return (
    <input
      type="number" step="0.05" inputMode="decimal" dir="ltr" aria-label={label}
      value={value} placeholder="—"
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => e.target.select()}
      onDrop={(e) => e.preventDefault()}
      className={`w-full text-center tabular-nums font-semibold rounded-md outline-none transition-colors
        [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none
        focus:ring-2 focus:ring-blue-400/70
        ${big ? 'h-12 text-lg' : 'h-9 text-sm'}
        ${dirty ? 'bg-amber-400/15 border border-amber-400 text-amber-200'
          : empty ? 'bg-slate-900/40 border border-dashed border-rose-400/50 text-white placeholder:text-rose-300/50'
          : 'bg-slate-900/60 border border-slate-600 text-white'}`}
    />
  );
}

function MatchTitle({ match, size = 'sm' }) {
  const d = fmtDate(match.match_date);
  const flag = size === 'lg' ? 'w-14 h-14' : 'w-7 h-7';
  if (size === 'lg') {
    return (
      <div className="flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1.5 w-28">
          <TeamFlag logo={match.team_a_logo} name={match.team_a} className={flag} animate={false} />
          <span className="text-white font-bold text-sm text-center leading-tight">{match.team_a}</span>
          <span className="text-[10px] text-slate-400">בית</span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-slate-300 text-xs">{d.day} {d.date}</span>
          <span className="text-white text-2xl font-black tabular-nums" dir="ltr">{d.time}</span>
        </div>
        <div className="flex flex-col items-center gap-1.5 w-28">
          <TeamFlag logo={match.team_b_logo} name={match.team_b} className={flag} animate={false} />
          <span className="text-white font-bold text-sm text-center leading-tight">{match.team_b}</span>
          <span className="text-[10px] text-slate-400">חוץ</span>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex flex-col items-center shrink-0 w-11 text-center leading-tight">
        <span className="text-[10px] text-slate-400">{d.day} {d.date}</span>
        <span className="text-xs font-bold text-slate-200 tabular-nums" dir="ltr">{d.time}</span>
      </div>
      <div className="flex flex-col gap-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <TeamFlag logo={match.team_a_logo} name={match.team_a} className={flag} animate={false} />
          <span className="text-white text-sm font-semibold truncate">{match.team_a}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <TeamFlag logo={match.team_b_logo} name={match.team_b} className={flag} animate={false} />
          <span className="text-white text-sm font-semibold truncate">{match.team_b}</span>
        </div>
      </div>
    </div>
  );
}

function ResultButton({ match, onClick, wide = false }) {
  const done = match.is_finished;
  return (
    <button type="button" onClick={onClick}
      className={`inline-flex items-center justify-center gap-1 rounded-md text-xs font-bold border transition-colors whitespace-nowrap
        ${wide ? 'h-10 px-4 text-sm' : 'h-9 px-2.5'}
        ${done ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25'
          : 'bg-slate-700/60 border-slate-500 text-slate-200 hover:bg-slate-600'}`}>
      {done ? <><Check className="w-3.5 h-3.5" /><span dir="ltr" className="tabular-nums">{match.actual_score_a}-{match.actual_score_b}</span></>
        : <><Flag className="w-3.5 h-3.5" />תוצאה</>}
    </button>
  );
}

// The exact-score table cell: count + open, and the AI screenshot upload.
function OddsTableCell({ table, dirty, onOpen, onAnalyzed }) {
  const inputRef = useRef();
  const [busy, setBusy] = useState(false);
  const n = oddsTableCount(table);
  const analyze = async (file) => {
    if (!file) return;
    setBusy(true);
    try { onAnalyzed(await analyzeScoringImage(file)); }
    catch (err) { alert('שגיאה בניתוח התמונה: ' + err.message); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  return (
    <div className="flex items-center gap-1 justify-center">
      <button type="button" onClick={n ? onOpen : () => inputRef.current?.click()}
        className={`h-9 px-2 rounded-md text-xs font-bold border inline-flex items-center gap-1 whitespace-nowrap
          ${dirty ? 'bg-amber-400/15 border-amber-400 text-amber-200'
            : n ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/20'
            : 'bg-slate-900/40 border-dashed border-rose-400/50 text-rose-300/80 hover:bg-slate-800'}`}>
        <Table2 className="w-3.5 h-3.5" />{n ? `${n} תוצאות` : 'אין'}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => analyze(e.target.files[0])} />
      <button type="button" title="ניתוח צילום מסך" onClick={() => inputRef.current?.click()} disabled={busy}
        className="h-9 w-9 shrink-0 rounded-md border border-yellow-500/70 text-yellow-400 hover:bg-yellow-500/10 inline-flex items-center justify-center disabled:opacity-50">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

// ---------- the result pop-up (one match only) ----------

export function ResultDialog({ match, onClose, onSave }) {
  const [a, setA] = useState(match.actual_score_a ?? '');
  const [b, setB] = useState(match.actual_score_b ?? '');
  const [finished, setFinished] = useState(!!match.is_finished);
  const [saving, setSaving] = useState(false);
  const toNum = (v) => (v === '' || v === null ? null : Number(v));
  const save = async () => {
    setSaving(true);
    await onSave({ id: match.id, stage: match.stage, actual_score_a: toNum(a), actual_score_b: toNum(b), is_finished: finished });
    setSaving(false);
  };
  const box = 'w-16 h-14 text-center text-2xl font-black tabular-nums rounded-lg bg-slate-900/60 border border-slate-600 text-white outline-none focus:ring-2 focus:ring-blue-400/70 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="bg-slate-800 border-slate-700 text-white sm:max-w-md">
        <DialogHeader><DialogTitle className="text-right">תוצאת המשחק</DialogTitle></DialogHeader>
        <div className="flex items-center justify-center gap-3 py-2">
          <div className="flex flex-col items-center gap-1 w-24">
            <TeamFlag logo={match.team_a_logo} name={match.team_a} className="w-10 h-10" animate={false} />
            <span className="text-xs font-semibold text-center leading-tight">{match.team_a}</span>
          </div>
          <div className="flex items-center gap-2">
            <input type="number" inputMode="numeric" min="0" value={a} onChange={(e) => setA(e.target.value)} className={box} aria-label={match.team_a} />
            <span className="text-slate-400 text-xl font-bold">-</span>
            <input type="number" inputMode="numeric" min="0" value={b} onChange={(e) => setB(e.target.value)} className={box} aria-label={match.team_b} />
          </div>
          <div className="flex flex-col items-center gap-1 w-24">
            <TeamFlag logo={match.team_b_logo} name={match.team_b} className="w-10 h-10" animate={false} />
            <span className="text-xs font-semibold text-center leading-tight">{match.team_b}</span>
          </div>
        </div>
        <label className="flex items-center justify-between rounded-lg bg-slate-900/40 border border-slate-700 px-3 py-2.5">
          <span className="text-sm">המשחק הסתיים</span>
          <span dir="ltr" className="flex"><Switch checked={finished} onCheckedChange={setFinished} className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-600" /></span>
        </label>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="border-slate-600 bg-transparent text-slate-200 hover:bg-slate-700 hover:text-white" onClick={onClose}>ביטול</Button>
          <Button className="bg-blue-600 hover:bg-blue-700" onClick={save} disabled={saving}>
            {saving && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}שמור תוצאה
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- shared editing state helpers ----------

// value shown in a point input: a draft wins; a stored 0 shows as empty
export const shownPoint = (match, draft, key) => {
  if (draft && key in draft) return draft[key];
  const v = match[key];
  return v === 0 || v === null || v === undefined ? '' : v;
};
const shownOdds = (match, draft) => (draft && 'score_odds' in draft ? draft.score_odds : match.score_odds);

// One pop-up for the odds table, owned by the view that opens it.
function useOddsPopup(setField) {
  const [state, setState] = useState(null); // { matchId, table, existed }
  const open = (match, draft, table) => setState({ matchId: match.id, table: table ?? shownOdds(match, draft), existed: !!shownOdds(match, draft) });
  const el = state && (
    <ScoreOddsDialog
      open onOpenChange={(o) => !o && setState(null)}
      table={state.table}
      onChange={(t) => setState((s) => ({ ...s, table: t }))}
      onSave={() => { setField(state.matchId, 'score_odds', cleanOddsTable(state.table)); setState(null); }}
      onDelete={state.existed ? () => { setField(state.matchId, 'score_odds', null); setState(null); } : undefined}
    />
  );
  return { open, el };
}

// ---------- mode 1: every match on one page ----------

export function AllMatchesTable({ matches, drafts, isDirty, setField, onResult }) {
  const odds = useOddsPopup(setField);
  if (!matches.length) return <p className="text-slate-400 text-center py-10">אין משחקים במחזור הזה</p>;
  return (
    <div dir="rtl">
      {/* wide screens: a table */}
      <div className="hidden md:block rounded-xl border border-slate-700 overflow-x-auto bg-slate-800/60">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-xs text-slate-300">
              <th rowSpan={2} className="sticky right-0 z-10 bg-slate-800 text-right font-semibold px-3 py-2 border-b border-slate-700 min-w-[190px]">משחק</th>
              {GROUPS.map((g) => (
                <th key={g.id} colSpan={POINT_INPUTS.filter((p) => p.group === g.id).length + (g.id === 'exact' ? 1 : 0)}
                  className="px-2 pt-2 pb-1 font-semibold border-b border-slate-700/60" style={{ color: GROUP_TINT[g.id] }}>
                  {g.label}
                </th>
              ))}
              <th rowSpan={2} className="px-2 py-2 font-semibold border-b border-slate-700">תוצאה בפועל</th>
            </tr>
            <tr className="text-[11px] text-slate-400">
              {POINT_INPUTS.map((p) => <th key={p.key} className="px-1 pb-2 font-medium border-b border-slate-700 min-w-[58px]" title={p.label}><bdi dir="ltr">{p.short}</bdi></th>)}
              <th className="px-1 pb-2 font-medium border-b border-slate-700">טבלה</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m, i) => {
              const d = drafts[m.id];
              return (
                <tr key={m.id} className={`${i % 2 ? 'bg-slate-800/40' : 'bg-slate-900/20'} ${d ? 'outline outline-1 -outline-offset-1 outline-amber-400/40' : ''}`}>
                  <td className={`sticky right-0 z-10 px-3 py-2 ${i % 2 ? 'bg-[#1c2536]' : 'bg-[#172032]'}`}><MatchTitle match={m} /></td>
                  {POINT_INPUTS.map((p) => (
                    <td key={p.key} className={`px-1 py-2 ${['draw_points', 'btts_yes_points', 'goals_0_2_points', 'exact_score_points'].includes(p.key) ? '' : ''}`}>
                      <PointInput label={`${p.label} — ${m.team_a} נגד ${m.team_b}`} optional={p.key === 'exact_score_points' && !!shownOdds(m, d)} value={shownPoint(m, d, p.key)} dirty={isDirty(m, p.key)} onChange={(v) => setField(m.id, p.key, v)} />
                    </td>
                  ))}
                  <td className="px-1 py-2">
                    <OddsTableCell table={shownOdds(m, d)} dirty={isDirty(m, 'score_odds')}
                      onOpen={() => odds.open(m, d)} onAnalyzed={(t) => odds.open(m, d, t)} />
                  </td>
                  <td className="px-2 py-2 text-center"><ResultButton match={m} onClick={() => onResult(m)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* phones: a card per match */}
      <div className="md:hidden space-y-3">
        {matches.map((m) => {
          const d = drafts[m.id];
          return (
            <div key={m.id} className={`rounded-xl border p-3 bg-slate-800/70 ${d ? 'border-amber-400/60' : 'border-slate-700'}`}>
              <div className="flex items-start justify-between gap-2 mb-3">
                <MatchTitle match={m} />
                <ResultButton match={m} onClick={() => onResult(m)} />
              </div>
              <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
                {CARD_ORDER.map((p) => (
                  <label key={p.key} className="flex flex-col gap-1">
                    <span className="text-[10px] font-semibold text-center leading-none" style={{ color: GROUP_TINT[p.group] }}>
                      {p.group === 'result' ? `${p.short} · ${p.label}` : p.group === 'btts' ? `מבקיעות ${p.short}` : p.group === 'exact' ? 'מדויקת' : <><bdi dir="ltr">{p.short}</bdi> שערים</>}
                    </span>
                    <PointInput label={p.label} optional={p.key === 'exact_score_points' && !!shownOdds(m, d)} value={shownPoint(m, d, p.key)} dirty={isDirty(m, p.key)} onChange={(v) => setField(m.id, p.key, v)} />
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-700/70">
                <span className="text-xs text-slate-400">טבלת תוצאות מדויקות</span>
                <OddsTableCell table={shownOdds(m, d)} dirty={isDirty(m, 'score_odds')}
                  onOpen={() => odds.open(m, d)} onAnalyzed={(t) => odds.open(m, d, t)} />
              </div>
            </div>
          );
        })}
      </div>
      {odds.el}
    </div>
  );
}

// ---------- mode 2: one match at a time ----------

export function OneMatchCarousel({ matches, drafts, isDirty, setField, onResult, roundName }) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(0);
  const inputRef = useRef();
  const [busy, setBusy] = useState(false);
  const stripRef = useRef();
  const drag = useDragControls();
  const count = matches.length;
  const i = Math.min(index, Math.max(0, count - 1));
  const go = (n) => { if (n < 0 || n >= count || n === i) return; setDir(n > i ? 1 : -1); setIndex(n); };

  useEffect(() => { setIndex(0); }, [matches.length && matches[0]?.id]);
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowLeft') go(i + 1); // RTL: left is forward
      if (e.key === 'ArrowRight') go(i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { stripRef.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [i]);

  if (!count) return <p className="text-slate-400 text-center py-10">אין משחקים במחזור הזה</p>;
  const m = matches[i];
  const d = drafts[m.id];
  const table = shownOdds(m, d);
  const analyze = async (file) => {
    if (!file) return;
    setBusy(true);
    try { setField(m.id, 'score_odds', await analyzeScoringImage(file)); }
    catch (err) { alert('שגיאה בניתוח התמונה: ' + err.message); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  const arrow = 'h-11 w-11 rounded-full border border-slate-600 bg-slate-800/80 text-white inline-flex items-center justify-center hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800/80';

  return (
    <div dir="rtl" className="space-y-3">
      {/* counter + arrows */}
      <div className="flex items-center justify-between gap-3">
        <button type="button" className={arrow} onClick={() => go(i - 1)} disabled={i === 0} aria-label="המשחק הקודם"><ChevronRight className="w-5 h-5" /></button>
        <div className="text-center">
          <div className="text-white font-black text-lg tabular-nums">{i + 1} <span className="text-slate-400 font-medium text-sm">מתוך</span> {count}</div>
          {roundName && <div className="text-[11px] text-slate-400">{roundName}</div>}
        </div>
        <button type="button" className={arrow} onClick={() => go(i + 1)} disabled={i === count - 1} aria-label="המשחק הבא"><ChevronLeft className="w-5 h-5" /></button>
      </div>

      {/* strip of all matches to jump to */}
      <div ref={stripRef} className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {matches.map((x, n) => (
          <button key={x.id} data-i={n} type="button" onClick={() => go(n)}
            className={`shrink-0 flex items-center gap-0.5 rounded-lg px-1.5 py-1 border transition-colors
              ${n === i ? 'border-blue-400 bg-blue-500/20' : drafts[x.id] ? 'border-amber-400/60 bg-amber-400/10' : 'border-slate-700 bg-slate-800/60 hover:bg-slate-700/60'}`}>
            <TeamFlag logo={x.team_a_logo} name={x.team_a} className="w-5 h-5" animate={false} />
            <TeamFlag logo={x.team_b_logo} name={x.team_b} className="w-5 h-5" animate={false} />
          </button>
        ))}
      </div>

      <div className="relative overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={m.id}
            custom={dir}
            variants={{ enter: (s) => ({ x: s * -60, opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (s) => ({ x: s * 60, opacity: 0 }) }}
            initial="enter" animate="center" exit="exit"
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            drag="x" dragListener={false} dragControls={drag} style={{ touchAction: 'pan-y' }}
            onPointerDown={(e) => { if (!e.target.closest('input, button, label')) drag.start(e); }}
            dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragDirectionLock
            onDragEnd={(_, info) => { if (info.offset.x > 70) go(i + 1); else if (info.offset.x < -70) go(i - 1); }}
            className={`rounded-2xl border p-4 sm:p-6 bg-slate-800/80 space-y-5 select-none cursor-grab active:cursor-grabbing ${d ? 'border-amber-400/60' : 'border-slate-700'}`}
          >
            <MatchTitle match={m} size="lg" />
            <div className="flex justify-center"><ResultButton match={m} onClick={() => onResult(m)} wide /></div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {GROUPS.map((g) => (
                <section key={g.id} className="rounded-xl bg-slate-900/40 border border-slate-700/70 p-3">
                  <h4 className="text-xs font-bold mb-2" style={{ color: GROUP_TINT[g.id] }}>{g.label}</h4>
                  <div className={`grid gap-2 ${g.id === 'exact' ? 'grid-cols-1' : g.id === 'btts' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {POINT_INPUTS.filter((p) => p.group === g.id).map((p) => (
                      <label key={p.key} className="flex flex-col gap-1">
                        <span className="text-[11px] text-slate-300 text-center">{g.id === 'exact' ? 'נקודות תוצאה מדויקת' : g.id === 'result' ? `${p.short} · ${p.label}` : <bdi dir="ltr">{p.short}</bdi>}</span>
                        <PointInput big label={p.label} optional={p.key === 'exact_score_points' && !!shownOdds(m, d)} value={shownPoint(m, d, p.key)} dirty={isDirty(m, p.key)} onChange={(v) => setField(m.id, p.key, v)} />
                      </label>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <section className={`rounded-xl border p-3 ${isDirty(m, 'score_odds') ? 'border-amber-400/60 bg-amber-400/5' : 'border-slate-700/70 bg-slate-900/40'}`}>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-yellow-300">טבלת תוצאות מדויקות {table ? `· ${oddsTableCount(table)}` : ''}</h4>
                <div className="flex items-center gap-1.5">
                  {table && (
                    <button type="button" onClick={() => setField(m.id, 'score_odds', null)}
                      className="h-8 px-2 rounded-md text-xs border border-red-500/50 text-red-300 hover:bg-red-500/10">מחק</button>
                  )}
                  <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => analyze(e.target.files[0])} />
                  <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}
                    className="h-8 px-2.5 rounded-md text-xs font-semibold border border-yellow-500/70 text-yellow-300 hover:bg-yellow-500/10 inline-flex items-center gap-1 disabled:opacity-50">
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><Sparkles className="w-3.5 h-3.5" /><Upload className="w-3.5 h-3.5" /></>}
                    צילום מסך
                  </button>
                </div>
              </div>
              {table
                ? <OddsGrid compact table={table} onChange={(t) => setField(m.id, 'score_odds', t)} />
                : <p className="text-center text-sm text-slate-400 py-4">אין עדיין טבלה — העלה צילום מסך מהאתר</p>}
            </section>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
