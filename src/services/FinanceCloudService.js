/**
 * FinanceCloudService.js
 * -----------------------------------------------------------------------------
 * Servizio OOP dedicato al dominio FINANZE / KAKEBO / PAC su Supabase.
 * Isola CRUD e Realtime WebSocket per:
 * - `finance_entries` (entrate, spese nei 4 pilastri, versamenti PAC)
 * - `recurring_subscriptions` (abbonamenti mensili/annuali)
 * - `savings_goals` (obiettivi Piano di Accumulo)
 */

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { FinanceEntry } from '../models/FinanceEntry.js';
import { FinanceCategory } from '../models/FinanceCategory.js';
import { Subscription } from '../models/Subscription.js';
import { SavingsGoal } from '../models/SavingsGoal.js';

export class FinanceCloudService {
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
      throw new Error('Accedi al tuo account per sincronizzare il Kakebo.');
    }
    return data.user;
  }

  // ===========================================================================
  // 1. MOVIMENTI MENSILI (`finance_entries`)
  // ===========================================================================

  async loadEntriesForMonth(yearMonth) {
    const user = await this.requireUser();
    const [year, month] = yearMonth.split('-').map(Number);
    const lastDay = String(new Date(year, month, 0).getDate()).padStart(2, '0');
    const startDate = `${yearMonth}-01`;
    const endDate = `${yearMonth}-${lastDay}`;

    const { data, error } = await this.client
      .from('finance_entries')
      .select('*')
      .eq('user_id', user.id)
      .gte('entry_date', startDate)
      .lte('entry_date', endDate)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (this.isMissingTableError(error)) {
        console.warn('[FinanceCloud] Tabelle Kakebo non ancora create: esegui supabase/schema_v4_kakebo.sql');
        return [];
      }
      throw new Error(`Errore caricamento movimenti: ${error.message}`);
    }

    return data.map(
      (row) =>
        new FinanceEntry({
          id: row.id,
          entryDate: row.entry_date,
          type: row.type,
          kakeboPillar: row.kakebo_pillar,
          categoryName: row.category_name ?? '',
          title: row.title,
          amountCents: row.amount_cents,
          notes: row.notes ?? '',
          createdAt: row.created_at,
        })
    );
  }

  /** Carica i movimenti di un intervallo multi-mese (es. ultimi 6 mesi per il grafico). */
  async loadEntriesForRange(startDate, endDate) {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('finance_entries')
      .select('*')
      .eq('user_id', user.id)
      .gte('entry_date', startDate)
      .lte('entry_date', endDate)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (this.isMissingTableError(error)) return new Map();
      throw new Error(`Errore caricamento storico Kakebo: ${error.message}`);
    }

    const byMonth = new Map();
    for (const row of data) {
      const entry = new FinanceEntry({
        id: row.id,
        entryDate: row.entry_date,
        type: row.type,
        kakeboPillar: row.kakebo_pillar,
        categoryName: row.category_name ?? '',
        title: row.title,
        amountCents: row.amount_cents,
        notes: row.notes ?? '',
        createdAt: row.created_at,
      });
      const ym = entry.entryDate.slice(0, 7);
      if (!byMonth.has(ym)) byMonth.set(ym, []);
      byMonth.get(ym).push(entry);
    }
    return byMonth;
  }

  async saveEntry(entry) {
    const user = await this.requireUser();
    const row = {
      id: entry.id,
      user_id: user.id,
      entry_date: entry.entryDate,
      type: entry.type,
      kakebo_pillar: entry.kakeboPillar,
      category_name: entry.categoryName,
      title: entry.title,
      amount_cents: entry.amountCents,
      notes: entry.notes,
      created_at: entry.createdAt,
    };

    const { error } = await this.client
      .from('finance_entries')
      .upsert(row, { onConflict: 'id' });

    if (error) {
      // Fallback difensivo se la colonna category_name non è ancora stata aggiunta con schema_v6
      if (String(error.message ?? '').includes('category_name')) {
        delete row.category_name;
        const retry = await this.client
          .from('finance_entries')
          .upsert(row, { onConflict: 'id' });
        if (!retry.error) return;
      }
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v4_kakebo.sql nel SQL Editor di Supabase.');
      }
      throw new Error(`Errore salvataggio movimento: ${error.message}`);
    }
  }

  async deleteEntry(entryId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('finance_entries')
      .delete()
      .eq('user_id', user.id)
      .eq('id', entryId);

    if (error) throw new Error(`Errore eliminazione movimento: ${error.message}`);
  }

  // ===========================================================================
  // 2. ABBONAMENTI RICORRENTI (`recurring_subscriptions`)
  // ===========================================================================

  async loadSubscriptions() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('recurring_subscriptions')
      .select('*')
      .eq('user_id', user.id)
      .order('is_active', { ascending: false })
      .order('amount_cents', { ascending: false });

    if (error) {
      if (this.isMissingTableError(error)) return [];
      throw new Error(`Errore caricamento abbonamenti: ${error.message}`);
    }

    return data.map(
      (row) =>
        new Subscription({
          id: row.id,
          name: row.name,
          amountCents: row.amount_cents,
          billingCycle: row.billing_cycle,
          kakeboPillar: row.kakebo_pillar,
          billingDay: row.billing_day,
          isActive: row.is_active,
        })
    );
  }

  async saveSubscription(sub) {
    const user = await this.requireUser();
    const { error } = await this.client.from('recurring_subscriptions').upsert(
      {
        id: sub.id,
        user_id: user.id,
        name: sub.name,
        amount_cents: sub.amountCents,
        billing_cycle: sub.billingCycle,
        kakebo_pillar: sub.kakeboPillar,
        billing_day: sub.billingDay,
        is_active: sub.isActive,
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v4_kakebo.sql su Supabase.');
      }
      throw new Error(`Errore salvataggio abbonamento: ${error.message}`);
    }
  }

  async deleteSubscription(subId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('recurring_subscriptions')
      .delete()
      .eq('user_id', user.id)
      .eq('id', subId);

    if (error) throw new Error(`Errore eliminazione abbonamento: ${error.message}`);
  }

  // ===========================================================================
  // 3. PIANO DI ACCUMULO & OBIETTIVI (`savings_goals`)
  // ===========================================================================

  async loadSavingsGoals() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('savings_goals')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      if (this.isMissingTableError(error)) return [];
      throw new Error(`Errore caricamento obiettivi PAC: ${error.message}`);
    }

    return data.map(
      (row) =>
        new SavingsGoal({
          id: row.id,
          name: row.name,
          targetCents: row.target_cents,
          currentCents: row.current_cents,
          monthlyContributionCents: row.monthly_contribution_cents,
        })
    );
  }

  async saveSavingsGoal(goal) {
    const user = await this.requireUser();
    const { error } = await this.client.from('savings_goals').upsert(
      {
        id: goal.id,
        user_id: user.id,
        name: goal.name,
        target_cents: goal.targetCents,
        current_cents: goal.currentCents,
        monthly_contribution_cents: goal.monthlyContributionCents,
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v4_kakebo.sql su Supabase.');
      }
      throw new Error(`Errore salvataggio obiettivo PAC: ${error.message}`);
    }
  }

  async deleteSavingsGoal(goalId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('savings_goals')
      .delete()
      .eq('user_id', user.id)
      .eq('id', goalId);

    if (error) throw new Error(`Errore eliminazione obiettivo PAC: ${error.message}`);
  }

  // ===========================================================================
  // 4. CATEGORIE PERSONALIZZABILI & TETTI BUDGET (`finance_categories`)
  // ===========================================================================

  async loadCategories() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('finance_categories')
      .select('*')
      .eq('user_id', user.id)
      .order('kind', { ascending: true })
      .order('name', { ascending: true });

    if (error) {
      if (this.isMissingTableError(error)) {
        console.warn('[FinanceCloud] Tabella finance_categories non ancora creata: esegui supabase/schema_v6_budgets_charts.sql');
        return null;
      }
      throw new Error(`Errore caricamento categorie: ${error.message}`);
    }

    return data.map(
      (row) =>
        new FinanceCategory({
          id: row.id,
          kind: row.kind,
          name: row.name,
          kakeboPillar: row.kakebo_pillar,
          monthlyBudgetCents: row.monthly_budget_cents,
        })
    );
  }

  async saveCategory(category) {
    const user = await this.requireUser();
    const { error } = await this.client.from('finance_categories').upsert(
      {
        id: category.id,
        user_id: user.id,
        kind: category.kind,
        name: category.name,
        kakebo_pillar: category.kakeboPillar,
        monthly_budget_cents: category.monthlyBudgetCents,
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui supabase/schema_v6_budgets_charts.sql su Supabase per salvare le categorie nel cloud.');
      }
      throw new Error(`Errore salvataggio categoria: ${error.message}`);
    }
  }

  async deleteCategory(categoryId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('finance_categories')
      .delete()
      .eq('user_id', user.id)
      .eq('id', categoryId);

    if (error) throw new Error(`Errore eliminazione categoria: ${error.message}`);
  }

  // ===========================================================================
  // 5. REALTIME WEBSOCKET KAKEBO
  // ===========================================================================

  subscribeToFinanceChanges(userId, onRemoteChange) {
    if (!this.isConfigured || !userId) return () => {};

    const tables = [
      'finance_entries',
      'recurring_subscriptions',
      'savings_goals',
      'finance_categories',
    ];
    let channel = this.client.channel(`finance-live-${userId}`);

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
