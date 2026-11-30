"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatEuro, formatNumber } from "@/lib/format";

export type NumberFormat = "eur" | "int";

/** Numero che scorre fino al nuovo valore (all'apertura parte da zero). Senza movimento ridotto è immediato. */
export function AnimatedNumber({ value, format = "int" }: { value: number; format?: NumberFormat }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  const first = useRef(true);
  // Prima del primo disegno si parte da zero, così non si vede il valore finale lampeggiare.
  useLayoutEffect(() => {
    if (first.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) setShown(0);
    first.current = false;
  }, []);
  useEffect(() => {
    const start = from.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, t0 = 0;
    const tick = (now: number) => {
      t0 ||= now;
      const k = still ? 1 : Math.min(1, (now - t0) / 900);
      const current = Math.round(start + (value - start) * (1 - (1 - k) ** 4));
      from.current = current;
      setShown(current);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const text = (v: number) => (format === "eur" ? formatEuro(v) : formatNumber(v));
  return <><span aria-hidden="true">{text(shown)}</span><span className="sr-only">{text(value)}</span></>;
}
