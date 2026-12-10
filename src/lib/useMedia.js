import { useEffect, useState } from "react";

// true while the window matches a CSS media query, e.g. useMedia("(max-width: 1180px)")
export function useMedia(query) {
  const get = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false);
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const upd = () => setOn(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, [query]);
  return on;
}

// Screen widths where a side panel stops taking its own column and slides over the post instead
export const RIGHT_DRAWER_Q = "(max-width: 1180px)";
export const LEFT_DRAWER_Q = "(max-width: 900px)";
