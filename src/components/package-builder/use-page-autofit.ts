"use client";

import React from 'react';

export const MAX_PAGE_FIT_LEVEL = 8;

type FitState = {
  key: string;
  level: number;
  overflow: boolean;
};

/**
 * Shared A4 auto-fitting hook for all Package Builder brochure pages.
 * Measures actual rendered content inside `.page-inner` (used in both Live Preview
 * and the hidden 794x1123 PDF export root) and progressively increments `fitLevel`
 * (0..8) until content fits cleanly within the fixed A4 boundary, or marks `isOverflowing`
 * when content exceeds readable A4 capacity.
 */
export function useBrochurePageAutoFit(
  contentKey: string,
  onOverflowChange?: (overflowing: boolean) => void,
) {
  const pageInnerRef = React.useRef<HTMLDivElement | null>(null);
  const [fitState, setFitState] = React.useState<FitState>({
    key: contentKey,
    level: 0,
    overflow: false,
  });

  const activeLevel = fitState.key === contentKey ? fitState.level : 0;
  const isOverflowing = fitState.key === contentKey ? fitState.overflow : false;

  const evaluateFit = React.useCallback(() => {
    const inner = pageInnerRef.current;
    if (!inner) return;

    const verticalOverflow = inner.scrollHeight > inner.clientHeight + 1;
    const horizontalOverflow = inner.scrollWidth > inner.clientWidth + 1;
    const cardEls = Array.from(
      inner.querySelectorAll('[data-autofit-card]'),
    ) as HTMLElement[];
    const cardOverflow = cardEls.some(
      (el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2,
    );
    const hasOverflow = verticalOverflow || horizontalOverflow || cardOverflow;

    setFitState((prev) => {
      const currentLevel = prev.key === contentKey ? prev.level : 0;
      if (hasOverflow) {
        if (currentLevel < MAX_PAGE_FIT_LEVEL) {
          return { key: contentKey, level: currentLevel + 1, overflow: false };
        }
        if (prev.key === contentKey && prev.overflow && prev.level === currentLevel) {
          return prev;
        }
        return { key: contentKey, level: currentLevel, overflow: true };
      }
      if (prev.key === contentKey && !prev.overflow && prev.level === currentLevel) {
        return prev;
      }
      return { key: contentKey, level: currentLevel, overflow: false };
    });
  }, [contentKey]);

  React.useLayoutEffect(() => {
    evaluateFit();
  }, [evaluateFit, fitState.level, fitState.key]);

  React.useEffect(() => {
    const inner = pageInnerRef.current;
    if (!inner || typeof ResizeObserver === 'undefined') return;
    let frameId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        evaluateFit();
      });
    });
    observer.observe(inner);
    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [evaluateFit]);

  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) evaluateFit();
    });
    return () => {
      cancelled = true;
    };
  }, [evaluateFit]);

  React.useEffect(() => {
    onOverflowChange?.(isOverflowing);
  }, [isOverflowing, onOverflowChange]);

  return {
    pageInnerRef,
    fitLevel: activeLevel,
    isOverflowing,
  };
}
