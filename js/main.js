import {
  purgeExpiredCache,
  getRecentSearches,
  addRecentSearch,
  clearRecentSearches
} from './cache.js';
import {
  searchProductsByName,
  fetchProductByBarcode,
  fetchHealthierAlternatives
} from './api.js';
import {
  getProductSummary,
  toggleFavoriteState,
  getCompareSelection,
  toggleCompareState,
  removeFromCompareState,
  clearCompareState,
  getSavedTheme,
  persistTheme
} from './state.js';
import {
  escapeHTML,
  buildProductCardHTML,
  syncCompareUI,
  syncFavoritesUI,
  renderProductDetailHTML,
  buildAlternativesHTML,
  renderCompareHTML
} from './ui.js';

const DEBOUNCE_DELAY_MS = 400;
const MIN_QUERY_LENGTH = 2;
const BARCODE_REGEX = /^\d{8,14}$/;

const favoritesToggleBtn = document.getElementById('favorites-toggle-btn');
const favoritesCountEl = document.getElementById('favorites-count');
const favoritesSection = document.getElementById('favorites-section');
const favoritesCloseBtn = document.getElementById('favorites-close-btn');
const favoritesGrid = document.getElementById('favorites-grid');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const srAnnouncer = document.getElementById('sr-announcer');

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const scanBtn = document.getElementById('scan-btn');
const recentSearchesContainer = document.getElementById('recent-searches');
const resultsHeading = document.getElementById('results-heading');
const cacheBadge = document.getElementById('cache-badge');
const statusBanner = document.getElementById('status-message');
const resultsGrid = document.getElementById('results-grid');

const compareElements = {
  compareTray: document.getElementById('compare-tray'),
  compareSlots: document.getElementById('compare-slots'),
  compareNowBtn: document.getElementById('compare-now-btn')
};
const compareClearBtn = document.getElementById('compare-clear-btn');

const productModal = document.getElementById('product-modal');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalCloseBtn = document.getElementById('modal-close-btn');

const compareModal = document.getElementById('compare-modal');
const compareModalBody = document.getElementById('compare-modal-body');
const compareCloseBtn = document.getElementById('compare-close-btn');

const scannerModal = document.getElementById('scanner-modal');
const scannerCloseBtn = document.getElementById('scanner-close-btn');
const scannerStatus = document.getElementById('scanner-status');
const scannerViewport = document.getElementById('scanner-viewport');
const scannerVideo = document.getElementById('scanner-video');

let currentSearchController = null;
let currentDetailController = null;
let currentCompareController = null;
let debounceTimer = null;
let lastCompletedQuery = '';
let lastTriggerElement = null;

let activeMediaStream = null;
let scanLoopTimer = null;
let isScanning = false;

function announceToScreenReader(message) {
  srAnnouncer.textContent = '';
  requestAnimationFrame(() => {
    srAnnouncer.textContent = message;
  });
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  themeToggleBtn.setAttribute('aria-pressed', String(isDark));
  themeToggleBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  themeToggleBtn.textContent = isDark ? '☀️ Light' : '🌙 Dark';
}

function initTheme() {
  const saved = getSavedTheme();
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
  } else {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
  }
}

function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  persistTheme(next);
  announceToScreenReader(`${next === 'dark' ? 'Dark' : 'Light'} mode enabled.`);
}

function refreshFavorites() {
  syncFavoritesUI({
    favoritesCountEl,
    favoritesSection,
    favoritesGrid,
    compareElements
  });
}

function setFavoritesDrawerOpen(isOpen) {
  favoritesSection.hidden = !isOpen;
  favoritesToggleBtn.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) refreshFavorites();
}

function setStatus(type, message) {
  if (!type) {
    statusBanner.hidden = true;
    statusBanner.textContent = '';
    statusBanner.className = 'status-banner';
    return;
  }
  statusBanner.hidden = false;
  statusBanner.textContent = message;
  statusBanner.className = `status-banner is-${type}`;
}

function resetResultsUI() {
  resultsHeading.textContent = 'Search for a food product above';
  cacheBadge.hidden = true;
  resultsGrid.innerHTML = '';
  setStatus(null);
  lastCompletedQuery = '';
}

function renderRecentSearches() {
  const searches = getRecentSearches();
  if (searches.length === 0) {
    recentSearchesContainer.hidden = true;
    recentSearchesContainer.innerHTML = '';
    return;
  }

  recentSearchesContainer.hidden = false;
  recentSearchesContainer.innerHTML = `
    <span class="recent-label">Recent:</span>
    ${searches
      .map(
        (term) =>
          `<button type="button" class="chip-btn" data-recent-query="${escapeHTML(term)}">${escapeHTML(
            term
          )}</button>`
      )
      .join('')}
    <button type="button" class="chip-clear" data-clear-recent="true">Clear</button>
  `;
}

function renderProducts(products, query, fromCache = false) {
  resultsGrid.innerHTML = '';
  cacheBadge.hidden = !fromCache;

  if (products.length === 0) {
    resultsHeading.textContent = `Results for "${query}"`;
    setStatus('empty', `No packaged products found for "${query}". Try a broader term like "Oats" or "Biscuits".`);
    return;
  }

  setStatus(null);
  resultsHeading.textContent = `Showing ${products.length} results for "${query}"`;
  resultsGrid.innerHTML = products.map((product) => buildProductCardHTML(product)).join('');
  syncCompareUI(compareElements);
}

async function openComparisonModal() {
  const selection = getCompareSelection();
  if (selection.length < 2) return;

  lastTriggerElement = compareElements.compareNowBtn;

  if (currentCompareController) currentCompareController.abort();
  const controller = new AbortController();
  currentCompareController = controller;

  compareModalBody.innerHTML = `<div class="status-banner is-loading">Fetching both nutrition labels in parallel...</div>`;
  if (!compareModal.open) compareModal.showModal();

  try {
    const [resA, resB] = await Promise.all([
      fetchProductByBarcode(selection[0].code, controller.signal),
      fetchProductByBarcode(selection[1].code, controller.signal)
    ]);

    if (controller !== currentCompareController) return;
    compareModalBody.innerHTML = renderCompareHTML(resA.product, resB.product);
  } catch (error) {
    if (error.name === 'AbortError') return;

    let msg = 'Could not load both products for comparison. Please try again.';
    if (error.message === 'OFFLINE') msg = 'You are offline. Reconnect to compare products.';
    else if (error.message === 'NOT_FOUND') msg = 'One of the selected products could not be found (404).';
    else if (error.message === 'RATE_LIMITED') msg = 'Rate limit reached (429). Please wait a few seconds.';

    compareModalBody.innerHTML = `<div class="status-banner is-error">${msg}</div>`;
  } finally {
    if (controller === currentCompareController) currentCompareController = null;
  }
}

async function openProductDetails(barcode, triggerEl) {
  if (!barcode) return;

  if (triggerEl && !productModal.contains(triggerEl)) {
    lastTriggerElement = triggerEl;
  }

  if (currentDetailController) currentDetailController.abort();
  const controller = new AbortController();
  currentDetailController = controller;

  modalTitle.textContent = 'Loading product...';
  modalBody.innerHTML = `<div class="status-banner is-loading">Fetching full nutrition & ingredient label...</div>`;
  if (!productModal.open) productModal.showModal();

  try {
    const { product, fromCache } = await fetchProductByBarcode(barcode, controller.signal);
    if (controller !== currentDetailController) return;

    modalTitle.textContent = product.product_name || 'Product Details';
    modalBody.innerHTML = renderProductDetailHTML(product, fromCache);
    modalBody.scrollTop = 0;

    const altContainer = document.getElementById('alternatives-container');
    try {
      const altResult = await fetchHealthierAlternatives(product, controller.signal);
      if (controller !== currentDetailController) return;
      if (altContainer) {
        altContainer.innerHTML = buildAlternativesHTML(altResult);
        syncCompareUI(compareElements);
      }
    } catch (altError) {
      if (altError.name === 'AbortError') return;
      if (altContainer) {
        const altMsg =
          altError.message === 'OFFLINE'
            ? 'Go online to load healthier alternatives.'
            : altError.message === 'RATE_LIMITED'
            ? 'Alternatives unavailable right now due to rate limiting (429).'
            : 'Could not load category alternatives right now.';
        altContainer.innerHTML = `<p class="tagline">${altMsg}</p>`;
      }
    }
  } catch (error) {
    if (error.name === 'AbortError') return;

    modalTitle.textContent = 'Unable to load product';
    let msg = 'Could not load product details. Please try again.';
    if (error.message === 'OFFLINE') msg = 'You are offline. Reconnect to view full nutrition and ingredients.';
    else if (error.message === 'NOT_FOUND') msg = `No detailed record found for barcode ${escapeHTML(barcode)} (404).`;
    else if (error.message === 'RATE_LIMITED') msg = 'Rate limit reached (429). Please wait a moment and try again.';

    modalBody.innerHTML = `<div class="status-banner is-error">${msg}</div>`;
  } finally {
    if (controller === currentDetailController) currentDetailController = null;
  }
}

async function lookupBarcodeDirectly(rawBarcode, triggerEl) {
  const barcode = rawBarcode.trim();
  if (!BARCODE_REGEX.test(barcode)) return;

  if (currentSearchController) currentSearchController.abort();
  const controller = new AbortController();
  currentSearchController = controller;

  searchBtn.disabled = true;
  cacheBadge.hidden = true;
  setStatus('loading', `Looking up barcode ${barcode}...`);

  try {
    const { product, fromCache } = await fetchProductByBarcode(barcode, controller.signal);
    if (controller !== currentSearchController) return;

    lastCompletedQuery = barcode;
    addRecentSearch(barcode);
    renderRecentSearches();
    renderProducts([product], `barcode ${barcode}`, fromCache);
    openProductDetails(barcode, triggerEl);
  } catch (error) {
    if (error.name === 'AbortError') return;

    resultsGrid.innerHTML = '';
    resultsHeading.textContent = `Barcode ${barcode}`;
    lastCompletedQuery = '';

    if (error.message === 'OFFLINE') setStatus('error', 'You appear to be offline. Check your connection.');
    else if (error.message === 'NOT_FOUND') setStatus('empty', `No product found for barcode ${barcode} (404).`);
    else if (error.message === 'RATE_LIMITED') setStatus('error', 'Too many requests (429). Please wait a moment.');
    else setStatus('error', 'Failed to look up barcode. Please try again.');
  } finally {
    if (controller === currentSearchController) {
      searchBtn.disabled = false;
      currentSearchController = null;
    }
  }
}

function stopCameraScanner() {
  isScanning = false;
  if (scanLoopTimer) {
    clearTimeout(scanLoopTimer);
    scanLoopTimer = null;
  }
  if (activeMediaStream) {
    activeMediaStream.getTracks().forEach((track) => track.stop());
    activeMediaStream = null;
  }
  scannerVideo.srcObject = null;
  scannerViewport.hidden = true;
}

async function startCameraScanner() {
  lastTriggerElement = scanBtn;
  scannerViewport.hidden = true;
  scannerStatus.hidden = false;

  if (!scannerModal.open) scannerModal.showModal();

  if (!('BarcodeDetector' in window)) {
    scannerStatus.className = 'status-banner is-error';
    scannerStatus.textContent =
      'Live camera barcode scanning is not supported in this browser. Type the barcode digits into the search box instead.';
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    scannerStatus.className = 'status-banner is-error';
    scannerStatus.textContent = 'Camera access requires HTTPS or localhost. Enter the barcode manually.';
    return;
  }

  scannerStatus.className = 'status-banner is-loading';
  scannerStatus.textContent = 'Requesting camera permission...';

  try {
    const detector = new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']
    });

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });

    activeMediaStream = stream;
    scannerVideo.srcObject = stream;
    await scannerVideo.play();

    scannerViewport.hidden = false;
    scannerStatus.className = 'status-banner is-loading';
    scannerStatus.textContent = 'Scanning... align barcode inside the green frame.';
    isScanning = true;

    const detectFrame = async () => {
      if (!isScanning || !scannerModal.open) return;

      try {
        if (scannerVideo.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
          const barcodes = await detector.detect(scannerVideo);
          if (barcodes.length > 0 && barcodes[0].rawValue) {
            const detectedCode = barcodes[0].rawValue.trim();
            closeDialog(scannerModal);
            searchInput.value = detectedCode;
            lookupBarcodeDirectly(detectedCode, scanBtn);
            return;
          }
        }
      } catch {
        // Continue polling
      }

      scanLoopTimer = setTimeout(detectFrame, 250);
    };

    detectFrame();
  } catch (error) {
    stopCameraScanner();
    scannerStatus.hidden = false;
    scannerStatus.className = 'status-banner is-error';

    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      scannerStatus.textContent = 'Camera permission was denied. Allow access or enter the barcode manually.';
    } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      scannerStatus.textContent = 'No camera detected. Enter the barcode numbers in the search box instead.';
    } else {
      scannerStatus.textContent = 'Unable to access camera right now. Try entering the barcode manually.';
    }
  }
}

function closeDialog(dialogEl, controllerRef = null) {
  if (dialogEl === scannerModal) stopCameraScanner();
  if (controllerRef) controllerRef.abort();
  if (dialogEl.open) dialogEl.close();
  if (lastTriggerElement && typeof lastTriggerElement.focus === 'function') {
    lastTriggerElement.focus();
  }
}

async function executeSearch(rawQuery, { force = false } = {}) {
  const query = rawQuery.trim();

  if (query.length === 0) {
    if (currentSearchController) currentSearchController.abort();
    resetResultsUI();
    return;
  }

  if (BARCODE_REGEX.test(query)) {
    if (!force && query === lastCompletedQuery) return;
    lookupBarcodeDirectly(query, searchBtn);
    return;
  }

  if (query.length < MIN_QUERY_LENGTH) {
    if (currentSearchController) currentSearchController.abort();
    cacheBadge.hidden = true;
    resultsGrid.innerHTML = '';
    setStatus('empty', `Keep typing — enter at least ${MIN_QUERY_LENGTH} characters to search.`);
    return;
  }

  if (!force && query.toLowerCase() === lastCompletedQuery.toLowerCase()) return;

  if (currentSearchController) currentSearchController.abort();
  const controller = new AbortController();
  currentSearchController = controller;

  searchBtn.disabled = true;
  cacheBadge.hidden = true;
  setStatus('loading', `Searching Open Food Facts for "${query}"...`);

  try {
    const { products, fromCache } = await searchProductsByName(query, controller.signal);
    if (controller !== currentSearchController) return;

    lastCompletedQuery = query;
    addRecentSearch(query);
    renderRecentSearches();
    renderProducts(products, query, fromCache);
  } catch (error) {
    if (error.name === 'AbortError') return;

    resultsHeading.textContent = 'Search unavailable';
    cacheBadge.hidden = true;
    lastCompletedQuery = '';

    if (error.message === 'OFFLINE') setStatus('error', 'You appear to be offline. Check your connection.');
    else if (error.message === 'NOT_FOUND') setStatus('error', 'Search endpoint could not be reached (404).');
    else if (error.message === 'RATE_LIMITED') setStatus('error', 'Too many requests (429). Wait a few seconds.');
    else setStatus('error', 'Something went wrong while fetching product data. Please try again.');
  } finally {
    if (controller === currentSearchController) {
      searchBtn.disabled = false;
      currentSearchController = null;
    }
  }
}

function handleCardActionClick(event) {
  const actionBtn = event.target.closest('button[data-action]');
  if (!actionBtn) return;

  const { action, code, name } = actionBtn.dataset;
  if (action === 'details') {
    openProductDetails(code, actionBtn);
  } else if (action === 'compare') {
    const { selection, added } = toggleCompareState(code, name);
    syncCompareUI(compareElements);
    announceToScreenReader(
      added
        ? `Added ${name || 'product'} to comparison (${selection.length} of 2 selected).`
        : `Removed ${name || 'product'} from comparison.`
    );
  } else if (action === 'favorite') {
    const summary = getProductSummary(code) || { code, product_name: name };
    const savedNow = toggleFavoriteState(summary);
    refreshFavorites();
    if (productModal.contains(actionBtn)) {
      actionBtn.textContent = savedNow ? '♥ Saved' : '♡ Save';
    }
    announceToScreenReader(
      savedNow
        ? `Saved ${summary.product_name || 'product'} to favorites.`
        : `Removed ${summary.product_name || 'product'} from saved foods.`
    );
  }
}

resultsGrid.addEventListener('click', handleCardActionClick);
favoritesGrid.addEventListener('click', handleCardActionClick);
modalBody.addEventListener('click', handleCardActionClick);

favoritesToggleBtn.addEventListener('click', () => setFavoritesDrawerOpen(favoritesSection.hidden));
favoritesCloseBtn.addEventListener('click', () => {
  setFavoritesDrawerOpen(false);
  favoritesToggleBtn.focus();
});
themeToggleBtn.addEventListener('click', toggleTheme);

recentSearchesContainer.addEventListener('click', (event) => {
  if (event.target.closest('[data-clear-recent]')) {
    clearRecentSearches();
    renderRecentSearches();
    return;
  }
  const chip = event.target.closest('[data-recent-query]');
  if (chip) {
    const term = chip.dataset.recentQuery;
    searchInput.value = term;
    clearTimeout(debounceTimer);
    executeSearch(term, { force: true });
  }
});

compareElements.compareSlots.addEventListener('click', (event) => {
  const removeBtn = event.target.closest('[data-remove-compare]');
  if (removeBtn) {
    removeFromCompareState(removeBtn.dataset.removeCompare);
    syncCompareUI(compareElements);
  }
});

compareElements.compareNowBtn.addEventListener('click', openComparisonModal);
compareClearBtn.addEventListener('click', () => {
  clearCompareState();
  syncCompareUI(compareElements);
});

scanBtn.addEventListener('click', startCameraScanner);
scannerCloseBtn.addEventListener('click', () => closeDialog(scannerModal));
scannerModal.addEventListener('click', (event) => {
  if (event.target === scannerModal) closeDialog(scannerModal);
});
scannerModal.addEventListener('close', () => {
  stopCameraScanner();
  if (lastTriggerElement && typeof lastTriggerElement.focus === 'function') lastTriggerElement.focus();
});

modalCloseBtn.addEventListener('click', () => closeDialog(productModal, currentDetailController));
productModal.addEventListener('click', (event) => {
  if (event.target === productModal) closeDialog(productModal, currentDetailController);
});
productModal.addEventListener('close', () => {
  if (currentDetailController) currentDetailController.abort();
  if (lastTriggerElement && typeof lastTriggerElement.focus === 'function') lastTriggerElement.focus();
});

compareCloseBtn.addEventListener('click', () => closeDialog(compareModal, currentCompareController));
compareModal.addEventListener('click', (event) => {
  if (event.target === compareModal) closeDialog(compareModal, currentCompareController);
});
compareModal.addEventListener('close', () => {
  if (currentCompareController) currentCompareController.abort();
  if (lastTriggerElement && typeof lastTriggerElement.focus === 'function') lastTriggerElement.focus();
});

searchInput.addEventListener('input', (event) => {
  clearTimeout(debounceTimer);
  const value = event.target.value;
  if (value.trim().length === 0) {
    if (currentSearchController) currentSearchController.abort();
    resetResultsUI();
    return;
  }
  debounceTimer = setTimeout(() => executeSearch(value), DEBOUNCE_DELAY_MS);
});

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(debounceTimer);
  executeSearch(searchInput.value, { force: true });
});

document.addEventListener('keydown', (event) => {
  if (event.key !== '/') return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || productModal.open || compareModal.open || scannerModal.open) {
    return;
  }
  event.preventDefault();
  searchInput.focus();
});

// Boot application
initTheme();
purgeExpiredCache();
renderRecentSearches();
refreshFavorites();