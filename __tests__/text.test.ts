import { truncateAtWord } from '../src/utils/text';

describe('truncateAtWord', () => {
  it('returns text that fits unchanged', () => {
    expect(truncateAtWord('A short summary.', 40)).toBe('A short summary.');
  });

  it('collapses runs of whitespace', () => {
    expect(truncateAtWord('Two  spaces\nand a break', 40)).toBe(
      'Two spaces and a break',
    );
  });

  it('cuts at a word boundary and adds an ellipsis', () => {
    const out = truncateAtWord(
      'The quick brown fox jumps over the lazy dog',
      20,
    );
    expect(out).toBe('The quick brown fox…');
    expect(out.length).toBeLessThanOrEqual(21);
  });

  it('does not leave punctuation before the ellipsis', () => {
    expect(truncateAtWord('First clause, second clause continues on', 13)).toBe(
      'First clause…',
    );
  });

  it('cuts inside a word only when there is no usable boundary', () => {
    expect(truncateAtWord('Supercalifragilisticexpialidocious', 10)).toBe(
      'Supercalif…',
    );
  });
});
