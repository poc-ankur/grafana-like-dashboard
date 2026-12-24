/** What the guide can see of the app, read at the moment it is asked. */

import { useAssistant } from "../features/ai/data/assistantStore";
import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import type { Screen } from "../features/guide/domain/lessons";
import { useScope } from "../shared/scope/scopeStore";
import { useUi } from "./uiStore";

export function readScreen(): Screen {
  const view = useUi.getState().dashView;
  const scope = useScope.getState();
  const panels = useDashboard.getState().dashboard.panels;
  const placed = panels.flatMap((p) => (p.layouts[view] ? [{ id: p.id, ...p.layouts[view] }] : []));
  const messages = useAssistant.getState().conversation.messages;
  return {
    view,
    range: scope.range,
    deviceId: scope.deviceId,
    panels: panels.length,
    positions: placed.map((p) => `${p.id}:${p.x},${p.y}`).join(";"),
    sizes: placed.map((p) => `${p.id}:${p.w}x${p.h}`).join(";"),
    silentNoteOpen: document.querySelector('[data-help="silent"][aria-expanded="true"]') !== null,
    expanded: document.querySelector('[aria-label="Close expanded view"]') !== null,
    preview: messages.some((m) => m.role === "assistant" && m.reply.type === "preview" && m.reply.status === "open"),
    investigations: messages.filter((m) => m.role === "user" && m.text.startsWith("Investigate “")).length,
  };
}

