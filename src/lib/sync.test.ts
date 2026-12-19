import { describe, expect, it } from 'vitest';
import { localTasksToMerge, mergeById } from './sync';
import type { Task } from './tasks';

const t = (id: string, title: string) => ({ id, title });

describe('mergeById', () => {
  const base = [t('a', 'A'), t('b', 'B'), t('c', 'C')];

  it('keeps server changes the app did not touch', () => {
    const server = [t('a', 'A'), t('b', 'B from bot'), t('c', 'C'), t('d', 'D from bot')];
    expect(mergeById(server, base, base)).toEqual(server);
  });

  it('applies the app edits, additions and deletions on top of the server', () => {
    const server = [t('a', 'A'), t('b', 'B'), t('c', 'C'), t('d', 'D from bot')];
    const local = [t('a', 'A edited'), t('b', 'B'), t('e', 'E new')]; // c deleted in the app
    expect(mergeById(server, local, base)).toEqual([t('a', 'A edited'), t('b', 'B'), t('d', 'D from bot'), t('e', 'E new')]);
  });

  it('does not bring back an item the server deleted unless the app edited it', () => {
    const server = [t('a', 'A'), t('c', 'C')]; // b deleted by the bot
    expect(mergeById(server, base, base)).toEqual([t('a', 'A'), t('c', 'C')]);
    const local = [t('a', 'A'), t('b', 'B edited'), t('c', 'C')];
    expect(mergeById(server, local, base)).toEqual([t('a', 'A'), t('c', 'C'), t('b', 'B edited')]);
  });

  it('keeps both sides when they edited different fields of the same item', () => {
    const b = [{ id: 'a', title: 'A', done: false }];
    const server = [{ id: 'a', title: 'A', done: true }]; // bot marked it done
    const local = [{ id: 'a', title: 'A renamed', done: false }]; // app renamed it
    expect(mergeById(server, local, b)).toEqual([{ id: 'a', title: 'A renamed', done: true }]);
  });

  it('removes a field the app cleared', () => {
    const b: { id: string; title: string; due?: string }[] = [{ id: 'a', title: 'A', due: '2026-12-20' }];
    const server = [{ id: 'a', title: 'A from bot', due: '2026-12-20' }];
    expect(mergeById(server, [{ id: 'a', title: 'A' }], b)).toEqual([{ id: 'a', title: 'A from bot' }]);
  });

  it('reverts a change without touching edits made after it (undo)', () => {
    const before = [t('a', 'A'), t('b', 'B')];
    const after = [t('a', 'A by AI'), t('c', 'C by AI')]; // AI edited a, deleted b, added c
    const current = [t('a', 'A by AI'), t('c', 'C by AI'), t('d', 'D typed meanwhile')];
    expect(mergeById(current, before, after)).toEqual([t('a', 'A'), t('d', 'D typed meanwhile'), t('b', 'B')]);
  });

  it('with no previous base, adds everything local on top of the server', () => {
    expect(mergeById([t('a', 'A')], [t('a', 'A local'), t('z', 'Z')], [])).toEqual([t('a', 'A local'), t('z', 'Z')]);
  });
});

describe('localTasksToMerge', () => {
  const task = (id: string, sample?: boolean): Task =>
    ({ id, title: id, date: '2026-12-11', start: null, end: null, priority: false, done: false, ...(sample ? { sample } : {}) });
  const local = [task('s1', true), task('s2', true), task('mine')];

  it('drops untouched sample tasks when a new browser joins a server that has data', () => {
    expect(localTasksToMerge(null, 5, local)).toEqual([task('mine')]);
  });

  it('keeps sample tasks on a brand new server (first install)', () => {
    expect(localTasksToMerge(null, 0, local)).toEqual(local);
  });

  it('keeps everything once this browser has synced before', () => {
    expect(localTasksToMerge({ version: 5, tasks: [], projects: [] }, 6, local)).toEqual(local);
  });
});
