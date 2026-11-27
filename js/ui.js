import {
  getNutriScoreInfo,
  getNumericNutrient,
  pickBetterIndex,
  evaluateProductComparison,
  rememberProductSummary,
  isFavorite,
  getFavorites,
  getCompareSelection
} from './state.js';

export const FALLBACK_IMG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150" viewBox="0 0 200 150">' +
      '<rect width="200" height="150" fill="#e2e8f0"/>' +
      '<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="14">No Image</text>' +
    '</svg>'
  );

const NOVA_DESCRIPTIONS = {
  1: 'NOVA 1 — Unprocessed or minimally processed foods (e.g., plain oats, fresh fruit, milk).',
  2: 'NOVA 2 — Processed culinary ingredients (e.g., oils, butter, sugar, salt).',
  3: 'NOVA 3 — Processed foods made by combining Group 1 & Group 2 ingredients.',
  4: 'NOVA 4 — Ultra-processed food and drink formulations with industrial additives.'
};

export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatTags(tags = [], { uppercaseCode = false } = {}) {
  if (!Array.isArray(tags) || tags.length === 0) return [];
  return tags
    .map((tag) => tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' '))
    .map((word) => (uppercaseCode ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)));
}

export function formatNutrient(nutriments, key, unit = 'g') {
  const num = getNumericNutrient(nutriments, key);
  if (num === null) return '—';
  const rounded = num >= 10 ? Math.round(num * 10) / 10 : Math.round(num * 100) / 100;
  return `${rounded} ${unit}`;
}

export function buildProductCardHTML(product) {
  rememberProductSummary(product);

  const rawName = product.product_name || 'Unnamed Product';
  const name = escapeHTML(rawName);
  const brand = escapeHTML(product.brands || 'Unknown Brand');
  const code = escapeHTML(product.code || '');
  const imgUrl = product.image_front_small_url || FALLBACK_IMG;

  const { normalized: grade, label: gradeLabel } = getNutriScoreInfo(product.nutriscore_grade);
  const nova = product.nova_group ? `NOVA ${escapeHTML(product.nova_group)}` : 'NOVA N/A';

  const allergens = formatTags(product.allergens_tags);
  const allergenTag =
    allergens.length > 0
      ? `<span class="tag tag-allergen">Contains: ${escapeHTML(allergens.slice(0, 3).join(', '))}</span>`
      : `<span class="tag tag-allergen-safe">No listed allergens</span>`;

  const saved = isFavorite(product.code);

  return `
    <article class="product-card" data-code="${code}">
      <div class="card-media">
        <button
          type="button"
          class="fav-btn"
          data-action="favorite"
          data-code="${code}"
          aria-pressed="${saved}"
          aria-label="${saved ? 'Remove from saved foods' : 'Save food to favorites'}"
          ${!code ? 'disabled' : ''}
        >
          ${saved ? '♥' : '♡'}
        </button>
        <img
          src="${escapeHTML(imgUrl)}"
          alt="${name}"
          class="product-img"
          loading="lazy"
          onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
        />
        <span class="badge nutri-score nutri-${grade}" aria-label="${gradeLabel}">
          ${gradeLabel}
        </span>
      </div>

      <div class="card-body">
        <p class="product-brand">${brand}</p>
        <h3 class="product-title">${name}</h3>

        <div class="card-tags">
          <span class="tag tag-nova" title="Food processing level">${nova}</span>
          ${allergenTag}
        </div>

        <div class="card-actions">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-action="details"
            data-code="${code}"
            ${!code ? 'disabled' : ''}
          >
            View Details
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            data-action="compare"
            data-code="${code}"
            data-name="${name}"
            aria-pressed="false"
            ${!code ? 'disabled' : ''}
          >
            + Compare
          </button>
        </div>
      </div>
    </article>
  `;
}

export function syncCompareUI({ compareTray, compareSlots, compareNowBtn }) {
  const selection = getCompareSelection();
  const buttons = document.querySelectorAll('button[data-action="compare"]');

  buttons.forEach((btn) => {
    const code = btn.dataset.code;
    const isSelected = selection.some((item) => item.code === code);
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.textContent = isSelected ? '✓ Selected' : '+ Compare';
    btn.classList.toggle('btn-selected', isSelected);
    btn.classList.toggle('btn-ghost', !isSelected);
  });

  if (selection.length === 0) {
    compareTray.hidden = true;
    compareSlots.innerHTML = '';
    return;
  }

  compareTray.hidden = false;
  const slotsHTML = selection
    .map(
      (item) => `
      <div class="compare-slot">
        <span class="compare-slot-name">${escapeHTML(item.name)}</span>
        <button
          type="button"
          class="compare-slot-remove"
          data-remove-compare="${escapeHTML(item.code)}"
          aria-label="Remove ${escapeHTML(item.name)} from comparison"
        >
          ✕
        </button>
      </div>
    `
    )
    .join('');

  const placeholderHTML =
    selection.length === 1 ? `<span class="compare-slot-empty">Select 1 more product to compare</span>` : '';

  compareSlots.innerHTML = slotsHTML + placeholderHTML;
  compareNowBtn.disabled = selection.length < 2;
  compareNowBtn.textContent = `Compare Now (${selection.length}/2)`;
}

export function syncFavoritesUI({ favoritesCountEl, favoritesSection, favoritesGrid, compareElements }) {
  const favorites = getFavorites();
  favoritesCountEl.textContent = String(favorites.length);

  document.querySelectorAll('button[data-action="favorite"]').forEach((btn) => {
    const code = btn.dataset.code;
    const saved = isFavorite(code);
    btn.setAttribute('aria-pressed', String(saved));
    btn.setAttribute('aria-label', saved ? 'Remove from saved foods' : 'Save food to favorites');
    btn.textContent = saved ? '♥' : '♡';
  });

  if (!favoritesSection.hidden) {
    if (favorites.length === 0) {
      favoritesGrid.innerHTML = `
        <p class="tagline" style="grid-column: 1 / -1;">
          No saved foods yet. Click the ♡ icon on any product card to bookmark it here.
        </p>
      `;
    } else {
      favoritesGrid.innerHTML = favorites.map((product) => buildProductCardHTML(product)).join('');
      syncCompareUI(compareElements);
    }
  }
}

export function renderProductDetailHTML(product, fromCache = false) {
  rememberProductSummary(product);

  const name = escapeHTML(product.product_name || 'Unnamed Product');
  const brand = escapeHTML(product.brands || 'Unknown Brand');
  const quantity = product.quantity ? ` · ${escapeHTML(product.quantity)}` : '';
  const code = escapeHTML(product.code || 'N/A');
  const imgUrl = product.image_front_url || product.image_front_small_url || FALLBACK_IMG;

  const { normalized: grade, label: gradeLabel } = getNutriScoreInfo(product.nutriscore_grade);
  const novaNum = Number(product.nova_group);
  const novaBadge = novaNum ? `NOVA ${novaNum}` : 'NOVA N/A';
  const novaExplanation =
    NOVA_DESCRIPTIONS[novaNum] || 'NOVA processing classification is not available for this item.';

  const allergens = formatTags(product.allergens_tags);
  const additives = formatTags(product.additives_tags, { uppercaseCode: true });
  const ingredientsRaw = product.ingredients_text_en || product.ingredients_text || '';
  const ingredients = ingredientsRaw.trim()
    ? escapeHTML(ingredientsRaw)
    : 'No ingredients list reported on Open Food Facts for this product.';

  const n = product.nutriments || {};
  const nutritionRows = [
    { label: 'Energy', value: formatNutrient(n, 'energy-kcal_100g', 'kcal') },
    { label: 'Fat', value: formatNutrient(n, 'fat_100g', 'g') },
    { label: 'Saturated Fat', value: formatNutrient(n, 'saturated-fat_100g', 'g'), sub: true },
    { label: 'Carbohydrates', value: formatNutrient(n, 'carbohydrates_100g', 'g') },
    { label: 'Sugars', value: formatNutrient(n, 'sugars_100g', 'g'), sub: true },
    { label: 'Fiber', value: formatNutrient(n, 'fiber_100g', 'g') },
    { label: 'Proteins', value: formatNutrient(n, 'proteins_100g', 'g') },
    { label: 'Salt', value: formatNutrient(n, 'salt_100g', 'g') }
  ];

  const saved = isFavorite(product.code);

  return `
    <div class="detail-hero">
      <div class="detail-img-wrap">
        <img
          src="${escapeHTML(imgUrl)}"
          alt="${name}"
          onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
        />
      </div>
      <div class="detail-meta">
        <p class="product-brand">${brand}${quantity}</p>
        <h3>${name}</h3>
        <p class="detail-barcode">Barcode: ${code} ${fromCache ? '· ⚡ Cached' : ''}</p>
        <div class="detail-scores">
          <span class="badge nutri-score nutri-${grade}">${gradeLabel}</span>
          <span class="tag tag-nova">${novaBadge}</span>
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-action="favorite"
            data-code="${code}"
            aria-pressed="${saved}"
          >
            ${saved ? '♥ Saved' : '♡ Save'}
          </button>
        </div>
      </div>
    </div>

    <section class="detail-section" aria-label="Healthier Alternatives">
      <h3>Healthier Alternatives</h3>
      <div id="alternatives-container">
        <div class="status-banner is-loading" style="margin-bottom:0;">
          Finding healthier swaps in the same category...
        </div>
      </div>
    </section>

    <section class="detail-section" aria-label="Processing Level">
      <h3>Processing Classification</h3>
      <div class="nova-box">${escapeHTML(novaExplanation)}</div>
    </section>

    <section class="detail-section" aria-label="Nutrition Facts per 100 grams">
      <h3>Nutrition Facts (per 100 g)</h3>
      <table class="nutrition-table">
        <thead>
          <tr>
            <th scope="col">Nutrient</th>
            <th scope="col">Per 100 g</th>
          </tr>
        </thead>
        <tbody>
          ${nutritionRows
            .map(
              (row) => `
              <tr class="${row.sub ? 'is-subrow' : ''}">
                <td>${row.label}</td>
                <td>${row.value}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </section>

    <section class="detail-section" aria-label="Allergens">
      <h3>Allergens</h3>
      ${
        allergens.length > 0
          ? `<ul class="pill-list">${allergens
              .map((a) => `<li class="tag tag-allergen">${escapeHTML(a)}</li>`)
              .join('')}</ul>`
          : `<p class="tag tag-allergen-safe" style="display:inline-block;">No allergens listed</p>`
      }
    </section>

    <section class="detail-section" aria-label="Additives">
      <h3>Additives (${additives.length})</h3>
      ${
        additives.length > 0
          ? `<ul class="pill-list">${additives
              .map((codeStr) => `<li class="pill-additive">${escapeHTML(codeStr)}</li>`)
              .join('')}</ul>`
          : `<p class="tagline">No food additives listed.</p>`
      }
    </section>

    <section class="detail-section" aria-label="Ingredients">
      <h3>Ingredients</h3>
      <p class="ingredients-text">${ingredients}</p>
    </section>
  `;
}

export function buildAlternativesHTML(result) {
  if (result.status === 'already_best') {
    return `
      <div class="alt-banner-top">
        🏆 This product already holds the top <strong>Nutri-Score A</strong> rating!
      </div>
    `;
  }

  if (result.status === 'no_category' || result.alternatives.length === 0) {
    return `<p class="tagline">No higher-rated alternatives found in this category yet.</p>`;
  }

  return `
    <p class="tagline" style="margin-bottom:0.65rem;">
      Higher-rated picks in <strong>${escapeHTML(result.categoryLabel)}</strong>:
    </p>
    <div class="alt-grid">
      ${result.alternatives
        .map((alt) => {
          const rawName = alt.product_name || 'Unnamed Product';
          const name = escapeHTML(rawName);
          const brand = escapeHTML(alt.brands || 'Unknown Brand');
          const code = escapeHTML(alt.code);
          const imgUrl = alt.image_front_small_url || FALLBACK_IMG;
          const { normalized: grade, label: gradeLabel } = getNutriScoreInfo(alt.nutriscore_grade);
          const nova = alt.nova_group ? `NOVA ${escapeHTML(alt.nova_group)}` : 'NOVA N/A';

          return `
            <article class="alt-card">
              <div class="alt-card-top">
                <img
                  src="${escapeHTML(imgUrl)}"
                  alt="${name}"
                  loading="lazy"
                  onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
                />
                <div class="alt-card-info">
                  <p class="alt-card-brand">${brand}</p>
                  <h4 class="alt-card-title">${name}</h4>
                </div>
              </div>
              <div class="alt-card-badges">
                <span class="badge nutri-score nutri-${grade}">${gradeLabel}</span>
                <span class="tag tag-nova">${nova}</span>
              </div>
              <div class="alt-card-actions">
                <button type="button" class="btn btn-outline btn-sm" data-action="details" data-code="${code}">
                  Inspect
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  data-action="compare"
                  data-code="${code}"
                  data-name="${name}"
                  aria-pressed="false"
                >
                  + Compare
                </button>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderCompareHTML(productA, productB) {
  const products = [productA, productB];

  const headersHTML = products
    .map((p) => {
      const name = escapeHTML(p.product_name || 'Unnamed Product');
      const brand = escapeHTML(p.brands || 'Unknown Brand');
      const imgUrl = p.image_front_small_url || p.image_front_url || FALLBACK_IMG;
      return `
        <th scope="col">
          <div class="compare-product-header">
            <img src="${escapeHTML(imgUrl)}" alt="${name}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}';" />
            <span class="product-brand">${brand}</span>
            <span>${name}</span>
          </div>
        </th>
      `;
    })
    .join('');

  const { nutriWinner, novaWinner, additivesWinner } = evaluateProductComparison(productA, productB);
  const nutriA = getNutriScoreInfo(productA.nutriscore_grade);
  const nutriB = getNutriScoreInfo(productB.nutriscore_grade);

  const novaA = Number(productA.nova_group) || null;
  const novaB = Number(productB.nova_group) || null;

  const additivesA = Array.isArray(productA.additives_tags) ? productA.additives_tags.length : 0;
  const additivesB = Array.isArray(productB.additives_tags) ? productB.additives_tags.length : 0;

  const nA = productA.nutriments || {};
  const nB = productB.nutriments || {};

  const metricSpecs = [
    { label: 'Energy (per 100 g)', key: 'energy-kcal_100g', unit: 'kcal', mode: 'lower' },
    { label: 'Fat', key: 'fat_100g', unit: 'g', mode: 'lower' },
    { label: 'Saturated Fat', key: 'saturated-fat_100g', unit: 'g', mode: 'lower' },
    { label: 'Sugars', key: 'sugars_100g', unit: 'g', mode: 'lower' },
    { label: 'Fiber', key: 'fiber_100g', unit: 'g', mode: 'higher' },
    { label: 'Proteins', key: 'proteins_100g', unit: 'g', mode: 'higher' },
    { label: 'Salt', key: 'salt_100g', unit: 'g', mode: 'lower' }
  ];

  const renderCell = (displayHTML, isWinner) => `
    <td class="${isWinner ? 'cell-winner' : ''}">
      ${displayHTML}${isWinner ? '<span class="winner-check" aria-label="Better value">✓</span>' : ''}
    </td>
  `;

  const nutrientRowsHTML = metricSpecs
    .map((spec) => {
      const valA = getNumericNutrient(nA, spec.key);
      const valB = getNumericNutrient(nB, spec.key);
      const winner = pickBetterIndex(valA, valB, spec.mode);

      return `
        <tr>
          <td>${spec.label}</td>
          ${renderCell(formatNutrient(nA, spec.key, spec.unit), winner === 0)}
          ${renderCell(formatNutrient(nB, spec.key, spec.unit), winner === 1)}
        </tr>
      `;
    })
    .join('');

  const allergensA = formatTags(productA.allergens_tags);
  const allergensB = formatTags(productB.allergens_tags);

  return `
    <p class="compare-legend">Highlighted cells (<strong>✓</strong>) indicate the healthier value per 100 g.</p>
    <div style="overflow-x:auto;">
      <table class="compare-table">
        <thead>
          <tr>
            <th scope="col">Metric</th>
            ${headersHTML}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Nutri-Score</td>
            ${renderCell(`<span class="badge nutri-score nutri-${nutriA.normalized}" style="position:static;">${nutriA.label}</span>`, nutriWinner === 0)}
            ${renderCell(`<span class="badge nutri-score nutri-${nutriB.normalized}" style="position:static;">${nutriB.label}</span>`, nutriWinner === 1)}
          </tr>
          <tr>
            <td>Processing (NOVA)</td>
            ${renderCell(novaA ? `NOVA ${novaA}` : 'N/A', novaWinner === 0)}
            ${renderCell(novaB ? `NOVA ${novaB}` : 'N/A', novaWinner === 1)}
          </tr>
          <tr>
            <td>Additives Count</td>
            ${renderCell(`${additivesA} additives`, additivesWinner === 0)}
            ${renderCell(`${additivesB} additives`, additivesWinner === 1)}
          </tr>
          ${nutrientRowsHTML}
          <tr>
            <td>Allergens</td>
            <td>${allergensA.length ? escapeHTML(allergensA.join(', ')) : 'None listed'}</td>
            <td>${allergensB.length ? escapeHTML(allergensB.join(', ')) : 'None listed'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}