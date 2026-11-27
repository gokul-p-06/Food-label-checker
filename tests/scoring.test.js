import { describe, it, expect } from 'vitest';
import {
  getNutriScoreInfo,
  getNumericNutrient,
  pickBetterIndex,
  evaluateProductComparison,
  computeNextCompareSelection
} from '../js/state.js';

describe('getNutriScoreInfo', () => {
  it('normalizes valid grades A-E case-insensitively', () => {
    expect(getNutriScoreInfo('A')).toEqual({ normalized: 'a', label: 'Nutri-Score A' });
    expect(getNutriScoreInfo('d')).toEqual({ normalized: 'd', label: 'Nutri-Score D' });
  });

  it('falls back to unknown for missing or invalid grades', () => {
    expect(getNutriScoreInfo('')).toEqual({ normalized: 'unknown', label: 'Nutri-Score N/A' });
    expect(getNutriScoreInfo('not-applicable')).toEqual({
      normalized: 'unknown',
      label: 'Nutri-Score N/A'
    });
  });
});

describe('getNumericNutrient', () => {
  it('preserves 0 as a valid numeric measurement', () => {
    expect(getNumericNutrient({ sugars_100g: 0 }, 'sugars_100g')).toBe(0);
  });

  it('returns null when missing or non-numeric', () => {
    expect(getNumericNutrient({}, 'fat_100g')).toBeNull();
    expect(getNumericNutrient({ fat_100g: 'abc' }, 'fat_100g')).toBeNull();
  });
});

describe('pickBetterIndex', () => {
  it('picks the lower value when mode is "lower" (e.g., sugar, salt)', () => {
    expect(pickBetterIndex(4.5, 22.0, 'lower')).toBe(0);
    expect(pickBetterIndex(18.0, 6.2, 'lower')).toBe(1);
  });

  it('picks the higher value when mode is "higher" (e.g., protein, fiber)', () => {
    expect(pickBetterIndex(12.5, 4.0, 'higher')).toBe(0);
    expect(pickBetterIndex(3.0, 9.8, 'higher')).toBe(1);
  });

  it('returns -1 on ties or missing values', () => {
    expect(pickBetterIndex(5, 5, 'lower')).toBe(-1);
    expect(pickBetterIndex(null, 5, 'lower')).toBe(-1);
  });
});

describe('evaluateProductComparison', () => {
  it('identifies the healthier product across Nutri-Score, NOVA, and additives', () => {
    const oats = {
      nutriscore_grade: 'a',
      nova_group: 1,
      additives_tags: []
    };
    const chocoCereal = {
      nutriscore_grade: 'd',
      nova_group: 4,
      additives_tags: ['en:e322', 'en:e471']
    };

    expect(evaluateProductComparison(oats, chocoCereal)).toEqual({
      nutriWinner: 0,
      novaWinner: 0,
      additivesWinner: 0
    });
  });
});

describe('computeNextCompareSelection', () => {
  it('adds items up to 2, toggles off existing items, and evicts oldest on 3rd item', () => {
    let list = computeNextCompareSelection([], '111', 'Oats');
    expect(list).toHaveLength(1);

    list = computeNextCompareSelection(list, '222', 'Muesli');
    expect(list.map((i) => i.code)).toEqual(['111', '222']);

    // Adding a 3rd item evicts '111'
    list = computeNextCompareSelection(list, '333', 'Granola');
    expect(list.map((i) => i.code)).toEqual(['222', '333']);

    // Clicking '222' again removes it
    list = computeNextCompareSelection(list, '222', 'Muesli');
    expect(list.map((i) => i.code)).toEqual(['333']);
  });
});