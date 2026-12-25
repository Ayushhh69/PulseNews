import {
  formatArticleDate,
  formatClockTime,
  formatDetailDate,
} from '../src/utils/dateFormatter';

describe('dateFormatter', () => {
  // Local time, so the expectations hold in any timezone
  const now = new Date(2025, 4, 14, 15, 45, 0);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('formatArticleDate', () => {
    it('is a relative time for an article published today', () => {
      const twoHoursAgo = new Date(2025, 4, 14, 13, 45, 0).toISOString();
      expect(formatArticleDate(twoHoursAgo)).toBe('about 2 hours ago');
    });

    it('is "Yesterday" for an article published the day before', () => {
      const yesterday = new Date(2025, 4, 13, 9, 0, 0).toISOString();
      expect(formatArticleDate(yesterday)).toBe('Yesterday');
    });

    it('is a calendar date for anything older', () => {
      const older = new Date(2025, 4, 10, 9, 0, 0).toISOString();
      expect(formatArticleDate(older)).toBe('May 10, 2025');
    });

    it('is "Unknown date" for a string that is not a date', () => {
      expect(formatArticleDate('not a date')).toBe('Unknown date');
      expect(formatArticleDate('')).toBe('Unknown date');
    });
  });

  describe('formatClockTime', () => {
    it('formats a timestamp as a 12-hour clock time', () => {
      expect(formatClockTime(now.getTime())).toBe('3:45 PM');
      expect(formatClockTime(new Date(2025, 4, 14, 0, 5).getTime())).toBe(
        '12:05 AM',
      );
    });

    it('is empty for an invalid timestamp', () => {
      expect(formatClockTime(NaN)).toBe('');
    });
  });

  describe('formatDetailDate', () => {
    it('formats the full date and time', () => {
      expect(formatDetailDate('2025-05-14T15:45:00')).toBe(
        'May 14, 2025 at 3:45 PM',
      );
    });

    it('is "Unknown date" for a string that is not a date', () => {
      expect(formatDetailDate('nonsense')).toBe('Unknown date');
    });
  });
});
