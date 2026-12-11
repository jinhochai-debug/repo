"use client";

import { useLayoutEffect, useEffect } from "react";

const STORAGE_KEY = "keep-scroll";

export function KeepScroll() {
  useLayoutEffect(() => {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(STORAGE_KEY);
    const top = Number(raw);
    if (Number.isFinite(top) && top > 0) window.scrollTo({ top, behavior: "instant" });
  }, []);

  useEffect(() => {
    let saved = window.scrollY;
    let armed = false;
    let timer = 0;

    const arm = () => {
      saved = window.scrollY;
      sessionStorage.setItem(STORAGE_KEY, String(saved));
      armed = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        armed = false;
        sessionStorage.removeItem(STORAGE_KEY);
      }, 2000);
    };

    const onClick = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target || link.origin !== location.origin) return;
      arm();
    };

    const onSubmit = () => {
      arm();
    };

    const onScroll = () => {
      if (!armed || saved <= 0) return;
      if (window.scrollY < 8 && window.scrollY < saved - 40) {
        window.scrollTo({ top: saved, behavior: "instant" });
      }
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("scroll", onScroll, true);
      window.clearTimeout(timer);
    };
  }, []);

  return null;
}
