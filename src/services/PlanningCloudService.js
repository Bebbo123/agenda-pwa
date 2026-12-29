/**
 * PlanningCloudService.js
 * -----------------------------------------------------------------------------
 * Servizio OOP dedicato al dominio PIANIFICAZIONE MULTI-ORIZZONTE (`goal_plans`)
 * su Supabase: CRUD + sincronizzazione Realtime WebSocket iPhone <-> PC.
 */

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { GoalPlan } from '../models/GoalPlan.js';

export class PlanningCloudService {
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
      throw new Error('Accedi al tuo account per sincronizzare i tuoi Piani.');
    }
    return data.user;
  }

  async loadAllPlans() {
    const user = await this.requireUser();
    const { data, error } = await this.client
      .from('goal_plans')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      if (this.isMissingTableError(error)) {
        console.warn('[PlanningCloud] Tabella goal_plans non ancora creata: esegui supabase/schema_v5_planning.sql');
        return [];
      }
      throw new Error(`Errore caricamento piani: ${error.message}`);
    }

    return data.map(
      (row) =>
        new GoalPlan({
          id: row.id,
          horizon: row.horizon,
          periodKey: row.period_key,
          title: row.title,
          category: row.category,
          status: row.status,
          progress: row.progress,
          keyResults: Array.isArray(row.key_results) ? row.key_results : [],
          notes: row.notes ?? '',
          createdAt: row.created_at,
        })
    );
  }

  async savePlan(plan) {
    const user = await this.requireUser();
    const { error } = await this.client.from('goal_plans').upsert(
      {
        id: plan.id,
        user_id: user.id,
        horizon: plan.horizon,
        period_key: plan.periodKey,
        title: plan.title,
        category: plan.category,
        status: plan.status,
        progress: plan.progress,
        key_results: plan.keyResults,
        notes: plan.notes,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      if (this.isMissingTableError(error)) {
        throw new Error('Esegui prima supabase/schema_v5_planning.sql nel SQL Editor di Supabase.');
      }
      throw new Error(`Errore salvataggio piano: ${error.message}`);
    }
  }

  async deletePlan(planId) {
    const user = await this.requireUser();
    const { error } = await this.client
      .from('goal_plans')
      .delete()
      .eq('user_id', user.id)
      .eq('id', planId);

    if (error) throw new Error(`Errore eliminazione piano: ${error.message}`);
  }

  subscribeToPlanningChanges(userId, onRemoteChange) {
    if (!this.isConfigured || !userId) return () => {};

    const channel = this.client
      .channel(`planning-live-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'goal_plans', filter: `user_id=eq.${userId}` },
        (payload) => onRemoteChange(payload)
      )
      .subscribe();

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
