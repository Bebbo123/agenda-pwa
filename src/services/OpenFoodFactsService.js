/**
 * OpenFoodFactsService.js
 * -----------------------------------------------------------------------------
 * Interroga le API pubbliche e gratuite di Open Food Facts (ricchissime di
 * prodotti dei supermercati italiani) per recuperare automaticamente i valori
 * nutrizionali per 100g da un codice a barre EAN/UPC o da una ricerca testuale.
 *
 * Non richiede chiavi API né abbonamenti.
 */

import { FoodProduct } from '../models/FoodProduct.js';

const OFF_PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product';
const OFF_SEARCH_URL = 'https://it.openfoodfacts.org/cgi/search.pl';
const REQUESTED_FIELDS = 'code,product_name,product_name_it,brands,nutriments,serving_quantity';

export class OpenFoodFactsService {
  /**
   * Cerca un prodotto tramite codice a barre (es. "8076800195057").
   * Restituisce un'istanza di `FoodProduct` oppure `null` se non trovato.
   */
  async fetchByBarcode(rawBarcode) {
    const barcode = String(rawBarcode ?? '').replace(/\D/g, '');
    if (barcode.length < 6) {
      throw new Error('Inserisci un codice a barre valido (almeno 6 cifre).');
    }

    const url = `${OFF_PRODUCT_URL}/${encodeURIComponent(barcode)}.json?fields=${REQUESTED_FIELDS}`;
    const response = await fetch(url);
    if (!response.ok) {
      if (response.status === 404) return null;
      throw new Error(`Errore Open Food Facts (${response.status}).`);
    }

    const data = await response.json();
    if (data.status !== 1 || !data.product) {
      return null;
    }

    return this.mapOffProduct(data.product, barcode);
  }

  /**
   * Cerca alimenti per nome nel catalogo italiano di Open Food Facts.
   * Comodissimo da PC o quando un alimento sfuso (es. petto di pollo, banana)
   * non ha il codice a barre!
   */
  async searchProducts(query) {
    const term = typeof query === 'string' ? query.trim() : '';
    if (term.length < 2) return [];

    const params = new URLSearchParams({
      search_terms: term,
      search_simple: '1',
      action: 'process',
      json: '1',
      page_size: '8',
      fields: REQUESTED_FIELDS,
    });

    const response = await fetch(`${OFF_SEARCH_URL}?${params.toString()}`);
    if (!response.ok) {
      throw new Error(`Errore ricerca Open Food Facts (${response.status}).`);
    }

    const data = await response.json();
    const list = Array.isArray(data.products) ? data.products : [];

    return list
      .map((item) => this.mapOffProduct(item, item.code || ''))
      .filter(Boolean);
  }

  /**
   * Traduce un record grezzo di Open Food Facts nella nostra classe `FoodProduct`.
   */
  mapOffProduct(raw, fallbackBarcode = '') {
    const name = (raw.product_name_it || raw.product_name || '').trim();
    if (!name) return null;

    const nutriments = raw.nutriments || {};
    let kcal = Number(nutriments['energy-kcal_100g']);
    if (!Number.isFinite(kcal) || kcal <= 0) {
      const kj = Number(nutriments['energy-kj_100g'] ?? nutriments.energy_100g);
      kcal = Number.isFinite(kj) && kj > 0 ? Math.round(kj / 4.184) : 0;
    }

    const serving = Number(raw.serving_quantity);

    return new FoodProduct({
      barcode: String(raw.code || fallbackBarcode || '').trim(),
      name,
      brand: typeof raw.brands === 'string' ? raw.brands.split(',')[0].trim() : '',
      kcalPer100g: kcal,
      proteinPer100g: Number(nutriments.proteins_100g) || 0,
      carbsPer100g: Number(nutriments.carbohydrates_100g) || 0,
      fatPer100g: Number(nutriments.fat_100g) || 0,
      fiberPer100g: Number(nutriments.fiber_100g) || 0,
      defaultServingG: Number.isFinite(serving) && serving > 0 ? serving : 100,
    });
  }
}
