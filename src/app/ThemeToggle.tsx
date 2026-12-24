/**
 * Light/dark switch in the shell's sidebar. It lives there,
 * not in a page's scope bar, because the theme is app-wide: every Dashboards
 * view (and every other page) reads it, so it belongs where all of them
 * share the sidebar. The label names the theme you will *get*, which is what a
 * screen-reader user needs to hear; the icon is the same, as a glance cue.
 */

import { useUi } from "./uiStore";
import { Icon } from "../shared/ui/Icon";
import { helpTarget } from "../shared/help/targets";

export function ThemeToggle() {
  const theme = useUi((s) => s.theme);
  const toggleTheme = useUi((s) => s.toggleTheme);
  const target = theme === "light" ? "dark" : "light";

  return (
    <button type="button" {...helpTarget("theme")} className="shell-button" onClick={toggleTheme} aria-label={`Switch to ${target} theme`} title={`Switch to ${target} theme`}>
      <Icon name={target === "dark" ? "moon" : "sun"} />
      <span className="rail-label" aria-hidden="true">{target === "dark" ? "Dark" : "Light"}</span>
    </button>
  );
}
