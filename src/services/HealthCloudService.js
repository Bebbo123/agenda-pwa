/**
 * HealthCloudService.js
 * -----------------------------------------------------------------------------
 * Servizio OOP dedicato al dominio SALUTE (Idratazione, Prodotti, Macros) su
 * Supabase. Separarlo da `CloudStorageService.js` mantiene ogni classe snella,
 * leggibile e con una sola responsabilità.
 */

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { HydrationLog } from '../models/HydrationLog.js';
import { FoodProduct } from '../models/FoodProduct.js';
import { MealEntry, DEFAULT_MACRO_TARGETS } from '../models/MealEntry.js';

export class HealthCloudService {
  constructor() {
    this.client = supabase;
  }

  get isConfigured() {
    return isSupabaseConfigured() && this.client !== null;
  }

  async requireUser() {
    if (!this.isConfigured) {
      throw new Error('Supabase non configurato.');
    }
    const { data, error } = await this.client.auth.getUser();
    if (error || !data.user) {
      throw new Error('Devi accedere al tuo account per sincronizzare i dati Salute.');
    }
    return data.user;
  }

  // ===========================================================================
  // 1. TARGET GIORNALIERI (Acqua + Kcal + P/C/F)
  // ===========================================================================

  async loadTargets() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('health_targets')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      if (this.isMissingTableError(error)) {
        console.warn('[HealthCloud] Tabelle Salute non ancora create: esegui supabase/schema_v3_health.sql');
        return { ...DEFAULT_MACRO_TARGETS };
      }
      throw new Error(`Errore caricamento target salute: ${error.message}`);
    }

    if (!data) return { ...DEFAULT_MACRO_TARGETS };

    return {
      waterGoalMl: data.water_goal_ml,
      kcalGoal: data.kcal_goal,
      proteinGoalG: data.protein_goal_g,
      carbsGoalG: data.carbs_goal_g,
      fatGoalG: data.fat_goal_g,
    };
  }

  async saveTargets(targets) {
    const user = await this.requireUser();
    const { error } = await this.client.from('health_targets').upsert(
      {
        user_id: user.id,
        water_goal_ml: Math.round(Number(targets.waterGoalMl)),
        kcal_goal: Math.round(Number(targets.kcalGoal)),
        protein_goal_g: Math.round(Number(targets.proteinGoalG)),
        carbs_goal_g: Math.round(Number(targets.carbsGoalG)),
        fat_goal_g: Math.round(Number(targets.fatGoalG)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v3_health.sql nel SQL Editor di Supabase.');
      }
      throw new Error(`Errore salvataggio target salute: ${error.message}`);
    }
  }

  // ===========================================================================
  // 2. IDRATAZIONE GIORNALIERA (`hydration_logs`)
  // ===========================================================================

  async loadHydrationForDate(agendaDate) {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('hydration_logs')
      .select('*')
      .eq('user_id', user.id)
      .eq('agenda_date', agendaDate)
      .order('logged_at', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) return [];
      throw new Error(`Errore caricamento idratazione: ${error.message}`);
    }

    return data.map(
      (row) =>
        new HydrationLog({
          id: row.id,
          agendaDate: row.agenda_date,
          amountMl: row.amount_ml,
          loggedAt: row.logged_at,
        })
    );
  }

  /** Carica i log di idratazione per un intervallo di date (es. ultimi 7 giorni). */
  async loadHydrationForRange(startDate, endDate) {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('hydration_logs')
      .select('*')
      .eq('user_id', user.id)
      .gte('agenda_date', startDate)
      .lte('agenda_date', endDate)
      .order('logged_at', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) return new Map();
      throw new Error(`Errore caricamento storico acqua: ${error.message}`);
    }

    const byDate = new Map();
    for (const row of data) {
      const log = new HydrationLog({
        id: row.id,
        agendaDate: row.agenda_date,
        amountMl: row.amount_ml,
        loggedAt: row.logged_at,
      });
      if (!byDate.has(log.agendaDate)) byDate.set(log.agendaDate, []);
      byDate.get(log.agendaDate).push(log);
    }
    return byDate;
  }

  async addHydrationLog(log) {
    const user = await this.requireUser();
    const { error } = await this.client.from('hydration_logs').insert({
      id: log.id,
      user_id: user.id,
      agenda_date: log.agendaDate,
      amount_ml: log.amountMl,
      logged_at: log.loggedAt,
    });

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v3_health.sql su Supabase.');
      }
      throw new Error(`Errore salvataggio acqua: ${error.message}`);
    }
  }

  async deleteHydrationLog(logId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('hydration_logs')
      .delete()
      .eq('user_id', user.id)
      .eq('id', logId);

    if (error) throw new Error(`Errore eliminazione acqua: ${error.message}`);
  }

  // ===========================================================================
  // 3. LIBRERIA PRODOTTI ALIMENTARI (`food_products`)
  // ===========================================================================

  async loadProducts() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('food_products')
      .select('*')
      .eq('user_id', user.id)
      .order('name', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) return [];
      throw new Error(`Errore caricamento prodotti: ${error.message}`);
    }

    return data.map(
      (row) =>
        new FoodProduct({
          id: row.id,
          barcode: row.barcode ?? '',
          name: row.name,
          brand: row.brand ?? '',
          kcalPer100g: Number(row.kcal_per_100g),
          proteinPer100g: Number(row.protein_per_100g),
          carbsPer100g: Number(row.carbs_per_100g),
          fatPer100g: Number(row.fat_per_100g),
          fiberPer100g: Number(row.fiber_per_100g),
          defaultServingG: Number(row.default_serving_g),
        })
    );
  }

  async saveProduct(product) {
    const user = await this.requireUser();
    const { error } = await this.client.from('food_products').upsert(
      {
        id: product.id,
        user_id: user.id,
        barcode: product.barcode,
        name: product.name,
        brand: product.brand,
        kcal_per_100g: product.kcalPer100g,
        protein_per_100g: product.proteinPer100g,
        carbs_per_100g: product.carbsPer100g,
        fat_per_100g: product.fatPer100g,
        fiber_per_100g: product.fiberPer100g,
        default_serving_g: product.defaultServingG,
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v3_health.sql su Supabase.');
      }
      throw new Error(`Errore salvataggio prodotto: ${error.message}`);
    }
  }

  async deleteProduct(productId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('food_products')
      .delete()
      .eq('user_id', user.id)
      .eq('id', productId);

    if (error) throw new Error(`Errore eliminazione prodotto: ${error.message}`);
  }

  // ===========================================================================
  // 4. DIARIO PASTI GIORNALIERO (`meal_entries`)
  // ===========================================================================

  async loadMealsForDate(agendaDate) {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('meal_entries')
      .select('*')
      .eq('user_id', user.id)
      .eq('agenda_date', agendaDate)
      .order('logged_at', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) return [];
      throw new Error(`Errore caricamento pasti: ${error.message}`);
    }

    return data.map(
      (row) =>
        new MealEntry({
          id: row.id,
          agendaDate: row.agenda_date,
          mealType: row.meal_type,
          productId: row.product_id,
          productName: row.product_name,
          grams: Number(row.grams),
          kcal: Number(row.kcal),
          proteinG: Number(row.protein_g),
          carbsG: Number(row.carbs_g),
          fatG: Number(row.fat_g),
          loggedAt: row.logged_at,
        })
    );
  }

  /** Carica i pasti di un intervallo di date (es. ultimi 7 giorni per il grafico Macros). */
  async loadMealsForRange(startDate, endDate) {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('meal_entries')
      .select('*')
      .eq('user_id', user.id)
      .gte('agenda_date', startDate)
      .lte('agenda_date', endDate)
      .order('logged_at', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) return new Map();
      throw new Error(`Errore caricamento storico pasti: ${error.message}`);
    }

    const byDate = new Map();
    for (const row of data) {
      const entry = new MealEntry({
        id: row.id,
        agendaDate: row.agenda_date,
        mealType: row.meal_type,
        productId: row.product_id,
        productName: row.product_name,
        grams: Number(row.grams),
        kcal: Number(row.kcal),
        proteinG: Number(row.protein_g),
        carbsG: Number(row.carbs_g),
        fatG: Number(row.fat_g),
        loggedAt: row.logged_at,
      });
      if (!byDate.has(entry.agendaDate)) byDate.set(entry.agendaDate, []);
      byDate.get(entry.agendaDate).push(entry);
    }
    return byDate;
  }

  async saveMealEntry(entry) {
    const user = await this.requireUser();
    const { error } = await this.client.from('meal_entries').upsert(
      {
        id: entry.id,
        user_id: user.id,
        agenda_date: entry.agendaDate,
        meal_type: entry.mealType,
        product_id: entry.productId,
        product_name: entry.productName,
        grams: entry.grams,
        kcal: entry.kcal,
        protein_g: entry.proteinG,
        carbs_g: entry.carbsG,
        fat_g: entry.fatG,
        logged_at: entry.loggedAt,
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v3_health.sql su Supabase.');
      }
      throw new Error(`Errore salvataggio pasto: ${error.message}`);
    }
  }

  async deleteMealEntry(entryId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('meal_entries')
      .delete()
      .eq('user_id', user.id)
      .eq('id', entryId);

    if (error) throw new Error(`Errore eliminazione pasto: ${error.message}`);
  }

  // ===========================================================================
  // 5. REALTIME WEBSOCKET SALUTE
  // ===========================================================================

  subscribeToHealthChanges(userId, onRemoteChange) {
    if (!this.isConfigured || !userId) return () => {};

    const tables = ['health_targets', 'hydration_logs', 'food_products', 'meal_entries'];
    let channel = this.client.channel(`health-live-${userId}`);

    for (const table of tables) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
        (payload) => onRemoteChange(table, payload)
      );
    }

    channel.subscribe();
    return () => this.client.removeChannel(channel);
  }

  isMissingTableError(error) {
    const code = error?.code ?? '';
    const msg = String(error?.message ?? '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table')
    );
  }
}
