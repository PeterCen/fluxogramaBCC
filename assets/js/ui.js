/**
 * Ponto de Entrada da Interface (ui.js)
 *
 * Reexporta a API pública da interface e orquestra update() e initEvents().
 * A implementação de cada aba fica em assets/js/ui/.
 */

import { CUR, C, OBR, EST, TCC_IDS, ELETIVAS, AC_REQ, esc, S, persist } from "./state.js";
import { risk, syncSubjectGrades, acTotal } from "./risk.js";
import { label, electivesPlanned, passedSet, simulate, monte } from "./planner.js";
import { renderFlow } from "./ui/flow.js";
import { initFlowControls } from "./ui/flow-panels.js";
import { renderCurrent, initCurrentEvents } from "./ui/current.js";
import { renderTasks, initTaskEvents } from "./ui/tasks.js";
import { renderHor, initScheduleEvents } from "./ui/schedule.js";
import { renderAC, initACEvents } from "./ui/ac.js";
import { syncSettingsControls, initSettingsEvents, initCourseEvents, initHelpEvents } from "./ui/settings.js";
import { initIOEvents } from "./ui/io.js";
import { $ } from "./ui/common.js";

export { toast, confirma } from "./ui/common.js";
export { bindTablist, initMainTabs } from "./ui/tabs.js";
export { build, hover, toggle, togglePlan, toggleCur, inspectCard } from "./ui/flow.js";
export { updateCourseInfo, renderCourseOptions } from "./ui/settings.js";

let renderEquivFn = null;
/** Registra o renderizador da aba de equivalência para ser invocado no ciclo de update(). */
export function registerEquivalenceRenderer(fn) {
    renderEquivFn = fn;
}

let renderEnrollFn = null;
/** Registra o renderizador da aba de decisão de inscrição para ser invocado no ciclo de update(). */
export function registerEnrollmentRenderer(fn) {
    renderEnrollFn = fn;
}

// ---------- ATUALIZAÇÃO GERAL (KPIs, TIMELINE E SUB-PAINÉIS) ----------
export function update() {
    syncSubjectGrades();
    const P = passedSet();
    const best = simulate(0, 0);
    const plan = +S.scen === 1 ? simulate(0, 1) : best;
    const when = {};
    plan.terms.forEach(t => t.taken.forEach(id => { when[id] = t.k; }));
    const chosen = electivesPlanned(P);
    renderFlow(P, when, chosen);

    // Cálculo dos KPIs do topo
    const obrEstDoneH = OBR.concat(EST).filter(i => P.has(i)).reduce((s, i) => s + C[i].h, 0);
    const eletDoneH = ELETIVAS.filter(i => P.has(i)).slice(0, CUR.eletNeed || 2).reduce((s, i) => s + C[i].h, 0);
    const tccDoneH = TCC_IDS.filter(i => P.has(i)).reduce((s, i) => s + C[i].h, 0);
    const acDoneH = S.acDone ? AC_REQ : Math.min(AC_REQ, acTotal());
    const doneH = obrEstDoneH + eletDoneH + tccDoneH + acDoneH;

    const totalH = CUR.totalH;
    const pct = Math.min(100.0, (doneH / totalH) * 100.0);
    const pend = OBR.filter(i => !P.has(i)).length;
    const min = best.n;
    const mc = monte(S.failRate / 100);
    const activeCurList = (S.current || []).filter(r => !P.has(r.id));
    const exp = activeCurList.reduce((s, r) => s + risk(r).p, 0);

    const fin = n => (n === Infinity ? "—" : label(n - 1));
    const f = n => (n === Infinity ? "∞" : n);
    const obrPassedCount = P.size ? [...P].filter(i => C[i].kind === "ob").length : 0;
    const pctStr = pct.toFixed(2).replace(".", ",");
    const doneHStr = doneH.toFixed(2).replace(".", ",");
    const expStr = exp.toFixed(1).replace(".", ",");

    const expKpiHtml = activeCurList.length
        ? `<div class="kpi">` +
        `<b class="${exp >= 3 ? "warn" : ""}">${esc(expStr)}</b>` +
        `<small>reprovações esperadas neste semestre (de ${esc(activeCurList.length)})</small>` +
        `</div>`
        : "";

    $("kpis").innerHTML =
        `<div class="kpi main"><b>${esc(f(min))} sem.</b><small>Mínimo restante · conclui em ${esc(fin(min))}</small></div>` +
        `<div class="kpi"><b>${esc(f(mc.med))} sem.</b><small>Provável (${esc(S.failRate)}% de falha) · ${esc(fin(mc.med))}</small></div>` +
        `<div class="kpi"><b class="${mc.p90 > 16 ? "warn" : ""}">${esc(f(mc.p90))} sem.</b><small>Pessimista (P90) · ${esc(fin(mc.p90))}</small></div>` +
        `<div class="kpi"><b>${esc(pctStr)}%</b><small>${esc(doneHStr)}h de ${esc(totalH)}h</small></div>` +
        `<div class="kpi"><b>${esc(pend)}</b><small>obrigatórias pendentes</small></div>` +
        `<div class="kpi"><b>${esc(obrPassedCount)}/${esc(OBR.length)}</b><small>obrigatórias aprovadas</small></div>` +
        expKpiHtml;

    $("bar").style.width = pct + "%";

    // Linha do tempo (#timeline)
    const T = $("timeline");
    T.innerHTML = "";
    plan.terms.forEach((t, i) => {
        const h = t.taken.reduce((s, id) => s + C[id].h, 0);
        const d = document.createElement("div");
        d.className = "term" + (i === plan.terms.length - 1 ? " last" : "");
        const listHtml = t.taken.length
            ? `<ul>${t.taken.map(id => `<li>${esc(C[id].name)}</li>`).join("")}</ul>`
            : `<div class="note">Nenhuma disciplina disponível neste semestre (espera pela oferta).</div>`;
        d.innerHTML =
            `<h4>${esc(i + 1)}º período · ${esc(label(t.k))}<span>${esc(t.taken.length)} disc. · ${esc(h.toFixed(0))}h</span></h4>` +
            listHtml;
        T.appendChild(d);
    });

    if (plan.n === Infinity) {
        T.innerHTML = "<div class='note warn'>Não foi possível montar o plano (verifique o limite de disciplinas/oferta).</div>";
    } else if (!plan.terms.length) {
        T.innerHTML = "<div class='note'>🎉 Todas as disciplinas obrigatórias, eletivas e o TCC estão marcados como concluídos. Falta apenas confirmar as atividades complementares se não marcou.</div>";
    }

    syncSettingsControls();

    renderCurrent();
    renderTasks();
    renderHor();
    renderAC();
    if (renderEquivFn) renderEquivFn();
    if (renderEnrollFn) renderEnrollFn();
    persist();
}

// ---------- INICIALIZAÇÃO DE EVENTOS E CONTROLES DA INTERFACE ----------
export function initEvents() {
    initSettingsEvents();
    initIOEvents();
    initCurrentEvents();
    initScheduleEvents();
    initACEvents();
    initCourseEvents();
    initTaskEvents();
    initFlowControls();
    initHelpEvents();
}
