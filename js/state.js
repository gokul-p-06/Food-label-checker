const FAVORITES_STORAGE_KEY = 'labelcheck_favorites_v1';
const THEME_STORAGE_KEY = 'labelcheck_theme_v1';

export const NUTRI_SCORE_RANK = { a: 1, b: 2, c: 3, d: 4, e: 5 };

/**
 * Normalize Nutri-Score grade into valid CSS class & display label.
 */
export function getNutriScoreInfo(rawGrade) {
  const grade = (rawGrade || '').toLowerCase();
  const validGrades = ['a', 'b', 'c', 'd', 'e'];
  const normalized = validGrades.includes(grade) ? grade : 'unknown';
  const label = normalized === 'unknown' ? 'Nutri-Score N/A' : `Nutri-Score ${normalized.toUpperCase()}`;
  return { normalized, label };
}

/**
 * Read numeric nutrient value safely (returns null if missing/invalid).
 */
export function getNumericNutrient(nutriments, key) {
  if (!nutriments || nutriments[key] === undefined || nutriments[key] === null || nutriments[key] === '') {
    return null;
  }
  const num = Number(nutriments[key]);
  return Number.isNaN(num) ? null : num;
}

/**
 * Determine which of two values is healthier:
 * mode = 'lower' (sugar, fat, salt, calories, NOVA, Nutri-Score rank)
 * mode = 'higher' (fiber, protein)
 * Returns 0 (first wins), 1 (second wins), or -1 (tie / incomparable).
 */
export function pickBetterIndex(valA, valB, mode = 'lower') {
  if (valA === null || valB === null || valA === valB) return -1;
  if (mode === 'higher') {
    return valA > valB ? 0 : 1;
  }
  return valA < valB ? 0 : 1;
}

/**
 * Pure comparison helper for two product objects across Nutri-Score, NOVA, additives, and macros.
 */
export function evaluateProductComparison(productA, productB) {
  const nutriA = getNutriScoreInfo(productA?.nutriscore_grade);
  const nutriB = getNutriScoreInfo(productB?.nutriscore_grade);

  const novaA = Number(productA?.nova_group) || null;
  const novaB = Number(productB?.nova_group) || null;

  const additivesA = Array.isArray(productA?.additives_tags) ? productA.additives_tags.length : 0;
  const additivesB = Array.isArray(productB?.additives_tags) ? productB.additives_tags.length : 0;

  return {
    nutriWinner: pickBetterIndex(
      NUTRI_SCORE_RANK[nutriA.normalized] ?? null,
      NUTRI_SCORE_RANK[nutriB.normalized] ?? null,
      'lower'
    ),
    novaWinner: pickBetterIndex(novaA, novaB, 'lower'),
    additivesWinner: pickBetterIndex(additivesA, additivesB, 'lower')
  };
}

/**
 * Pure state transition for the 2-slot comparison tray.
 */
export function computeNextCompareSelection(currentSelection, code, name) {
  if (!code) return [...currentSelection];

  const existingIndex = currentSelection.findIndex((item) => item.code === code);
  if (existingIndex !== -1) {
    return currentSelection.filter((item) => item.code !== code);
  }

  const next = [...currentSelection];
  if (next.length >= 2) {
    next.shift();
  }
  next.push({ code, name: name || `Product ${code}` });
  return next;
}

/* =========================================
   Runtime Application State & Persistence
   ========================================= */
const productSummaryMap = new Map();
let favoritesList = loadFavoritesFromStorage();
let compareSelection = [];

function loadFavoritesFromStorage() {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavoritesToStorage(list) {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

export function rememberProductSummary(product) {
  if (product && product.code) {
    productSummaryMap.set(product.code, product);
  }
}

export function getProductSummary(code) {
  return productSummaryMap.get(code) || favoritesList.find((item) => item.code === code) || null;
}

export function getFavorites() {
  return favoritesList;
}

export function isFavorite(code) {
  return favoritesList.some((item) => item.code === code);
}

export function toggleFavoriteState(productSummary) {
  if (!productSummary || !productSummary.code) return false;

  const alreadySaved = isFavorite(productSummary.code);
  if (alreadySaved) {
    favoritesList = favoritesList.filter((item) => item.code !== productSummary.code);
  } else {
    favoritesList = [
      {
        code: productSummary.code,
        product_name: productSummary.product_name || 'Unnamed Product',
        brands: productSummary.brands || 'Unknown Brand',
        image_front_small_url: productSummary.image_front_small_url || '',
        nutriscore_grade: productSummary.nutriscore_grade || '',
        nova_group: productSummary.nova_group || '',
        allergens_tags: Array.isArray(productSummary.allergens_tags) ? productSummary.allergens_tags : []
      },
      ...favoritesList
    ];
  }

  saveFavoritesToStorage(favoritesList);
  return !alreadySaved;
}

export function getCompareSelection() {
  return compareSelection;
}

export function toggleCompareState(code, name) {
  const prevLen = compareSelection.length;
  compareSelection = computeNextCompareSelection(compareSelection, code, name);
  return {
    selection: compareSelection,
    added: compareSelection.some((item) => item.code === code) && compareSelection.length >= prevLen
  };
}

export function removeFromCompareState(code) {
  compareSelection = compareSelection.filter((item) => item.code !== code);
  return compareSelection;
}

export function clearCompareState() {
  compareSelection = [];
  return compareSelection;
}

export function getSavedTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}