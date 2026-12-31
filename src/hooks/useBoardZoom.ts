'use client';

import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

const MIN_ZOOM = 1; // the whole board fits
const MAX_ZOOM = 4;
const COMFORTABLE_WIDTH = 850; // squares about as wide as a fingertip

const clamp = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

// Zooms the board with a pinch or the +/- buttons, keeping the point under your
// fingers (or the middle of the view) still.
export function useBoardZoom(viewRef: RefObject<HTMLDivElement | null>) {
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  // Where on the board (0–1) should sit at which point on screen after zooming
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);

  const zoomTo = (next: number, x: number, y: number) => {
    const board = viewRef.current?.firstElementChild?.getBoundingClientRect();
    if (!board) return;
    anchor.current = { fx: (x - board.left) / board.width, fy: (y - board.top) / board.height, x, y };
    zoomRef.current = clamp(next);
    setZoom(zoomRef.current);
  };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  // On a phone, start zoomed in enough to read the tiles.
  useLayoutEffect(() => {
    const width = viewRef.current?.clientWidth;
    if (width && width < COMFORTABLE_WIDTH / 1.3) {
      zoomRef.current = clamp(COMFORTABLE_WIDTH / width);
      setZoom(zoomRef.current);
    }
  }, [viewRef]);

  useLayoutEffect(() => {
    const view = viewRef.current;
    const board = view?.firstElementChild?.getBoundingClientRect();
    if (!view || !board || !anchor.current) return;
    const { fx, fy, x, y } = anchor.current;
    view.scrollLeft += board.left + fx * board.width - x;
    // Either the frame scrolls up and down (phones) or the whole page does.
    const before = view.scrollTop;
    const distance = board.top + fy * board.height - y;
    view.scrollTop += distance;
    if (view.scrollHeight <= view.clientHeight + 1) {
      window.scrollBy(0, distance - (view.scrollTop - before));
    }
    anchor.current = null;
  }, [zoom, viewRef]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let pinch: { distance: number; zoom: number } | null = null;
    const measure = ({ touches: [a, b] }: TouchEvent) => ({
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    });
    const start = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        event.preventDefault(); // or the browser scrolls with both fingers as well
        // A finger that landed on a tile was about to drag it; call that off.
        document.dispatchEvent(new PointerEvent('pointercancel'));
        pinch = { distance: measure(event).distance, zoom: zoomRef.current };
      }
    };
    const move = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const { distance, x, y } = measure(event);
      zoomToRef.current((pinch.zoom * distance) / pinch.distance, x, y);
    };
    const end = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };
    view.addEventListener('touchstart', start, { passive: false });
    view.addEventListener('touchmove', move, { passive: false });
    view.addEventListener('touchend', end);
    view.addEventListener('touchcancel', end);
    return () => {
      view.removeEventListener('touchstart', start);
      view.removeEventListener('touchmove', move);
      view.removeEventListener('touchend', end);
      view.removeEventListener('touchcancel', end);
    };
  }, [viewRef]);

  const zoomBy = (factor: number) => {
    const view = viewRef.current?.getBoundingClientRect();
    if (!view) return;
    const top = Math.max(view.top, 0);
    const bottom = Math.min(view.bottom, window.innerHeight);
    zoomTo(zoomRef.current * factor, view.left + view.width / 2, (top + bottom) / 2);
  };

  return { zoom, zoomBy, canZoomIn: zoom < MAX_ZOOM, canZoomOut: zoom > MIN_ZOOM };
}
