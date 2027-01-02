/**
 * The sidebar on a phone: a drawer behind a Menu button. A 64px rail of unnamed
 * icons took a sixth of a 375px screen and said less than a menu does.
 *
 * The sidebar stays in the page while closed, because Help and the walkthrough
 * look for the controls in it by name and ask whatever folds them to open.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { useCoach } from "../features/guide/data/coachStore";
import { UNFOLD_EVENT } from "../shared/help/targets";
import { keepTabInside } from "../shared/ui/keepTabInside";
import { PHONE_QUERY } from "../shared/ui/phone";
import { useMediaQuery } from "../shared/ui/useMediaQuery";
import { useUi } from "./uiStore";

export function useNavDrawer() {
  const phone = useMediaQuery(PHONE_QUERY);
  const [wanted, setWanted] = useState(false);
  const open = phone && wanted;
  const drawer = useRef<HTMLDivElement | null>(null);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setWanted(false), []);

  useEffect(() => {
    const el = drawer.current;
    const unfold = () => setWanted(true);
    el?.addEventListener(UNFOLD_EVENT, unfold);
    return () => el?.removeEventListener(UNFOLD_EVENT, unfold);
  }, []);

  // A window made wider and narrow again should not find the drawer open.
  if (!phone && wanted) setWanted(false);

  // Things that need the page the drawer covers: the command list, and a
  // walkthrough step, which opens the drawer again if it points into it.
  useEffect(() => {
    const offPalette = useUi.subscribe((s) => {
      if (s.paletteOpen) setWanted(false);
    });
    const offCoach = useCoach.subscribe((s, before) => {
      if (s.at !== before.at) setWanted(false);
    });
    return () => {
      offPalette();
      offCoach();
    };
  }, []);

  // Focus in on open; back to the Menu button on close, unless it has gone on to
  // something else, such as the command list.
  useEffect(() => {
    if (!open) return;
    const el = drawer.current;
    const back = menuButton.current;
    closeButton.current?.focus();
    return () => {
      const at = document.activeElement;
      if (at === null || at === document.body || el?.contains(at)) back?.focus();
    };
  }, [open]);

  const dialogProps = phone
    ? {
        role: "dialog",
        "aria-modal": true,
        "aria-label": "Menu",
        "data-folded": open ? undefined : "",
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            close();
            return;
          }
          keepTabInside(event, drawer.current);
        },
        onMouseDown: (event: MouseEvent) => {
          if (event.target !== event.currentTarget) return;
          // The press would otherwise take focus off the Menu button again.
          event.preventDefault();
          close();
        },
      }
    : {};

  return { phone, open, show: () => setWanted(true), close, drawer, menuButton, closeButton, dialogProps };
}
