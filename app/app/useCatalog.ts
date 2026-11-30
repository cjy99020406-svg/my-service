"use client";

import { useCallback, useEffect, useState } from "react";
import type { Catalog } from "./data";

// 품목·발주처·발주 묶음 목록 불러오기 (Phase 5).
// 지난번 받은 목록을 이 기기에 기억해 두고 먼저 보여준 뒤, 서버에서 새 목록을 받아 바꾼다.

const CACHE_KEY = "wooki-catalog-v1";

type Cached = { catalog: Catalog; version: number };

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

export function writeCatalogCache(c: Cached) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    // 무시
  }
}

export function useCatalog() {
  const [state, setState] = useState<Cached | null>(() => (typeof window === "undefined" ? null : readCache()));
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/catalog");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "품목 목록을 불러오지 못했어요.");
      const next = { catalog: d.catalog as Catalog, version: d.version as number };
      setState(next);
      writeCatalogCache(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "품목 목록을 불러오지 못했어요.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "품목 목록을 불러오지 못했어요.");
        return { catalog: d.catalog as Catalog, version: d.version as number };
      })
      .then((next) => {
        if (cancelled) return;
        setState(next);
        writeCatalogCache(next);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "품목 목록을 불러오지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    catalog: state?.catalog ?? null,
    version: state?.version ?? null,
    error,
    refresh,
    set: (c: Cached) => {
      setState(c);
      writeCatalogCache(c);
    },
  };
}
