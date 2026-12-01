"use client";

import { useEffect, useState } from "react";
import type { ComparePrices, PriceMap } from "./data";

export type PriceInfo = { prices: PriceMap; variable: Set<string>; compare: ComparePrices };

// 서버에 저장된 단가·변동 단가 표시 불러오기. 실패하면 빈 값(금액 표시만 빠짐)으로 둔다.
export function usePrices(): PriceInfo {
  const [info, setInfo] = useState<PriceInfo>({ prices: {}, variable: new Set(), compare: {} });
  useEffect(() => {
    let cancelled = false;
    fetch("/api/prices")
      .then((r) => (r.ok ? r.json() : {}) as Promise<{ prices?: PriceMap; variable?: string[]; compare?: ComparePrices }>)
      .then((d) => {
        if (!cancelled) setInfo({ prices: d.prices ?? {}, variable: new Set(d.variable ?? []), compare: d.compare ?? {} });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return info;
}
