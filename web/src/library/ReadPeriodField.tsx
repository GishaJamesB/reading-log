import { describePeriod, validatePeriod, type ReadPeriodInput } from "../../../src/shared/read-period.ts";

type Kind = ReadPeriodInput["kind"];
const KINDS: [Kind, string][] = [["day", "Day"], ["month", "Month"], ["year", "Year"], ["range", "Range"], ["none", "Not set"]];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A new kind, carrying over the year/month/date the user already gave where possible. */
function switchKind(p: ReadPeriodInput, kind: Kind): ReadPeriodInput {
  const date = p.kind === "day" ? p.date : p.kind === "range" ? p.from : today();
  const year = p.kind === "month" || p.kind === "year" ? p.year : Number(date.slice(0, 4)) || new Date().getFullYear();
  const month = p.kind === "month" ? p.month : Number(date.slice(5, 7)) || 1;
  switch (kind) {
    case "none": return { kind };
    case "day": return { kind, date: p.kind === "month" || p.kind === "year" ? `${year}-${String(p.kind === "month" ? month : 1).padStart(2, "0")}-01` : date };
    case "month": return { kind, year, month };
    case "year": return { kind, year };
    case "range": return { kind, from: date, to: p.kind === "range" ? p.to : date };
  }
}

const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

export function ReadPeriodField({ period, label, labelDefault, oneDayShort, error, onPeriod, onLabel }: {
  period: ReadPeriodInput; label: string; labelDefault: string; oneDayShort: boolean; error?: string;
  onPeriod: (p: ReadPeriodInput) => void; onLabel: (label: string) => void;
}) {
  const problem = validatePeriod(period);
  const stored = describePeriod(period);
  return (
    <div className="field">
      <span className="field-label">When did you read it?</span>
      {oneDayShort && (
        <div className="note">
          The saved dates end one day early; saving will store the whole {period.kind === "year" ? "year" : "month"}.
        </div>
      )}
      <div className="segmented" role="radiogroup">
        {KINDS.map(([k, text]) => (
          <button key={k} type="button" role="radio" aria-checked={period.kind === k} className={period.kind === k ? "on" : ""}
            onClick={() => period.kind !== k && onPeriod(switchKind(period, k))}>{text}</button>
        ))}
      </div>

      {period.kind === "day" && (
        <input type="date" value={period.date} onChange={(e) => onPeriod({ ...period, date: e.target.value })} />
      )}
      {period.kind === "month" && (
        <div className="row">
          <select value={period.month} onChange={(e) => onPeriod({ ...period, month: Number(e.target.value) })}>
            {MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <input type="number" aria-label="Year" value={Number.isNaN(period.year) ? "" : period.year}
            onChange={(e) => onPeriod({ ...period, year: num(e.target.value) })} />
        </div>
      )}
      {period.kind === "year" && (
        <input type="number" aria-label="Year" value={Number.isNaN(period.year) ? "" : period.year}
          onChange={(e) => onPeriod({ ...period, year: num(e.target.value) })} />
      )}
      {period.kind === "range" && (
        <div className="row">
          <label><span className="field-label">From</span>
            <input type="date" value={period.from} onChange={(e) => onPeriod({ ...period, from: e.target.value })} /></label>
          <label><span className="field-label">To</span>
            <input type="date" value={period.to} onChange={(e) => onPeriod({ ...period, to: e.target.value })} /></label>
        </div>
      )}

      {period.kind !== "none" && (problem
        ? <div className="field-error">{problem}</div>
        : (
          <>
            <div className="hint">Saved as {stored} · label</div>
            <div className="row" style={{ marginTop: 4 }}>
              <input type="text" aria-label="Label" value={label} onChange={(e) => onLabel(e.target.value)} />
              {label !== labelDefault && labelDefault && (
                <button type="button" className="link small" style={{ flex: "none" }} onClick={() => onLabel(labelDefault)}>
                  reset to default
                </button>
              )}
            </div>
          </>
        ))}
      {error && error !== problem && <div className="field-error">{error}</div>}
    </div>
  );
}
