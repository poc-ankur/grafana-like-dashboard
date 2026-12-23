/**
 * Ask bar — the primary way to add a panel.
 *
 * This is the feature that justifies the claim that BytePrism is easier than
 * Grafana: adding a panel is a sentence, and the form is the fallback for
 * precision rather than the only route.
 *
 * Two behaviours matter more than the parsing itself. A repair is shown, not
 * absorbed. An ambiguous request produces a question, not a guess.
 */

import { useRef, useState } from "react";
import { Icon } from "../../../shared/ui/Icon";
import { parsePrompt, type ClarifyOption, type ParseResult } from "../data/providers";
import type { Repair } from "../data/repair";
import { useScope } from "../../../shared/scope/scopeStore";
import { makePanel, type PanelSpec } from "../../dashboards/domain/panelSpec";

// Bytebeam's own phrasing: rollouts by cohort, connectivity as Device
// Pulse sees it, platform ingest, and a battery signal by hardware model.
const SUGGESTIONS = [
  "show firmware update success for cohort B",
  "devices offline in the last hour",
  "firmware update failures by cohort",
  "max cell temperature by model",
  "ingest rate by stream",
];

/**
 * `onAddPanel` is handed in by the page that owns the dashboard, so the AI
 * feature never reaches into the dashboard's store (features do not import each
 * other's data). The ask bar produces a PanelSpec and offers it; the page
 * decides what adding means.
 */
export function AskBar({ onAddPanel }: { onAddPanel: (spec: PanelSpec) => void }) {
  const addPanel = onAddPanel;
  const fleetId = useScope((s) => s.fleetId);
  const range = useScope((s) => s.range);
  const setRange = useScope((s) => s.setRange);

  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [repairs, setRepairs] = useState<Repair[]>([]);
  const [lastPrompt, setLastPrompt] = useState("");
  // Suggestion chips only while the bar is in use: shown permanently they are
  // four more things above the first chart. Closing is delayed a beat so a click
  // on a chip still lands (the input blurs on mousedown, before the click).
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const run = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setResult(null);
    setRepairs([]);
    setLastPrompt(trimmed);

    const parsed = await parsePrompt(trimmed, { fleetId, range });
    setBusy(false);

    if (parsed.kind === "panel") {
      addPanel(parsed.spec);
      if (parsed.range && parsed.range !== range) setRange(parsed.range);
      setRepairs(parsed.repairs);
      setResult(parsed);
      setPrompt("");
      return;
    }
    setResult(parsed);
  };

  const chooseClarification = (option: ClarifyOption) => {
    const spec = makePanel({
      title: option.label.replace(/\s*\([^)]*\)$/, ""),
      viz: "timeseries",
      stream: option.stream,
      field: option.field,
      aggregation: "avg",
      layout: { w: 6, h: 7 },
      createdBy: "ai",
      prompt: lastPrompt,
    });
    addPanel(spec);
    setResult(null);
    setPrompt("");
    inputRef.current?.focus();
  };

  return (
    <div
      className="flex flex-col gap-2"
      onFocus={() => {
        window.clearTimeout(closeTimer.current);
        setOpen(true);
      }}
      onBlur={() => {
        window.clearTimeout(closeTimer.current);
        closeTimer.current = window.setTimeout(() => setOpen(false), 150);
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(prompt);
        }}
        className="flex gap-2"
      >
        <label className="sr-only" htmlFor="ask">
          Describe a panel to add
        </label>
        <input
          id="ask"
          ref={inputRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe a panel — “firmware update failures by cohort”"
          className="min-h-[44px] flex-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-3.5 text-[14px] text-ink placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={busy || prompt.trim().length === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-[13px] font-medium text-accent-ink disabled:bg-sunken disabled:text-muted"
        >
          <Icon name="sparkle" className="text-[12px]" />
          {busy ? "Reading…" : "Generate panel"}
        </button>
      </form>

      {!result && !busy && open && (
        <ul className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => {
                  setPrompt(s);
                  void run(s);
                }}
                className="rounded-full border border-line-strong px-2.5 py-1 text-[12px] text-muted hover:text-ink"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}

      {repairs.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Interpretations made">
          {repairs.map((r) => (
            <li
              key={`${r.what}-${r.from}`}
              className="rounded-full bg-warn/15 px-2.5 py-1 text-[12px] text-warn-ink"
            >
              {r.note}
            </li>
          ))}
        </ul>
      )}

      {result?.kind === "clarify" && (
        <div className="rounded-[8px] border border-line bg-surface p-3">
          <p className="text-[13px] text-ink">{result.question}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {result.options.map((option) => (
              <li key={`${option.stream}.${option.field}`}>
                <button
                  type="button"
                  onClick={() => chooseClarification(option)}
                  className="min-h-[36px] rounded-[var(--radius-control)] border border-accent-mark px-3 text-[12px] text-accent-text"
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-muted">
            asked instead of guessing · {result.source}
          </p>
        </div>
      )}

      {result?.kind === "refuse" && (
        <p className="rounded-[8px] border border-line bg-surface p-3 text-[12px] text-muted">{result.reason}</p>
      )}

      {result?.kind === "panel" && (
        <p className="text-[12px] text-muted">
          Added “{result.spec.title}” · interpreted by {result.source === "model" ? "the model" : result.source === "recorded" ? "a saved example answer" : "the built-in phrase matcher"}
        </p>
      )}
    </div>
  );
}
