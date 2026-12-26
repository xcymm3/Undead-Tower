import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { markPrologueDone, prologuePending, resetPrologue } from '../../archive/prologue/prologue';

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

describe('归档序幕的独立播放记录', () => {
  it('没看过要放，按下「>>」之后不再放', () => {
    expect(prologuePending()).toBe(true);
    markPrologueDone();
    expect(prologuePending()).toBe(false);
  });

  it('单独清除序幕记录不会清除其他存档', () => {
    fakeStorage.setItem('unrelated-save', 'keep');
    markPrologueDone();
    expect(prologuePending()).toBe(false);
    resetPrologue();
    expect(prologuePending()).toBe(true);
    expect(fakeStorage.getItem('unrelated-save')).toBe('keep');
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
