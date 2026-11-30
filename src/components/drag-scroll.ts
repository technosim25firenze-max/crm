"use client";
import { useEffect, useRef } from "react";

const EDGE = 96; // ampiezza (px) della zona sensibile vicino ai bordi
const MAX_SPEED = 18; // px per fotogramma quando si è sul bordo o oltre

/** Velocità di scorrimento per la posizione del puntatore: negativa a sinistra, positiva a destra, 0 al centro. */
export function edgeSpeed(x: number, left: number, right: number): number {
  const edge = Math.min(EDGE, (right - left) / 4);
  if (edge <= 0) return 0;
  const depth = x < left + edge ? -(left + edge - x) : x > right - edge ? x - (right - edge) : 0;
  return Math.sign(depth) * Math.ceil(Math.min(1, Math.abs(depth) / edge) * MAX_SPEED);
}

/**
 * Scorrimento automatico in orizzontale durante il trascinamento: avvicinando la scheda a un bordo del contenitore
 * (o superandolo) le colonne scorrono, più velocemente quanto più si è vicini. `start` va chiamato in onDragStart.
 */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  function start() {
    stop.current();
    let x: number | null = null, seen = 0, frame = 0;
    const onOver = (e: DragEvent) => { x = e.clientX; seen = performance.now(); };
    const tick = () => {
      const el = ref.current;
      // dragover arriva di continuo finché il puntatore è nella finestra: se tace, ci si ferma.
      if (el && x !== null && performance.now() - seen < 200) {
        const r = el.getBoundingClientRect();
        el.scrollLeft += edgeSpeed(x, r.left, r.right);
      }
      frame = requestAnimationFrame(tick);
    };
    stop.current = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("dragover", onOver, true);
      document.removeEventListener("dragend", stop.current, true);
      document.removeEventListener("drop", stop.current, true);
    };
    document.addEventListener("dragover", onOver, true);
    document.addEventListener("dragend", stop.current, true);
    document.addEventListener("drop", stop.current, true);
    frame = requestAnimationFrame(tick);
  }

  return { ref, start };
}
