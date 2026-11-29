"use client";

import { useEffect, useState } from "react";
import type { PriceMap } from "./data";

// 서버에 저장된 단가 불러오기. 실패하면 빈 값(금액 표시만 빠짐)으로 둔다.
export function usePrices() {
  const [prices, setPrices] = useState<PriceMap>({});
  useEffect(() => {
    let cancelled = false;
    fetch("/api/prices")
      .then((r) => (r.ok ? r.json() : { prices: {} }))
      .then((d) => {
        if (!cancelled) setPrices(d.prices ?? {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return prices;
}
