import { useRef, type TouchEvent } from "react";
import type { Message } from "../types/message";

export function useSwipeReply(
  enabled: boolean,
  onReply: (m: Message) => void,
  onSwipeStart: () => void,
) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const distance = useRef(0);

  const reset = (el: HTMLElement) => {
    if (distance.current > 0) {
      el.style.transition = "transform 150ms";
      el.style.transform = "";
      setTimeout(() => {
        el.style.transition = "";
      }, 150); // give the class transition back
    }
    start.current = null;
    distance.current = 0;
  };

  return (m: Message) => ({
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      if (!enabled || e.touches.length !== 1) return;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      if (!start.current) return;
      const dx = e.touches[0].clientX - start.current.x;
      const dy = Math.abs(e.touches[0].clientY - start.current.y);
      if (distance.current === 0) {
        if (dy > 10 && dy > dx) start.current = null; // it's a scroll
        if (dx < 10 || dy > dx) return;
        onSwipeStart();
      }
      distance.current = Math.max(1, Math.min(dx, 80));
      e.currentTarget.style.transition = "none";
      e.currentTarget.style.transform = `translateX(${distance.current}px)`;
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const swiped = distance.current >= 60;
      reset(e.currentTarget);
      if (swiped) onReply(m);
    },
    onTouchCancel: (e: TouchEvent<HTMLElement>) => reset(e.currentTarget),
  });
}
