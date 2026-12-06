import { compareFinderName, sortByFinderName } from './finderNameSort';

describe('finderNameSort', () => {
  it('sorts Tantra episode-style names ascending', () => {
    const input = ['Tantra 6', 'Tantra 5', 'Tantra 4', 'Tantra 3', 'Tantra 2', 'Tantra 1'];
    expect(sortByFinderName(input, (name) => name)).toEqual([
      'Tantra 1',
      'Tantra 2',
      'Tantra 3',
      'Tantra 4',
      'Tantra 5',
      'Tantra 6',
    ]);
  });

  it('sorts like Finder: numeric chunks and case-insensitive', () => {
    const input = ['Episode 10', 'episode 2', '01', '1', '2', '9', '10', 'a', 'A'];
    const sorted = sortByFinderName(input, (name) => name);
    expect(sorted.indexOf('Episode 2')).toBeLessThan(sorted.indexOf('Episode 10'));
    expect(sorted.indexOf('01')).toBeLessThan(sorted.indexOf('1'));
    expect(sorted.indexOf('2')).toBeLessThan(sorted.indexOf('9'));
    expect(sorted.indexOf('9')).toBeLessThan(sorted.indexOf('10'));
  });

  it('compareFinderName is reflexive on equal strings', () => {
    expect(compareFinderName('foo', 'foo')).toBe(0);
    expect(compareFinderName('Foo', 'foo')).toBe(0);
  });
});