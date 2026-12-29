/**
 * test-models.js
 * -----------------------------------------------------------------------------
 * Piccolo laboratorio di test per verificare TaskBlock e DayAgenda nella Console
 * del browser, PRIMA di costruire la grafica (Step 2) e Supabase (Step 3).
 */

import { TaskBlock, TASK_CATEGORIES, TASK_STATUSES } from './TaskBlock.js';
import { DayAgenda } from './DayAgenda.js';

console.clear();
console.log('%c=== STEP 1: TEST MODELLI OOP ===', 'color: #60a5fa; font-weight: bold; font-size: 14px;');

// 1. Creiamo la giornata di oggi
const agenda = new DayAgenda();
console.log('📅 Giornata creata:', agenda.date);

// 2. Aggiungiamo 4 blocchi orari (nota: anche se li inseriamo fuori ordine, DayAgenda li ordina!)
const deepWork = agenda.addBlock({
  title: 'Deep Work: Studio OOP',
  startTime: '09:00',
  endTime: '11:00',
  category: TASK_CATEGORIES.FOCUS,
  status: TASK_STATUSES.DONE,
  isPriority: true,
});

const morningRoutine = agenda.addBlock({
  title: 'Corsa + Doccia',
  startTime: '07:00',
  endTime: '08:00',
  category: TASK_CATEGORIES.HEALTH,
  status: TASK_STATUSES.DONE,
  isPriority: true,
});

const callTeam = agenda.addBlock({
  title: 'Allineamento progetto',
  startTime: '14:00',
  endTime: '15:00',
  category: TASK_CATEGORIES.WORK,
  status: TASK_STATUSES.IN_PROGRESS,
  isPriority: true,
});

const adminTasks = agenda.addBlock({
  title: 'Rispondere email arretrate',
  startTime: '17:00',
  endTime: '17:45',
  category: TASK_CATEGORIES.ADMIN,
  status: TASK_STATUSES.SKIPPED,
});

// 3. Controlliamo l'ordine cronologico automatico
console.log('\n📋 Timeline ordinata automaticamente:');
console.table(
  agenda.blocks.map((b) => ({
    inizio: b.startTime,
    fine: b.endTime,
    durataMin: b.durationMinutes,
    titolo: b.title,
    stato: b.status,
    priorita: b.isPriority ? '⭐' : '',
  }))
);

// 4. Controlliamo le statistiche (la regola che hai scelto nello Step 0!)
console.log('\n📊 Statistiche giornata:', agenda.getStats());

// 5. Controlliamo che la protezione contro le sovrapposizioni funzioni davvero
console.log('\n🛡️ Test protezione sovrapposizione (09:30 - 10:30):');
try {
  agenda.addBlock({
    title: 'Blocco sovrapposto',
    startTime: '09:30',
    endTime: '10:30',
  });
} catch (errore) {
  console.warn('Errore catturato correttamente ->', errore.message);
}

// 6. Controlliamo il limite delle Top 3 Priorità
console.log('\n🛡️ Test limite Top 3 Priorità:');
try {
  agenda.togglePriority(adminTasks.id);
} catch (errore) {
  console.warn('Errore catturato correttamente ->', errore.message);
}

// Espone le classi e l'istanza `agenda` globalmente nella Console del browser,
// così puoi fare esperimenti interattivi digitando comandi direttamente lì!
window.TaskBlock = TaskBlock;
window.DayAgenda = DayAgenda;
window.TASK_STATUSES = TASK_STATUSES;
window.TASK_CATEGORIES = TASK_CATEGORIES;
window.agenda = agenda;

console.log(
  '\n%c👉 Ora prova tu nella Console! Esempi da digitare:',
  'color: #34d399; font-weight: bold;'
);
console.log('   agenda.getStats()');
console.log('   agenda.addBlock({ title: "Lettura serale", startTime: "21:30", endTime: "22:15" })');
console.log('   agenda.blocks[0].cycleStatus()');
