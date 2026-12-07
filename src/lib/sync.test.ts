import { describe, expect, it } from 'vitest';
import { mergeById } from './sync';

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

  it('with no previous base, adds everything local on top of the server', () => {
    expect(mergeById([t('a', 'A')], [t('a', 'A local'), t('z', 'Z')], [])).toEqual([t('a', 'A local'), t('z', 'Z')]);
  });
});
