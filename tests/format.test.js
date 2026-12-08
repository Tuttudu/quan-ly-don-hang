import { describe, it, expect } from 'vitest';
import {
  formatVnd, parseMoney, formatDate, parseDateVN, endOfMonth, daysBetween, normalizeText, matchesSearch, parseUsdToCents, formatUsd,
} from '../src/lib/domain/format.js';

describe('định dạng', () => {
  it('tiền VND', () => {
    expect(formatVnd(1250000)).toBe('1.250.000 ₫');
    expect(formatVnd(0)).toBe('0 ₫');
    expect(formatVnd(999)).toBe('999 ₫');
    expect(formatVnd(-50000)).toBe('-50.000 ₫');
  });
  it('đọc số tiền người dùng nhập', () => {
    expect(parseMoney('1.250.000 ₫')).toBe(1250000);
    expect(parseMoney('1,250,000')).toBe(1250000);
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('-20.000')).toBe(-20000);
  });
  it('ngày dd/mm/yyyy', () => {
    expect(formatDate('2026-12-08')).toBe('08/12/2026');
    expect(parseDateVN('8/12/2026')).toBe('2026-12-08');
    expect(parseDateVN('31/02/2026')).toBe(null);
  });
  it('cuối tháng (hạn dùng chỉ có tháng/năm)', () => {
    expect(endOfMonth(2026, 2)).toBe('2026-02-28');
    expect(endOfMonth(2028, 2)).toBe('2028-02-29');
    expect(endOfMonth(2027, 12)).toBe('2027-12-31');
  });
  it('số ngày giữa hai ngày', () => {
    expect(daysBetween('2026-11-30', '2026-12-08')).toBe(8);
  });
  it('USD theo cent', () => {
    expect(parseUsdToCents('12,5')).toBe(1250);
    expect(formatUsd(1250)).toBe('$12.50');
  });
  it('tìm kiếm không phân biệt dấu', () => {
    expect(normalizeText('Đặng Thị Hồng')).toBe('dang thi hong');
    expect(matchesSearch(['Nguyễn Văn Đức', '0901'], 'duc')).toBe(true);
    expect(matchesSearch(['Nguyễn Văn Đức'], 'van nguyen')).toBe(true);
    expect(matchesSearch(['Nguyễn Văn Đức'], 'lan')).toBe(false);
  });
});
