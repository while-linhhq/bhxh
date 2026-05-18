import { useCallback, useEffect, useRef, useState } from 'react';

import type { SettingCategory } from '../config/settings-layout';

export type SettingsNavId = SettingCategory | 'env';

const SCROLL_SPY_OFFSET_PX = 112;
const SCROLL_LOCK_MS = 900;

function sectionElementId(id: SettingsNavId): string {
  return id === 'env' ? 'settings-env' : `settings-${id}`;
}

interface UseSettingsNavSyncOptions {
  navIds: SettingsNavId[];
  enabled: boolean;
}

interface UseSettingsNavSyncResult {
  activeId: SettingsNavId;
  scrollToSection: (id: SettingsNavId) => void;
  registerNavButton: (id: SettingsNavId, el: HTMLButtonElement | null) => void;
}

export function useSettingsNavSync({
  navIds,
  enabled,
}: UseSettingsNavSyncOptions): UseSettingsNavSyncResult {
  const defaultId = navIds[0] ?? 'env';
  const [activeId, setActiveId] = useState<SettingsNavId>(defaultId);
  const scrollLockUntilRef = useRef(0);
  const navButtonsRef = useRef<Map<SettingsNavId, HTMLButtonElement>>(new Map());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (enabled && navIds.length > 0) {
      setActiveId(navIds[0]);
    }
  }, [enabled, navIds.join(',')]);

  const syncNavButtonIntoView = useCallback((id: SettingsNavId) => {
    navButtonsRef.current.get(id)?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, []);

  const pickActiveFromScroll = useCallback(() => {
    if (Date.now() < scrollLockUntilRef.current || navIds.length === 0) return;

    let current: SettingsNavId = navIds[0];
    for (const id of navIds) {
      const el = document.getElementById(sectionElementId(id));
      if (!el) continue;
      if (el.getBoundingClientRect().top <= SCROLL_SPY_OFFSET_PX) {
        current = id;
      }
    }

    setActiveId((prev) => {
      if (prev === current) return prev;
      syncNavButtonIntoView(current);
      return current;
    });
  }, [navIds, syncNavButtonIntoView]);

  useEffect(() => {
    if (!enabled || navIds.length === 0) return undefined;

    const onScroll = () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(pickActiveFromScroll);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    pickActiveFromScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [enabled, navIds, pickActiveFromScroll]);

  const scrollToSection = useCallback(
    (id: SettingsNavId) => {
      const el = document.getElementById(sectionElementId(id));
      if (!el) return;

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollLockUntilRef.current = Date.now() + (reducedMotion ? 0 : SCROLL_LOCK_MS);
      setActiveId(id);
      syncNavButtonIntoView(id);

      el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });

      if (reducedMotion) {
        pickActiveFromScroll();
        return;
      }

      const release = () => {
        scrollLockUntilRef.current = 0;
        pickActiveFromScroll();
      };
      if ('onscrollend' in window) {
        window.addEventListener('scrollend', release, { once: true });
      } else {
        globalThis.setTimeout(release, 700);
      }
    },
    [pickActiveFromScroll, syncNavButtonIntoView],
  );

  const registerNavButton = useCallback((id: SettingsNavId, el: HTMLButtonElement | null) => {
    if (el) navButtonsRef.current.set(id, el);
    else navButtonsRef.current.delete(id);
  }, []);

  return {
    activeId,
    scrollToSection,
    registerNavButton,
  };
}
