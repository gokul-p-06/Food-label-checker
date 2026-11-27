const CACHE_PREFIX = 'labelcheck_cache_v1:';
const RECENT_SEARCHES_KEY = 'labelcheck_recent_searches_v1';
const ONE_HOUR_MS = 60 * 60 * 1000;
const MAX_RECENT_SEARCHES = 6;

/**
 * Store a value in localStorage with an expiration timestamp.
 * Handles QuotaExceededError gracefully by purging expired/old entries.
 */
export function setCache(key, data, ttlMs = ONE_HOUR_MS) {
  const storageKey = `${CACHE_PREFIX}${key}`;
  const payload = {
    expiresAt: Date.now() + ttlMs,
    data
  };

  try {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch (err) {
    // If storage quota is full, clear expired entries and retry once
    purgeExpiredCache();
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Silently ignore if storage remains full or disabled (e.g., private browsing)
    }
  }
}

/**
 * Retrieve a cached value if it exists and has not expired.
 * Automatically deletes stale entries on read.
 */
export function getCache(key) {
  const storageKey = `${CACHE_PREFIX}${key}`;

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;

    const payload = JSON.parse(raw);
    if (!payload || typeof payload.expiresAt !== 'number') {
      localStorage.removeItem(storageKey);
      return null;
    }

    if (Date.now() > payload.expiresAt) {
      localStorage.removeItem(storageKey);
      return null;
    }

    return payload.data;
  } catch {
    localStorage.removeItem(storageKey);
    return null;
  }
}

/**
 * Remove all expired Label Check entries from localStorage.
 */
export function purgeExpiredCache() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        const raw = localStorage.getItem(k);
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || Date.now() > parsed.expiresAt) {
            keysToRemove.push(k);
          }
        } catch {
          keysToRemove.push(k);
        }
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Get the list of recent search terms (most recent first).
 */
export function getRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Save a search term to recent searches (deduplicated, case-insensitive, capped at 6).
 */
export function addRecentSearch(query) {
  const cleaned = query.trim();
  if (!cleaned) return getRecentSearches();

  const existing = getRecentSearches();
  const filtered = existing.filter(
    (item) => item.toLowerCase() !== cleaned.toLowerCase()
  );
  const updated = [cleaned, ...filtered].slice(0, MAX_RECENT_SEARCHES);

  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }

  return updated;
}

/**
 * Clear all recent search history.
 */
export function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
}