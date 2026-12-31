'use client';

import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Area, GRID_SIZE } from '@/utils/gridUtils';

// Zoom is the size of a square: at 1, the opening 25 fit across the view.
const MAX_ZOOM = 4;
const COMFORTABLE_WIDTH = 850; // squares about as wide as a fingertip
const FIT = 0; // zoomed out as far as it goes, so the whole board shows

const clamp = (zoom: number, area: Area) =>
  Math.min(MAX_ZOOM, Math.max(GRID_SIZE / area.cols, zoom));

// Zooms the board with a pinch or the +/- buttons, keeping the point under your
// fingers (or the middle of the view) still. When the board grows, squares stay
// where they are, unless the whole board was showing: then it all still shows.
export function useBoardZoom(viewRef: RefObject<HTMLDivElement | null>, area: Area) {
  const [wanted, setWanted] = useState(FIT);
  const zoom = clamp(wanted, area);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const shown = useRef({ zoom, area }); // as last laid out
  // Which spot on the board should sit at which point on screen after a change
  const anchor = useRef<{ row: number; col: number; x: number; y: number } | null>(null);

  const spotAt = (x: number, y: number) => {
    const view = viewRef.current;
    const board = view?.firstElementChild?.getBoundingClientRect();
    if (!view || !board) return null;
    const cell = (shown.current.zoom * view.clientWidth) / GRID_SIZE;
    const { top, left } = shown.current.area;
    return { row: top + (y - board.top) / cell, col: left + (x - board.left) / cell, x, y };
  };

  const middleOfView = () => {
    const view = viewRef.current!.getBoundingClientRect();
    const top = Math.max(view.top, 0);
    const bottom = Math.min(view.bottom, window.innerHeight);
    return [view.left + view.width / 2, (top + bottom) / 2] as const;
  };

  const zoomTo = (next: number, x: number, y: number) => {
    const target = clamp(next, area);
    if (target === zoomRef.current) return;
    anchor.current = spotAt(x, y);
    zoomRef.current = target;
    setWanted(target === clamp(FIT, area) ? FIT : target);
  };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  // On a phone, start zoomed in enough to read the tiles.
  useLayoutEffect(() => {
    const width = viewRef.current?.clientWidth;
    if (width && width < COMFORTABLE_WIDTH / 1.3) {
      setWanted(Math.min(MAX_ZOOM, COMFORTABLE_WIDTH / width));
    }
  }, [viewRef]);

  useLayoutEffect(() => {
    // Growing upwards or to the left would otherwise push everything along.
    // The board's own corner hasn't moved yet, so this still finds the old spot.
    if (shown.current.area !== area) anchor.current ??= spotAt(...middleOfView());
    shown.current = { zoom, area };
    const view = viewRef.current;
    const board = view?.firstElementChild?.getBoundingClientRect();
    if (!view || !board || !anchor.current) return;
    const { row, col, x, y } = anchor.current;
    const cell = (zoom * view.clientWidth) / GRID_SIZE;
    view.scrollLeft += board.left + (col - area.left) * cell - x;
    // Either the frame scrolls up and down (phones) or the whole page does.
    const before = view.scrollTop;
    const distance = board.top + (row - area.top) * cell - y;
    view.scrollTop += distance;
    if (view.scrollHeight <= view.clientHeight + 1) {
      window.scrollBy(0, distance - (view.scrollTop - before));
    }
    anchor.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, area, viewRef]);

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
    if (viewRef.current) zoomTo(zoomRef.current * factor, ...middleOfView());
  };

  return { zoom, zoomBy, canZoomIn: zoom < MAX_ZOOM, canZoomOut: zoom > clamp(FIT, area) };
}
