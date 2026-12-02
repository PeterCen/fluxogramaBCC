/**
 * Ponto de Entrada Principal da Aplicação (script.js)
 *
 * Orquestra e reexporta os módulos de domínio e interface:
 * - courses.js    : Carregamento e validação dos JSONs de cursos (assets/data/courses/*.json)
 * - state.js      : Grafo curricular, estado global (S), escape HTML (esc), sanitização e persistência
 * - actions.js    : Ações que alteram o estado S e commit() (salvar e redesenhar)
 * - risk.js       : Cálculo de risco (faltas + nota + IFA), prioridade, sincronização de notas e Anexo III
 * - planner.js    : Planejador guloso por caminho crítico e simulação Monte Carlo (1000 rodadas)
 * - calendar.js   : Importância, urgência, prioridade e planejador diário de estudo no calendário
 * - ui.js         : Abas WAI-ARIA, renderização do fluxograma/fallback, tabelas e eventos da interface
 * - equivalence.js: Matriz oficial de equivalência curricular entre PPC 2018 e 2022/2023
 * - enrollment-core.js : Algoritmos e estado da decisão de inscrição/matrícula
 * - enrollment-ui.js   : Interface e eventos da aba Inscrição
 */

export * from "./state.js";
export * from "./actions.js";
export * from "./risk.js";
export * from "./planner.js";
export * from "./calendar.js";
export * from "./ui.js";
export * from "./equivalence.js";
export * from "./enrollment-core.js";
export * from "./enrollment-ui.js";

import {
    initMainTabs,
    initEvents,
    build,
    update,
    registerEquivalenceRenderer,
    registerEnrollmentRenderer
} from "./ui.js";
import { initEquivalenceUI, renderEquivalence } from "./equivalence.js";
import { registerRenderer, commit } from "./actions.js";
import { initEnrollmentUI, renderEnrollment } from "./enrollment-ui.js";

registerRenderer(update);
registerEquivalenceRenderer(renderEquivalence);
registerEnrollmentRenderer(renderEnrollment);
initMainTabs();
initEvents();
initEquivalenceUI();
initEnrollmentUI();
build();
commit();
