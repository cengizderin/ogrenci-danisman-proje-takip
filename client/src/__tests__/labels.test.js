import { describe, expect, it } from 'vitest';
import { TASK_STATUS, formatDate, label, localToIso } from '../labels.js';

describe('labels', () => {
  it('bilinen görev durumunu Türkçe karşılığına çevirir', () => {
    expect(label(TASK_STATUS, 'DUZELTME_BEKLIYOR')).toEqual({ text: 'Düzeltme bekliyor', tone: 'warning' });
  });

  it('bilinmeyen değeri olduğu gibi gösterir', () => {
    expect(label(TASK_STATUS, 'YENI_DURUM').text).toBe('YENI_DURUM');
  });

  it('tarihi İstanbul saatine göre biçimlendirir, boş tarihte tire döner', () => {
    expect(formatDate('2026-11-20T20:59:00.000Z')).toMatch(/20 Kas 2026.*23:59/);
    expect(formatDate(null)).toBe('—');
  });

  it('yazılan saati bilgisayarın saat diliminden bağımsız olarak Türkiye saati sayar (NFR-08)', () => {
    const original = process.env.TZ;
    try {
      for (const tz of ['Europe/London', 'America/New_York', 'Europe/Istanbul']) {
        process.env.TZ = tz;
        expect(localToIso('2026-12-27T10:00')).toBe('2026-12-27T07:00:00.000Z');
      }
    } finally {
      if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
    }
    expect(localToIso('')).toBeNull();
  });
});
