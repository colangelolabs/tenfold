import { describe, expect, it } from 'vitest';
import { boardKey, formatBoard, isCleared, isConnected, parseBoard, stoneCount, tileCount, tileSum, wallCount } from '../src/engine/board.ts';
import { board } from './helpers.ts';

describe('the text form', () => {
  it('reads and writes every symbol back unchanged', () => {
    const rows = ['.#X*D', '12345', '6789.', 'abcde', 'fghi.'];
    expect(formatBoard(parseBoard(rows))).toEqual(rows);
    expect(boardKey(parseBoard(rows))).toBe(rows.join('/'));
  });

  it('refuses an unknown symbol, ragged rows, an empty board and a side over the maximum', () => {
    for (const rows of [['0'], ['4?'], ['j'], ['A'], ['x'], ['4.', '6'], [], [''], ['......'], ['.', '.', '.', '.', '.', '.']]) {
      expect(() => parseBoard(rows), rows.join('/')).toThrow();
    }
  });

  it('keeps a frozen tile apart from the digit it holds', () => {
    expect(board('a').cells).not.toEqual(board('1').cells);
    expect(board('i').cells[0]).toBeGreaterThan(board('9').cells[0]);
  });
});

describe('counting a board', () => {
  const mixed = board('a#X', '*D3', '.46');

  it('counts tiles of every kind, stones and walls apart', () => {
    expect(tileCount(mixed)).toBe(6);
    expect(stoneCount(mixed)).toBe(1);
    expect(wallCount(mixed)).toBe(1);
  });

  it('adds the digits of digit and frozen tiles and nothing for wild and doubling tiles', () => {
    expect(tileSum(mixed)).toBe(1 + 3 + 4 + 6);
  });

  it('is cleared when no digit and no frozen tile is left, whatever else stays', () => {
    expect(isCleared(board('X.', '.X'))).toBe(true);
    for (const symbol of ['*', 'D', '#']) expect(isCleared(board(`${symbol}X`)), symbol).toBe(true);
    expect(isCleared(board('#*D', 'X..'))).toBe(true);
  });

  it('is not cleared while a digit tile or a frozen tile is left', () => {
    for (const symbol of ['1', '3', '9', 'a', 'c', 'i']) {
      expect(isCleared(board(`${symbol}X`)), symbol).toBe(false);
      expect(isCleared(board(`#*D${symbol}`)), symbol).toBe(false);
    }
  });
});

describe('isConnected', () => {
  it('holds for a board with no wall, an L, a ring and a corridor', () => {
    expect(isConnected(board('...', '...'))).toBe(true);
    expect(isConnected(board('X.', '..'))).toBe(true);
    expect(isConnected(board('...', '.X.', '...'))).toBe(true);
    expect(isConnected(board('X.X', 'X.X', 'X.X'))).toBe(true);
  });

  it('fails for cells a wall cuts off, a diagonal link included', () => {
    expect(isConnected(board('.X.'))).toBe(false);
    expect(isConnected(board('.X', 'X.'))).toBe(false);
    expect(isConnected(board('..X..', '..X..'))).toBe(false);
  });

  it('holds for a board that is all wall', () => {
    expect(isConnected(board('XX'))).toBe(true);
  });
});
