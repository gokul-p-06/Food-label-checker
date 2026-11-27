# Label Check — Packaged Food Scanner & Comparator

A zero-framework web application built with vanilla HTML5, CSS3, and ES6+ modules using the Open Food Facts API, Vitest unit tests, and Netlify hosting.

## Features
- Debounced product search with `AbortController` cancellation
- Direct barcode lookup and live camera scanning via `BarcodeDetector`
- Product nutrition breakdown, NOVA classification, allergens, and healthier category alternatives
- Side-by-side comparison mode powered by `Promise.all`
- 1-hour `localStorage` caching, recent searches, saved favorites, and Dark Mode

## Running Locally
```bash
npm install
npm test