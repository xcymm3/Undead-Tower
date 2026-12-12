import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { markPrologueDone, prologuePending, resetPrologue } from '../../src/game/prologue';

/** 测试环境没有 localStorage，用一个内存实现代替；逻辑只依赖接口，不依赖浏览器。 */
const memory = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value); },
  removeItem: (key: string) => { memory.delete(key); },
  clear: () => { memory.clear(); },
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() { return memory.size; },
} as unknown as Storage;

const setStorage = (value: Storage | undefined) => {
  if (value) (globalThis as { localStorage?: Storage }).localStorage = value;
  else Reflect.deleteProperty(globalThis, 'localStorage');
};

beforeEach(() => { memory.clear(); setStorage(fakeStorage); });
afterEach(() => { setStorage(undefined); });

describe('首次进入的四格序幕只放一次', () => {
  it('没看过要放，按下「>>」之后不再放', () => {
    expect(prologuePending()).toBe(true);
    markPrologueDone();
    expect(prologuePending()).toBe(false);
  });

  it('重置进度会清掉序幕记录，下一次开始游戏重新播四格', () => {
    markPrologueDone();
    expect(prologuePending()).toBe(false);
    resetPrologue();
    expect(prologuePending()).toBe(true);
  });

  it('存储被禁用时三种操作都不抛错，且不强迫每次重看', () => {
    const blocked = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
      removeItem() { throw new Error('blocked'); },
    } as unknown as Storage;
    setStorage(blocked);
    expect(() => markPrologueDone()).not.toThrow();
    expect(() => resetPrologue()).not.toThrow();
    expect(prologuePending()).toBe(false);
  });
});
