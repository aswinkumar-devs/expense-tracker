import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly interpolates a numeric value over `duration` ms using cubic ease-out.
 * Jumps immediately when the user prefers reduced motion.
 */
export function useAnimatedNumber(target: number, duration = 180, initialValue?: number): number {
  const init = initialValue ?? target;
  const [display, setDisplay] = useState(init);
  const currentRef = useRef(init);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === target) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    let raf = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = startVal + (target - startVal) * eased;
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return display;
}
