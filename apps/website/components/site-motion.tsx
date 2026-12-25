'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { loadScroll } from '@/lib/scroll';

/**
 * Scroll motion for the whole site: softer wheel scrolling, parts that rise as they arrive, and pictures that settle
 * flat. The page is complete without it. People who ask for less motion get none of it, and touch and keyboard
 * scrolling stay the browser's own.
 */
export function SiteMotion() {
  const path = usePathname();
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let left = false;
    let undo = () => {};
    void (async () => {
      const [{ gsap, ScrollTrigger }, { default: Lenis }] = await Promise.all([
        loadScroll(),
        import('lenis'),
      ]);
      if (left) return;
      const wheel = matchMedia('(hover: hover) and (pointer: fine)').matches
        ? new Lenis({ lerp: 0.14, anchors: true })
        : null;
      const tick = (seconds: number) => wheel?.raf(seconds * 1000);
      if (wheel) {
        wheel.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(tick);
        gsap.ticker.lagSmoothing(0);
      }
      const ctx = gsap.context(() => {
        // Only what is still below the screen may start hidden, so nothing that has been seen disappears.
        const below = gsap.utils
          .toArray<HTMLElement>('[data-reveal]')
          .filter((el) => el.getBoundingClientRect().top > innerHeight);
        gsap.set(below, { y: 24, opacity: 0 });
        ScrollTrigger.batch(below, {
          start: 'top 88%',
          once: true,
          onEnter: (els) =>
            gsap.to(els, { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.07 }),
        });
        gsap.utils.toArray<HTMLElement>('[data-settle]').forEach((el) =>
          gsap.fromTo(
            el,
            { rotateX: 9, scale: 0.96, transformPerspective: 1400, transformOrigin: '50% 0%' },
            {
              rotateX: 0,
              scale: 1,
              ease: 'none',
              scrollTrigger: { trigger: el, start: 'top 95%', end: 'top 35%', scrub: true },
            },
          ),
        );
      });
      undo = () => {
        ctx.revert();
        gsap.ticker.remove(tick);
        wheel?.destroy();
      };
    })();
    return () => {
      left = true;
      undo();
    };
  }, [path]);
  return null;
}
