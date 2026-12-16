"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const InternalHistoryContext = createContext(false);

export function NavigationHistoryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const currentPath = useRef(pathname);
  const historyLength = useRef<number | null>(null);
  const [hasInternalHistory, setHasInternalHistory] = useState(false);

  useEffect(() => {
    const nextHistoryLength = window.history.length;
    if (currentPath.current !== pathname) {
      if (
        historyLength.current !== null &&
        nextHistoryLength > historyLength.current
      ) {
        setHasInternalHistory(true);
      }
      currentPath.current = pathname;
    }
    historyLength.current = nextHistoryLength;
  }, [pathname]);

  return (
    <InternalHistoryContext.Provider value={hasInternalHistory}>
      {children}
    </InternalHistoryContext.Provider>
  );
}

export function useHasInternalHistory() {
  return useContext(InternalHistoryContext);
}
