import { getCache, setCache } from './cache.js';
import { getNutriScoreInfo, NUTRI_SCORE_RANK } from './state.js';

const API_SEARCH_URL = 'https://world.openfoodfacts.org/cgi/search.pl';
const API_SEARCH_V2_URL = 'https://world.openfoodfacts.org/api/v2/search';
const API_PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product';

export function pickTargetCategory(categoriesTags = []) {
  if (!Array.isArray(categoriesTags) || categoriesTags.length === 0) {
    return null;
  }
  const enTags = categoriesTags.filter((tag) => tag.startsWith('en:'));
  const pool = enTags.length > 0 ? enTags : categoriesTags;
  return pool[pool.length - 1];
}

export async function searchProductsByName(query, signal) {
  const cacheKey = `search:${query.toLowerCase()}`;
  const cachedProducts = getCache(cacheKey);

  if (cachedProducts) {
    return { products: cachedProducts, fromCache: true };
  }

  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const fields = 'code,product_name,brands,image_front_small_url,nutriscore_grade,nova_group,allergens_tags';

  try {
    // 1. Try Open Food Facts v2 search with text query first
    const v2Params = new URLSearchParams({
      search_terms: query,
      page_size: '12',
      fields
    });

    const v2Response = await fetch(`${API_SEARCH_V2_URL}?${v2Params.toString()}`, {
      signal,
      headers: { Accept: 'application/json' }
    });

    if (v2Response.ok) {
      const v2Data = await v2Response.json();
      const v2Products = Array.isArray(v2Data.products) ? v2Data.products : [];
      if (v2Products.length > 0) {
        setCache(cacheKey, v2Products);
        return { products: v2Products, fromCache: false };
      }
    }

    // 2. Fallback to cgi/search.pl
    const legacyParams = new URLSearchParams({
      search_terms: query,
      search_simple: '1',
      action: 'process',
      json: '1',
      page_size: '12',
      fields
    });

    const response = await fetch(`${API_SEARCH_URL}?${legacyParams.toString()}`, {
      signal,
      headers: { Accept: 'application/json' }
    });

    if (response.status === 404) throw new Error('NOT_FOUND');
    if (response.status === 429) throw new Error('RATE_LIMITED');
    if (!response.ok) throw new Error(`HTTP_${response.status}`);

    const data = await response.json();
    const products = Array.isArray(data.products) ? data.products : [];

    setCache(cacheKey, products);
    return { products, fromCache: false };
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error('Open Food Facts search error:', err);
    }
    throw err;
  }
}

export async function fetchProductByBarcode(barcode, signal) {
  const cacheKey = `product:${barcode}`;
  const cachedProduct = getCache(cacheKey);

  if (cachedProduct) {
    return { product: cachedProduct, fromCache: true };
  }

  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const fields = [
    'code',
    'product_name',
    'brands',
    'quantity',
    'categories_tags',
    'image_front_url',
    'image_front_small_url',
    'nutriscore_grade',
    'nova_group',
    'allergens_tags',
    'additives_tags',
    'ingredients_text',
    'ingredients_text_en',
    'nutriments'
  ].join(',');

  const response = await fetch(
    `${API_PRODUCT_URL}/${encodeURIComponent(barcode)}.json?fields=${fields}`,
    {
      signal,
      headers: { Accept: 'application/json' }
    }
  );

  if (response.status === 404) throw new Error('NOT_FOUND');
  if (response.status === 429) throw new Error('RATE_LIMITED');
  if (!response.ok) throw new Error(`HTTP_${response.status}`);

  const data = await response.json();
  if (data.status === 0 || !data.product) {
    throw new Error('NOT_FOUND');
  }

  setCache(cacheKey, data.product);
  return { product: data.product, fromCache: false };
}

export async function fetchHealthierAlternatives(product, signal) {
  const { normalized: currentGrade } = getNutriScoreInfo(product.nutriscore_grade);
  const currentRank = NUTRI_SCORE_RANK[currentGrade] ?? 6;

  if (currentRank === 1) {
    return { status: 'already_best', alternatives: [], categoryLabel: '' };
  }

  const categoryTag = pickTargetCategory(product.categories_tags);
  if (!categoryTag) {
    return { status: 'no_category', alternatives: [], categoryLabel: '' };
  }

  const categoryLabel = categoryTag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ');
  const formattedCategory = categoryLabel.charAt(0).toUpperCase() + categoryLabel.slice(1);
  const cacheKey = `alts:${categoryTag}:better_than_${currentRank}`;
  const cached = getCache(cacheKey);

  if (cached) {
    const filtered = cached.filter((item) => item.code !== product.code).slice(0, 3);
    return { status: 'ok', alternatives: filtered, categoryLabel: formattedCategory };
  }

  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const params = new URLSearchParams({
    categories_tags: categoryTag,
    sort_by: 'nutriscore_score',
    page_size: '15',
    fields: 'code,product_name,brands,image_front_small_url,nutriscore_grade,nova_group'
  });

  const response = await fetch(`${API_SEARCH_V2_URL}?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' }
  });

  if (response.status === 404) throw new Error('NOT_FOUND');
  if (response.status === 429) throw new Error('RATE_LIMITED');
  if (!response.ok) throw new Error(`HTTP_${response.status}`);

  const data = await response.json();
  const candidates = Array.isArray(data.products) ? data.products : [];

  const healthier = candidates.filter((item) => {
    if (!item.code || !item.product_name || item.code === product.code) return false;
    const { normalized } = getNutriScoreInfo(item.nutriscore_grade);
    const rank = NUTRI_SCORE_RANK[normalized];
    return typeof rank === 'number' && rank < currentRank;
  });

  setCache(cacheKey, healthier);

  return {
    status: 'ok',
    alternatives: healthier.slice(0, 3),
    categoryLabel: formattedCategory
  };
}