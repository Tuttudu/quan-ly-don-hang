// Địa chỉ 2 cấp (Tỉnh/Thành → Phường/Xã), tên lấy nguyên văn từ file mẫu SPX.
import data from '../data/vn-address.json';
import { normalizeText } from './format.js';

const byProvince = new Map(data);

/** Bỏ tiền tố "Tỉnh"/"Thành phố" để sắp xếp và tìm kiếm cho dễ. */
export function shortProvince(name) {
  return String(name || '').replace(/^(Tỉnh|Thành phố)\s+/i, '');
}

export const PROVINCES = data.map(([p]) => p).sort((a, b) => shortProvince(a).localeCompare(shortProvince(b), 'vi'));

export function wardsOf(province) {
  return byProvince.get(province) || [];
}

export function isValidAddress(province, ward) {
  return byProvince.has(province) && wardsOf(province).includes(ward);
}

export function searchNames(list, query, strip = (x) => x) {
  const q = normalizeText(query);
  if (!q) return list;
  const words = q.split(/\s+/);
  return list.filter((n) => {
    const h = normalizeText(n) + ' ' + normalizeText(strip(n));
    return words.every((w) => h.includes(w));
  });
}

/** Địa chỉ đầy đủ: "số nhà, đường, phường/xã, tỉnh/thành" (đúng kiểu ví dụ của SPX). */
export function fullAddress(a) {
  if (!a) return '';
  return [a.street, a.ward, a.province].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
}

/** Chuẩn hoá SĐT Việt Nam: bỏ khoảng trắng/dấu, +84/84 → 0. */
export function normalizePhone(s) {
  let p = String(s ?? '').replace(/[^\d+]/g, '');
  if (p.startsWith('+84')) p = '0' + p.slice(3);
  else if (p.startsWith('84') && p.length === 11) p = '0' + p.slice(2);
  return p.replace(/\+/g, '');
}

export function isValidPhone(p) {
  return /^0\d{9}$/.test(String(p || ''));
}
