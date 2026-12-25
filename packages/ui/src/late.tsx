'use client';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';

/** Around a part whose code arrives later. If it never arrives, the rest of the page stays as it is. */
export class Late extends Component<{ failed: ReactNode; children: ReactNode }, { lost: boolean }> {
  override state = { lost: false };
  static getDerivedStateFromError = () => ({ lost: true });
  override render() {
    return this.state.lost ? this.props.failed : this.props.children;
  }
}

/** Shows `waiting` until this place comes near the screen, so that a heavy part below it costs nothing before. */
export function WhenNear({ waiting, children }: { waiting: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), {
      rootMargin: '200px 0px',
    });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={box} className="h-full">
      {near ? children : waiting}
    </div>
  );
}
