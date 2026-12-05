import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, Trash2 } from "lucide-react";

// The exact-score odds table (matches.score_odds: {"2:1": 7.5, …, other: 200}),
// shared by the match edit dialog and the admin's all-matches / one-match views.

// Send a bookmaker screenshot to /api/analyze-scoring; resolves to the odds table.
// "Any other score" isn't in the bookmaker's table — it defaults to 200.
export async function analyzeScoringImage(file) {
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const res = await fetch('/api/analyze-scoring', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: base64, mediaType: file.type || 'image/jpeg' }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'שגיאה בניתוח');
  return { ...data.scoring, other: Number(data.scoring?.other) > 0 ? data.scoring.other : 200 };
}

// 'other' left empty must not be saved as '' — scoring does score_odds.other ?? 0
// and an empty string slips past the ??.
export function cleanOddsTable(table) {
  if (!table) return table;
  const clean = { ...table };
  if (clean.other === '') delete clean.other;
  return clean;
}

export const oddsTableCount = (table) => (table ? Object.keys(table).filter((k) => k !== 'other').length : 0);

const parse = (s) => s.split(':').map(Number);
const COLUMNS = [
  { head: '1', keep: (h, a) => h > a, sort: ([ah, aa], [bh, ba]) => (ah + aa) - (bh + ba) || ah - bh },
  { head: 'X', keep: (h, a) => h === a, sort: ([ah], [bh]) => ah - bh },
  { head: '2', keep: (h, a) => h < a, sort: ([ah, aa], [bh, ba]) => (ah + aa) - (bh + ba) || aa - ba },
];

// The three columns (home wins / draws / away wins) plus "any other score".
export function OddsGrid({ table, onChange, compact = false }) {
  if (!table) return null;
  const set = (score, v) => onChange({ ...table, [score]: parseFloat(v) || 0 });
  const rowCls = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  return (
    <>
      <div className={`grid grid-cols-3 ${compact ? 'gap-2 mb-2' : 'gap-3 mb-4'}`} dir="ltr">
        {COLUMNS.map((col) => (
          <div key={col.head}>
            <div className="text-center font-bold text-white bg-slate-600 rounded py-1.5 mb-2 text-sm tracking-wider">{col.head}</div>
            <div className="space-y-1">
              {Object.entries(table)
                .filter(([score]) => score !== 'other' && col.keep(...parse(score)))
                .sort(([ka], [kb]) => col.sort(parse(ka), parse(kb)))
                .map(([score, odds]) => (
                  <div key={score} className={`flex justify-between items-center bg-slate-700 rounded ${rowCls}`}>
                    <span className="text-slate-300 text-sm font-mono">{score}</span>
                    <input type="number" step="0.5" inputMode="decimal" value={odds}
                      onChange={(e) => set(score, e.target.value)}
                      className="w-14 text-right bg-slate-600 text-yellow-400 font-bold rounded px-1 py-0.5 text-sm" />
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className={`flex justify-between items-center bg-slate-700 rounded px-3 py-2 ${compact ? '' : 'mb-4'}`}>
        <span className="text-slate-300 text-sm font-mono">אחר (Any other score)</span>
        <input type="number" step="0.5" inputMode="decimal" value={table.other ?? ''}
          placeholder="הזן ידנית"
          onChange={(e) => onChange({ ...table, other: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
          className="w-20 text-right bg-slate-600 text-yellow-400 font-bold rounded px-1 py-0.5 text-sm placeholder:text-slate-400 placeholder:text-xs" />
      </div>
    </>
  );
}

// The "check and confirm" pop-up. onDelete, when given, adds a delete button.
export default function ScoreOddsDialog({ open, onOpenChange, table, onChange, onSave, onDelete, title }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-slate-800 border-slate-600 text-white sm:max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-yellow-400" />
            {title || 'טבלת אודס — בדוק ואשר'}
          </DialogTitle>
        </DialogHeader>

        <OddsGrid table={table} onChange={onChange} />

        <DialogFooter className="gap-2">
          {onDelete && (
            <Button variant="outline" size="sm" className="border-red-500/60 bg-transparent text-red-400 hover:bg-red-500/10 hover:text-red-300 sm:mr-auto" onClick={onDelete}>
              <Trash2 className="w-3.5 h-3.5 ml-1" /> מחק טבלה
            </Button>
          )}
          <Button variant="outline" size="sm" className="border-slate-600 bg-transparent text-slate-200 hover:bg-slate-700 hover:text-white" onClick={() => onOpenChange(false)}>ביטול</Button>
          <Button size="sm" className="bg-green-600 hover:bg-green-500" onClick={onSave}>שמור לטבלה</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
