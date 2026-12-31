'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DragStartEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { getCellCoordinates, getCellIdFromCoordinates, GRID_SIZE } from '@/utils/gridUtils';
import {
  applyDrop,
  applyTranspose,
  Placement,
  restoreLayout,
  typeLetter,
} from '@/utils/placement';
import { BoardTile } from '@/utils/gameUtils';
import { playSound } from '@/utils/sounds';

export interface Cursor {
  cellId: string;
  down: boolean; // typing goes down instead of across
}

interface UseTileTableParams extends Placement {
  gameKey: string; // changes when a new game starts, which clears undo
  update: (change: (placement: Placement) => Placement) => void;
  onDump: (tileId: string) => void;
  canDump: boolean;
}

const MAX_UNDO = 100;
const AUTO_SCROLL = { threshold: { x: 0.1, y: 0.04 } };
const NO_COLLISIONS = () => [];

// What's under a point on screen: a cell id, 'tile-palette', 'trash' or null.
// Worked out from the board's position rather than by asking dnd-kit to track
// 625 separate drop targets, which made every pointer move expensive.
function targetAt(x: number, y: number): string | null {
  const contains = (rect: DOMRect) =>
    x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;

  // The hand and pouch float over the board, so they come first.
  for (const element of document.querySelectorAll<HTMLElement>('[data-drop]')) {
    if (contains(element.getBoundingClientRect())) return element.dataset.drop!;
  }
  const grid = document.querySelector<HTMLElement>('[data-grid]');
  if (!grid || !contains(grid.parentElement!.getBoundingClientRect())) return null;
  const rect = grid.getBoundingClientRect();
  if (!contains(rect)) return null;
  const cell = rect.width / GRID_SIZE;
  return getCellIdFromCoordinates(
    Math.min(GRID_SIZE - 1, Math.floor((y - rect.top) / cell)),
    Math.min(GRID_SIZE - 1, Math.floor((x - rect.left) / cell))
  );
}

function step({ cellId, down }: Cursor, distance: number): Cursor | null {
  const [row, col] = getCellCoordinates(cellId);
  const next = [row + (down ? distance : 0), col + (down ? 0 : distance)];
  if (next.some((n) => n < 0 || n >= GRID_SIZE)) return null;
  return { cellId: getCellIdFromCoordinates(next[0], next[1]), down };
}

const ARROWS: Record<string, { down: boolean; distance: number }> = {
  ArrowRight: { down: false, distance: 1 },
  ArrowLeft: { down: false, distance: -1 },
  ArrowDown: { down: true, distance: 1 },
  ArrowUp: { down: true, distance: -1 },
};

// Every way of moving tiles, shared by the solo and multiplayer tables:
// dragging, tapping a tile then a square, and typing.
export function useTileTable({
  tiles,
  playerHand,
  gameKey,
  update,
  onDump,
  canDump,
}: UseTileTableParams) {
  const [selection, setSelection] = useState<string[]>([]); // boxed on the board
  const [heldId, setHeldId] = useState<string | null>(null); // tapped, waiting for a square
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null); // being dragged
  const [overTarget, setOverTarget] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<BoardTile[][]>([]);
  const pointer = useRef({ x: 0, y: 0 });

  // Tiles can leave the board while selected, so never expose stale ids.
  const selectedIds = useMemo(
    () => selection.filter((id) => tiles.some((tile) => tile.id === id)),
    [selection, tiles]
  );
  const held =
    heldId !== null &&
    (tiles.some((tile) => tile.id === heldId) || playerHand.some((tile) => tile.id === heldId))
      ? heldId
      : null;

  const clear = useCallback(() => {
    setSelection([]);
    setHeldId(null);
    setCursor(null);
  }, []);

  useEffect(() => {
    clear();
    setHistory([]);
  }, [gameKey, clear]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 1500);
    return () => clearTimeout(timer);
  }, [message]);

  const move = (change: (placement: Placement) => Placement) => {
    const before = { tiles, playerHand };
    const after = change(before);
    if (after === before) return;
    if (after.tiles !== tiles) {
      setHistory((past) => [...past.slice(-MAX_UNDO + 1), tiles]);
      playSound('place');
    }
    update(change);
  };

  const dropOn = (id: string, target: string | null, group: string[]) => {
    if (!target) return;
    if (target !== 'trash') move((placement) => applyDrop(placement, id, target, group));
    else if (group.length > 1) setMessage('One tile at a time, please');
    else if (canDump) {
      playSound('dump');
      onDump(id);
    }
  };

  const undo = () => {
    const layout = history.at(-1);
    if (!layout) return;
    setHistory((past) => past.slice(0, -1));
    setHeldId(null);
    playSound('place');
    update((placement) => restoreLayout(placement, layout));
  };

  const arrangeHand = (order: (ids: string[]) => string[]) => {
    const rank = new Map(order(playerHand.map((tile) => tile.id)).map((id, i) => [id, i]));
    const rankOf = (id: string) => rank.get(id) ?? Infinity;
    playSound('shuffle');
    update((placement) => ({
      ...placement,
      playerHand: [...placement.playerHand].sort((a, b) => rankOf(a.id) - rankOf(b.id)),
    }));
  };
  const shuffleHand = () =>
    arrangeHand((ids) => {
      const mixed = [...ids];
      for (let i = mixed.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
      }
      return mixed;
    });
  const sortHand = () => {
    const letters = new Map(playerHand.map((tile) => [tile.id, tile.letter]));
    arrangeHand((ids) => [...ids].sort((a, b) => letters.get(a)!.localeCompare(letters.get(b)!)));
  };

  // ── Tapping ──

  // Stable, so that tapping one tile doesn't redraw all the others.
  const latest = useRef({ tiles, held });
  latest.current = { tiles, held };
  const tapTile = useCallback((id: string) => {
    const onBoard = latest.current.tiles.find((tile) => tile.id === id);
    setSelection([]);
    setHeldId(latest.current.held === id ? null : id);
    if (onBoard) {
      setCursor((prev) => ({ cellId: onBoard.position, down: prev?.down ?? false }));
    }
  }, []);

  const tapTarget = (target: string) => {
    if (held) {
      setHeldId(null);
      if (target.startsWith('cell-')) setCursor(null);
      dropOn(held, target, []);
    } else if (selectedIds.length > 0) {
      setSelection([]);
    } else if (target.startsWith('cell-')) {
      // Tapping the same square again switches between across and down.
      setCursor((prev) => ({
        cellId: target,
        down: prev?.cellId === target ? !prev.down : (prev?.down ?? false),
      }));
    }
  };

  // ── Typing ──

  const handleKey = (event: KeyboardEvent) => {
    if (activeId || (event.target as HTMLElement).closest?.('input, textarea')) return;
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      undo();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') return clear();
    if (event.key.toLowerCase() === 't' && selectedIds.length > 1) {
      move((placement) => applyTranspose(placement, selectedIds));
      return;
    }
    if (!cursor) return;

    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      setHeldId(null);
      const next = step({ ...cursor, down: arrow.down }, arrow.distance);
      if (next) setCursor(next);
    } else if (event.key === ' ' && !(event.target as HTMLElement).closest?.('button')) {
      event.preventDefault();
      setCursor({ ...cursor, down: !cursor.down });
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      setHeldId(null);
      // Clear this square, or if it's empty, the one before it.
      const tileOn = (cellId: string) => tiles.find((tile) => tile.position === cellId);
      const target = tileOn(cursor.cellId) ? cursor : step(cursor, -1);
      const tile = target && tileOn(target.cellId);
      if (target) setCursor(target);
      if (tile) move((placement) => applyDrop(placement, tile.id, 'tile-palette', []));
    } else if (/^[a-z]$/i.test(event.key)) {
      const letter = event.key.toUpperCase();
      setHeldId(null);
      setSelection([]);
      if (typeLetter({ tiles, playerHand }, cursor.cellId, letter) === null) {
        setMessage(`No ${letter} in your hand`);
        playSound('nope');
        return;
      }
      move((placement) => typeLetter(placement, cursor.cellId, letter) ?? placement);
      setCursor(step(cursor, 1));
    }
  };
  const handleKeyRef = useRef(handleKey);
  handleKeyRef.current = handleKey;
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyRef.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // ── Dragging ──

  const sensors = useSensors(
    // Require a little movement so that a tap never starts a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  useEffect(() => {
    if (!activeId) return;
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      setOverTarget(targetAt(event.clientX, event.clientY)); // only redraws on change
    };
    window.addEventListener('pointermove', track);
    return () => window.removeEventListener('pointermove', track);
  }, [activeId]);

  const endDrag = () => {
    setActiveId(null);
    setOverTarget(null);
    setSelection([]);
  };

  const select = useCallback((ids: string[]) => {
    setSelection(ids);
    if (ids.length > 0) {
      setHeldId(null);
      setCursor(null);
    }
  }, []);

  return {
    selectedIds,
    dndProps: {
      sensors,
      collisionDetection: NO_COLLISIONS,
      autoScroll: AUTO_SCROLL,
      onDragStart: ({ active, activatorEvent }: DragStartEvent) => {
        const id = String(active.id);
        const { clientX, clientY } = activatorEvent as PointerEvent;
        pointer.current = { x: clientX, y: clientY };
        setActiveId(id);
        setHeldId(null);
        setCursor(null);
        if (!selectedIds.includes(id)) setSelection([]);
      },
      onDragEnd: () => {
        const id = activeId;
        endDrag();
        if (id) dropOn(id, targetAt(pointer.current.x, pointer.current.y), selectedIds);
      },
      onDragCancel: endDrag,
    },
    handProps: {
      playerHand,
      heldId: held,
      overTarget,
      message,
      canUndo: history.length > 0,
      onTapTile: tapTile,
      onTapTarget: tapTarget,
      onShuffle: shuffleHand,
      onSort: sortHand,
      onUndo: undo,
    },
    boardProps: {
      tiles,
      selectedIds,
      heldId: held,
      activeId,
      cursor,
      overTarget,
      onSelect: select,
      onTapTile: tapTile,
      onTapCell: tapTarget,
    },
    overlayProps: { tiles, playerHand, selectedIds, activeId },
  };
}
