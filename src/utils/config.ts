// Game configuration settings
// Every board opens as a 25x25 square, rows and columns 0 to 24, and grows past
// it on any side as you build. The far limits only exist so that positions stay
// bounded; no real game gets near them. Keep in sync with server/rules.js.
export const GRID_SIZE = 25;
export const MIN_CELL = -50;
export const MAX_CELL = 74;
export const INITIAL_HAND_SIZE = 21;
export const REFILL_AMOUNT = 3;
