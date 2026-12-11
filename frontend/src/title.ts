import { useEffect } from "react";

/** A tab title from its parts, with the app's separator; empty parts are left out. */
export function tabTitle(...parts: string[]): string | undefined {
  const kept = parts.filter((p) => p.trim() !== "");
  return kept.length ? kept.join(" · ") : undefined;
}

/**
 * Show `title` in the browser tab while it is set. When it becomes undefined, or the component
 * unmounts, the tab gets back the title it had before (index.html's).
 */
export function useTabTitle(title: string | undefined): void {
  useEffect(() => {
    if (title === undefined) return;
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}
