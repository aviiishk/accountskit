'use client';
import { useEffect } from 'react';
import { onWide } from '@/lib/scroll';

/** Parts further down rise as they arrive. Only what is still below the screen may start hidden. */
function rise() {
  const below = [...document.querySelectorAll<HTMLElement>('[data-reveal]')].filter(
    (el) => el.getBoundingClientRect().top > innerHeight,
  );
  const show = (el: HTMLElement) => el.style.removeProperty('opacity');
  const seen = new IntersectionObserver(
    (entries) =>
      entries
        .filter((e) => e.isIntersecting)
        .forEach(({ target }, i) => {
          seen.unobserve(target);
          show(target as HTMLElement);
          target.animate(
            [
              { opacity: 0, transform: 'translateY(24px)' },
              { opacity: 1, transform: 'none' },
            ],
            {
              duration: 700,
              delay: i * 70,
              easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
              fill: 'backwards',
            },
          );
        }),
    { rootMargin: '0px 0px -12% 0px' },
  );
  for (const el of below) {
    el.style.opacity = '0';
    seen.observe(el);
  }
  return () => {
    seen.disconnect();
    below.forEach(show);
  };
}

/**
 * Scroll motion for the home page: parts that rise, softer wheel scrolling, and pictures that settle flat. The page is
 * complete without it. People who ask for less motion get none of it, and touch and keyboard scrolling stay the
 * browser's own. Other pages have nothing that needs it.
 */
export function SiteMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const still = rise();
    const narrow = onWide(({ gsap, ScrollTrigger }) => {
      let here = true;
      let stop = () => {};
      if (matchMedia('(hover: hover) and (pointer: fine)').matches)
        void import('lenis').then(
          ({ default: Lenis }) => {
            if (!here) return;
            const wheel = new Lenis({ lerp: 0.14, anchors: true });
            const tick = (seconds: number) => wheel.raf(seconds * 1000);
            wheel.on('scroll', ScrollTrigger.update);
            gsap.ticker.add(tick);
            gsap.ticker.lagSmoothing(0);
            stop = () => {
              gsap.ticker.remove(tick);
              wheel.destroy();
            };
          },
          () => {}, // the wheel then works as usual
        );
      const ctx = gsap.context(() =>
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
        ),
      );
      return () => {
        here = false;
        ctx.revert();
        stop();
      };
    });
    return () => {
      still();
      narrow();
    };
  }, []);
  return null;
}
