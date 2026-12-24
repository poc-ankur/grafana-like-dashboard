/** An answer about the data. It asks for its readings when it is first seen and
 *  again if the conversation is reopened, always as of the moment the question
 *  was asked, so it never turns into a live figure or a remembered one. */

import { useEffect, useMemo, useRef, useState } from "react";
import { useUi } from "../../../app/uiStore";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { useQuery } from "../../../shared/query/useQuery";
import { answerRequest, answerWords, emptyWords, moment, nextQuestions, scopeWords } from "../domain/answer";
import type { AnswerReply } from "../domain/conversation";
import type { MessageActions } from "./AssistantMessage";
import { SOURCE } from "./labels";
import { card, chip, secondary } from "./styles";

/** A long conversation holds many answers, and queries run one at a time: only
 *  the ones scrolled to are worked out. */
function useSeen<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !ref.current) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

export function AnswerMessage({ id, reply, busy, latest, actions }: { id: string; reply: AnswerReply; busy: boolean; latest: boolean; actions: MessageActions }) {
  const [ref, seen] = useSeen<HTMLLIElement>();
  const [openedAt] = useState(() => Date.now());
  const forcedFault = useUi((s) => s.forcedFault);
  const request = useMemo(() => (seen ? answerRequest(reply) : null), [seen, reply]);
  const { result } = useQuery(request, [request, forcedFault], latest ? HIGH_PRIORITY : undefined);

  const words = useMemo(() => (result.status === "ok" ? answerWords(reply, result) : null), [reply, result]);
  const lines = words?.lines ?? (result.status === "empty" ? [emptyWords(result.reason, reply)] : []);
  const spoken =
    result.status === "loading" ? null : [...(result.status === "error" ? ["The readings couldn't be loaded.", result.error.message] : lines), words?.leftOut, ...reply.notes].filter(Boolean).join(" ");

  const { onSpoken } = actions;
  useEffect(() => {
    if (latest && spoken !== null) onSpoken(id, spoken);
  }, [latest, spoken, id, onSpoken]);

  return (
    <li ref={ref} className={card} aria-busy={result.status === "loading"}>
      {result.status === "loading" && <p className="animate-pulse text-[13px] text-muted motion-reduce:animate-none">Fetching readings…</p>}
      {result.status === "error" && (
        <>
          <p className="text-[13px] leading-relaxed text-crit-ink">The readings couldn't be loaded. {result.error.message}</p>
          <button type="button" onClick={result.retry} className={secondary + " mt-2"}>
            Try again
          </button>
        </>
      )}
      {lines.map((line) => (
        <p key={line} className="mb-1 text-[13px] leading-relaxed text-ink">
          {line}
        </p>
      ))}

      {words && words.items.length > 0 && (
        <div className="mt-2">
          <p className="text-[12px] text-muted">{words.itemsAre}</p>
          <ul aria-label={words.itemsAre} className="mt-1 max-h-[220px] divide-y divide-line overflow-y-auto">
            {words.items.map((item) => (
              <li key={item.label} className="flex items-baseline justify-between gap-3 py-1 text-[12px]">
                <span className="min-w-0 truncate text-ink">{item.label}</span>
                <span className={"shrink-0 tabular-nums " + (item.level === "crit" ? "text-crit-ink" : item.level === "warn" ? "text-warn-ink" : "text-ink")}>
                  {item.value}
                  {item.level && <span> · {item.level === "crit" ? "critical" : "warning"}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {words?.leftOut && <p className="mt-2 text-[12px] leading-relaxed text-warn-ink">{words.leftOut}</p>}
      {reply.notes.map((n) => (
        <p key={n} className="mt-1.5 rounded-[8px] bg-warn/15 px-2.5 py-1.5 text-[12px] leading-relaxed text-warn-ink">
          {n}
        </p>
      ))}
      <p className="mt-2 text-[12px] text-muted">
        {(reply.source === "model" || reply.source === "fallback") && <span className="mb-0.5 block">{SOURCE[reply.source]}</span>}
        {scopeWords(reply)} · As of {moment(reply.asOf, Math.max(openedAt, reply.asOf))}
      </p>

      {reply.spec && reply.ask !== "summary" && (
        <button type="button" disabled={busy} onClick={() => actions.onShowAsPanel(id)} className={secondary + " mt-2"}>
          Show as panel
          <span className="sr-only">: {reply.spec.title}</span>
        </button>
      )}
      {latest && result.status === "ok" && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Ask next">
          {nextQuestions(reply).map((q) => (
            <li key={q}>
              <button type="button" disabled={busy} onClick={() => actions.onSay(q)} className={chip}>
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
