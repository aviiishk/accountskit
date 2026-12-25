/** GSAP and its scroll part, fetched once and only after the page can be read. */
const loadScroll = async () => {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
  gsap.registerPlugin(ScrollTrigger);
  return { gsap, ScrollTrigger };
};
type Scroll = Awaited<ReturnType<typeof loadScroll>>;

/**
 * Runs scroll motion on wide screens, and takes it back when the screen becomes narrow or the page is left. Phones and
 * tablets never download it.
 */
export function onWide(run: (scroll: Scroll) => () => void): () => void {
  const wide = matchMedia('(min-width: 1024px)'); // the `lg` of Tailwind, where the page has room for it
  let undo: (() => void) | undefined;
  let turn = 0;
  const change = () => {
    const mine = ++turn;
    undo?.();
    undo = undefined;
    if (wide.matches)
      void loadScroll().then(
        (scroll) => {
          if (mine === turn) undo = run(scroll);
        },
        () => {}, // the page is complete without it
      );
  };
  change();
  wide.addEventListener('change', change);
  return () => {
    turn++;
    undo?.();
    wide.removeEventListener('change', change);
  };
}
