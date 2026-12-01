/**
 * Interface da aba "🎯 Inscrição" (enrollment-ui.js)
 *
 * Renderização das semanas de oferta e dos resultados, e ligação dos eventos.
 * Os algoritmos e as mudanças de estado ficam em enrollment-core.js.
 */

import {
    S,
    C,
    KEY,
    ORDER,
    DIAS,
    HORAS,
    esc,
    hasCourse,
    persist
} from "./state.js";
import { passedSet } from "./planner.js";
import { toast, confirma } from "./ui.js";
import { commit } from "./actions.js";
import {
    ENROLL_STATE,
    getEnrollWeeks,
    addEnrollWeek,
    deleteEnrollWeek,
    formatSlotLabel,
    calcCourseDecisionScore,
    buildOptimalSchedule,
    applyEnrollment,
    applyEnrollmentToSchedule,
    setEnrollSlot,
    clearEnrollOffers
} from "./enrollment-core.js";

const $ = id => document.getElementById(id);

/**
 * Renderiza os resultados da análise e otimização da grade recomendada.
 */
export function renderEnrollmentResults() {
    const resSec = $("enrollResultsSection");
    if (!resSec) return;

    if (!ENROLL_STATE.analysisRun) {
        resSec.style.display = "none";
        return;
    }

    resSec.style.display = "block";
    const decision = buildOptimalSchedule(null, ENROLL_STATE.slots, S.maxLoad || 9);
    const recMap = new Map(decision.recommended.map(r => [r.id, r]));
    const defMap = new Map(decision.deferred.map(d => [d.id, d]));
    const passed = passedSet();

    // 1. Renderiza KPIs da Decisão
    const kpisEl = $("enrollKpis");
    if (kpisEl) {
        const kpisHtml =
            `<div class="kpis" style="margin-bottom:14px">` +
                `<div class="kpi">` +
                    `<b style="color:var(--ok)">${esc(decision.metrics.recommendedCount)} / ${esc(decision.metrics.maxLoad)}</b>` +
                    `<small>Matérias Recomendadas</small>` +
                    `<div class="note" style="margin-top:2px">${esc(decision.metrics.totalAulas)} aulas · ${esc(decision.metrics.totalHoras)} h</div>` +
                `</div>` +
                `<div class="kpi">` +
                    `<b style="color:var(--av)">${esc(decision.metrics.avoidedDelays > 0 ? "+" + decision.metrics.avoidedDelays + " sem." : "No Prazo")}</b>` +
                    `<small>Atrasos Evitados</small>` +
                    `<div class="note" style="margin-top:2px">Priorização do caminho crítico</div>` +
                `</div>` +
                `<div class="kpi">` +
                    `<b style="color:${decision.metrics.conflictsCount > 0 ? "var(--warn)" : "var(--ok)"}">` +
                        `${esc(decision.metrics.conflictsCount)}` +
                    `</b>` +
                    `<small>Conflitos Analisados</small>` +
                    `<div class="note" style="margin-top:2px">${decision.metrics.conflictsCount > 0 ? "Choques resolvidos sem sobreposição" : "Nenhum choque de horário"}</div>` +
                `</div>` +
                `<div class="kpi">` +
                    `<b style="color:var(--acc)">${esc(decision.metrics.totalOfferedCount)}</b>` +
                    `<small>Matérias Cadastradas</small>` +
                    `<div class="note" style="margin-top:2px">Distribuídas nas turmas</div>` +
                `</div>` +
            `</div>`;
        kpisEl.innerHTML = kpisHtml;
    }

    // 2. Renderiza Conflitos e Justificativas
    const confWrap = $("enrollConflictsWrap");
    if (confWrap) {
        let tradeoffsHtml = "";
        if (decision.tradeoffs && decision.tradeoffs.length > 0) {
            tradeoffsHtml =
                `<div class="panel" style="margin-bottom:14px;padding:12px;background:var(--panel2,#1a2340);border-left:4px solid var(--av,#2563eb)">` +
                    `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">` +
                        `<h4 style="margin:0;color:var(--av,#2563eb)">🔄 Otimização de Quantidade de Matérias (Trocas 1 vs N)</h4>` +
                    `</div>` +
                    `<div class="note" style="margin-bottom:8px">` +
                        `O algoritmo priorizou a quantidade total de disciplinas: ao não alocar 1 matéria concorrente, foi possível incluir 2 ou mais disciplinas na grade.` +
                    `</div>` +
                    decision.tradeoffs.map(t =>
                        `<div style="margin-top:6px;padding:8px 12px;background:rgba(37,99,235,0.08);border-radius:6px">` +
                            `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">` +
                                `<b>Exclusão de ${esc(t.deferredId)} (${esc(t.deferredSem)}º sem):</b> ` +
                                `<span>Permitiu cursar ${esc(t.replacedBy.length)} matérias (${esc(t.replacedBy.join(", "))})</span> ` +
                                `<span class="tag g" style="font-weight:700;font-size:11px">+${esc(t.gainCount)} matéria líquida</span>` +
                            `</div>` +
                            `<div class="note" style="margin-top:4px;color:var(--txt)">` +
                                `${esc(t.explanation)}` +
                            `</div>` +
                        `</div>`
                    ).join("") +
                `</div>`;
        }

        if (decision.conflicts.length === 0) {
            confWrap.innerHTML =
                tradeoffsHtml +
                `<div class="note" style="padding:10px 14px;background:rgba(34,197,94,0.1);border-left:3px solid var(--ok);border-radius:6px;display:flex;align-items:center;gap:8px">` +
                    `<span style="font-size:16px">✅</span>` +
                    `<div><b>Grade 100% Livre de Choques:</b> Todas as disciplinas recomendadas possuem horários compatíveis na semana.</div>` +
                `</div>`;
        } else {
            const conflictCardsHtml = decision.conflicts.map(conf =>
                `<div class="panel" style="margin-top:8px;padding:12px;background:var(--panel2,#1a2340);border-left:4px solid var(--warn)">` +
                    `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">` +
                        `<div>` +
                            `<span class="tag y" style="font-weight:700">⚠️ Choque: ${esc(conf.slotLabel)}</span> ` +
                            `<b>${esc(conf.winner.id)}</b> vs <b>${esc(conf.loser.id)}</b>` +
                        `</div>` +
                        `<span class="tag g" style="font-weight:700">🏆 Escolha do Sistema: ${esc(conf.winner.id)}</span>` +
                    `</div>` +
                    `<div class="note" style="margin-top:8px;color:var(--txt);line-height:1.45">` +
                        `💡 <b>Motivo:</b> ${esc(conf.reason)} ` +
                        `(Score: <b>${esc(conf.winner.id)} = ${esc(conf.winner.score)} pts</b> vs <b>${esc(conf.loser.id)} = ${esc(conf.loser.score)} pts</b>).` +
                    `</div>` +
                `</div>`
            ).join("");

            confWrap.innerHTML =
                tradeoffsHtml +
                `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">` +
                    `<h4 style="margin:0;color:var(--warn)">⚠️ Conflitos de Horário Identificados e Resolvidos (${esc(decision.conflicts.length)})</h4>` +
                `</div>` +
                conflictCardsHtml;
        }
    }

    // 3. Renderiza Grade Semanal Sugerida (Sem Conflitos)
    const schedBody = $("enrollScheduleBody");
    const schedNote = $("enrollScheduleNote");
    if (schedNote) {
        schedNote.textContent = `${decision.recommended.length} disciplina(s) alocadas sem choque de horário`;
    }
    if (schedBody) {
        schedBody.innerHTML = HORAS.map((h, i) =>
            `<tr><th>${esc(h)}</th>` +
            DIAS.map((_d, j) => {
                const slotKey = `${i}-${j}`;
                const cid = decision.weeklyGrid[slotKey];
                if (cid && C[cid]) {
                    const c = C[cid];
                    return (
                        `<td style="background:rgba(37,99,235,0.15);border:1px solid var(--av)">` +
                            `<div style="font-weight:700;color:var(--av)">${esc(cid)}</div>` +
                            `<div style="font-size:11px;color:var(--txt)">${esc(c.name)}</div>` +
                        `</td>`
                    );
                }
                return `<td style="opacity:0.4;text-align:center;color:var(--mut)">—</td>`;
            }).join("") +
            `</tr>`
        ).join("");
    }

    // 4. Renderiza Tabela Detalhada com Filtros e Busca
    const tableBody = $("enrollTableBody");
    if (tableBody) {
        const q = ENROLL_STATE.search.trim().toLowerCase();
        const fStatus = ENROLL_STATE.filterStatus;
        const allOfferedMap = decision.effectiveSlotsMap || {};
        const allCids = Object.keys(allOfferedMap);

        const rowsHtml = allCids.map(cid => {
            const c = C[cid];
            if (!c) return "";
            const isPassed = passed.has(cid);
            const missingPre = c.pre.filter(p => !passed.has(p));
            const isEligible = !isPassed && missingPre.length === 0;

            const isRec = recMap.has(cid);
            const isDef = defMap.has(cid);
            const defItem = defMap.get(cid);

            if (q) {
                const match = cid.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
                if (!match) return "";
            }

            if (fStatus === "recommended" && !isRec) return "";
            if (fStatus === "conflict" && (!isDef || !defItem.deferReason.includes("Choque"))) return "";
            if (fStatus === "blocked" && (isPassed || isEligible)) return "";
            if (fStatus === "passed" && !isPassed) return "";

            const slots = allOfferedMap[cid] || [];
            const slotChipsHtml = slots.length > 0
                ? slots.map(s => `<span class="tag b" style="font-size:11px">${esc(formatSlotLabel(s))}</span>`).join(" ")
                : "<span class='note'>Nenhum slot</span>";

            let decisionBadgeHtml = "";
            if (isPassed) {
                decisionBadgeHtml = `<span class="tag g">✓ Já Concluída</span>`;
            } else if (!isEligible) {
                decisionBadgeHtml = `<span class="tag r">🔒 Bloqueada</span>`;
            } else if (isRec) {
                decisionBadgeHtml = `<span class="tag g" style="font-weight:700">🏆 Recomendada</span>`;
            } else if (isDef && defItem.deferReason.includes("Choque")) {
                decisionBadgeHtml = `<span class="tag y" title="${esc(defItem.deferReason)}">⚠️ Preterida (Choque)</span>`;
            } else if (isDef) {
                decisionBadgeHtml = `<span class="tag b" title="${esc(defItem.deferReason)}">⏸️ Carga Máxima</span>`;
            } else {
                decisionBadgeHtml = `<span class="tag b">Disponível</span>`;
            }

            let analysisHtml = "";
            if (isPassed) {
                analysisHtml = `<span class="note">Disciplina concluída com aprovação no histórico escolar (dispensada).</span>`;
            } else if (!isEligible) {
                analysisHtml = `<span style="color:var(--warn)">Requisitos pendentes: <b>${esc(missingPre.join(", "))}</b></span>`;
            } else {
                const scoreObj = recMap.get(cid) || defMap.get(cid) || calcCourseDecisionScore(cid, passed);
                const delayTag = scoreObj.deltaTerms > 0
                    ? `<span class="tag r" style="font-size:11px">Atraso: +${esc(scoreObj.deltaTerms)} sem.</span> `
                    : "";
                const depthTag = `<span class="tag b" style="font-size:11px">Prof. ${esc(scoreObj.depthVal)}</span> `;
                const unlockTag = scoreObj.directUnlocks.length > 0
                    ? `<span class="tag g" style="font-size:11px">Destrava ${esc(scoreObj.directUnlocks.length)}</span> `
                    : "";
                const scoreTag = `<b style="color:var(--txt)">Score: ${esc(scoreObj.score)}</b>`;
                analysisHtml = `<div>${delayTag}${depthTag}${unlockTag}${scoreTag}</div>`;
                if (isDef && defItem.deferReason) {
                    analysisHtml += `<div class="note" style="margin-top:3px;color:var(--warn)">${esc(defItem.deferReason)}</div>`;
                }
            }

            const rowClass = isPassed ? "style='opacity:0.6;background:rgba(255,255,255,0.02)'" : "";

            return (
                `<tr ${rowClass}>` +
                    `<td><b>${esc(cid)}</b></td>` +
                    `<td>` +
                        `<div style="${isPassed ? "text-decoration:line-through" : ""}">${esc(c.name)}</div>` +
                    `</td>` +
                    `<td>${esc(c.sem)}º sem · ${esc(c.aulas)} a</td>` +
                    `<td>` +
                        `<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">` +
                            `${slotChipsHtml}` +
                        `</div>` +
                    `</td>` +
                    `<td>${analysisHtml}</td>` +
                    `<td>${decisionBadgeHtml}</td>` +
                `</tr>`
            );
        }).join("");

        tableBody.innerHTML = rowsHtml;
    }
}

/**
 * Renderiza todo o conteúdo da aba "🎯 Inscrição".
 * As semanas dinâmicas permanecem abertas e empilhadas verticalmente.
 */
export function renderEnrollment() {
    const panel = $("t-enroll");
    if (!panel) return;

    const weeks = getEnrollWeeks();
    if (!S.enrollOffers) S.enrollOffers = {};

    weeks.forEach(w => {
        if (!S.enrollOffers[w]) S.enrollOffers[w] = {};
    });

    const passed = passedSet();

    if (ENROLL_STATE.lastCurKey !== KEY) {
        ENROLL_STATE.lastCurKey = KEY;
        ENROLL_STATE.analysisRun = false;
    }

    // 1. Atualiza Tag do Contador de Semanas
    const countTag = $("enrollWeeksCountTag");
    if (countTag) {
        countTag.textContent = `${weeks.length} Semana(s)`;
    }

    // 2. Filtra matérias elegíveis: não concluídas e com TODOS os pré-requisitos cumpridos
    const eligibleCourses = ORDER.filter(id => {
        if (!C[id]) return false;
        if (passed.has(id)) return false;
        const pre = C[id].pre || [];
        return pre.every(p => passed.has(p));
    });

    const semsWithCourses = [...new Set(eligibleCourses.map(id => C[id].sem))].sort((a, b) => a - b);

    // 3. Renderiza as Semanas Empilhadas
    const container = $("enrollSemestersContainer");
    if (container) {
        container.innerHTML = weeks.map((weekId, idx) => {
            const curWeekOffers = S.enrollOffers[weekId] || {};
            const semCount = Object.keys(curWeekOffers).length;

            const rowsHtml = HORAS.map((h, i) =>
                `<tr><th>${esc(h)}</th>` +
                DIAS.map((_d, j) => {
                    const slotKey = `${i}-${j}`;
                    let selId = curWeekOffers[slotKey] || "";
                    if (selId && (!hasCourse(selId) || passed.has(selId) || !(C[selId].pre || []).every(p => passed.has(p)))) {
                        delete curWeekOffers[slotKey];
                        selId = "";
                    }

                    const optSemHtml = semsWithCourses.map(s => {
                        const label = (s === 9 || s === 10)
                            ? "Disciplinas Eletivas / Optativas"
                            : `${s}º Semestre`;
                        const courses = eligibleCourses.filter(id => C[id].sem === s);
                        return (
                            `<optgroup label="${esc(label)}">` +
                            courses.map(id => {
                                const isSel = id === selId;
                                return isSel
                                    ? `<option value="${esc(id)}" selected>${esc(id)} · ${esc(C[id].name)}</option>`
                                    : `<option value="${esc(id)}">${esc(id)} · ${esc(C[id].name)}</option>`;
                            }).join("") +
                            `</optgroup>`
                        );
                    }).join("");

                    return (
                        `<td>` +
                            `<select class="enroll-slot-select" data-week-id="${esc(weekId)}" data-slot="${esc(slotKey)}" style="width:100%;font-size:12px;padding:3px 4px;border-radius:4px;border:1px solid var(--border,#2b3758);background:var(--bg,#0b1020);color:var(--txt,#e2e8f0)">` +
                                `<option value="">— (Livre)</option>` +
                                `${optSemHtml}` +
                            `</select>` +
                        `</td>`
                    );
                }).join("") +
                `</tr>`
            ).join("");

            return (
                `<div class="panel" style="margin-top:0;background:var(--panel2,#1a2340);padding:14px;border:1px solid var(--border,#2b3758);border-radius:10px">` +
                    `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">` +
                        `<div style="display:flex;align-items:center;gap:10px">` +
                            `<span class="tag b" style="font-weight:700;font-size:13px;padding:4px 10px">Semana ${esc(idx + 1)}</span>` +
                        `</div>` +
                        `<div style="display:flex;align-items:center;gap:12px">` +
                            `<span class="note enroll-sem-count" data-week-id="${esc(weekId)}" style="color:var(--txt)">${esc(semCount)} horário(s) cadastrado(s)</span>` +
                            `<button type="button" class="btn-sm btn-ghost btn-del-week" data-week-id="${esc(weekId)}" title="Excluir Semana ${esc(idx + 1)}" style="color:var(--danger,#ef4444);border-color:rgba(239,68,68,0.3)">` +
                                `🗑️ Excluir Semana` +
                            `</button>` +
                        `</div>` +
                    `</div>` +
                    `<div class="tblwrap">` +
                        `<table class="st hor" style="min-width:1000px">` +
                            `<thead>` +
                                `<tr>` +
                                    `<th>Horas</th>` +
                                    `<th>Seg</th>` +
                                    `<th>Ter</th>` +
                                    `<th>Qua</th>` +
                                    `<th>Qui</th>` +
                                    `<th>Sex</th>` +
                                `</tr>` +
                            `</thead>` +
                            `<tbody>${rowsHtml}</tbody>` +
                        `</table>` +
                    `</div>` +
                `</div>`
            );
        }).join("");
    }

    // 4. Renderiza a seção de resultados se a análise já tiver sido solicitada
    renderEnrollmentResults();
}

// ---------- AÇÕES: ALTERAM O ESTADO (core) E DEPOIS SALVAM, REDESENHAM E AVISAM ----------
function handleAddWeek() {
    addEnrollWeek();
    persist();
    renderEnrollment();
    toast(`✓ Semana ${S.enrollWeeks.length} adicionada!`);
}

function handleDeleteWeek(weekId) {
    deleteEnrollWeek(weekId);
    persist();
    renderEnrollment();
    if (ENROLL_STATE.analysisRun) renderEnrollmentResults();
    toast("Semana excluída.");
}

function handleApply(decision) {
    const result = applyEnrollment(decision);
    if (!result) {
        toast("Nenhuma matéria recomendada para aplicar.");
        return;
    }
    commit();
    toast(`✓ Aplicado com sucesso: ${decision.recommended.length} matéria(s) em curso e ${result.slots} horário(s) organizados!`);
}

function handleApplySchedule(weeklyGrid) {
    const count = applyEnrollmentToSchedule(weeklyGrid);
    if (!count) {
        toast("Nenhuma grade gerada para aplicar aos Horários.");
        return;
    }
    commit();
    toast(`✓ ${count} horário(s) organizados na aba Horários!`);
}

/**
 * Inicializa os botões, listeners e eventos da aba "🎯 Inscrição".
 */
export function initEnrollmentUI() {
    const container = $("enrollSemestersContainer");
    if (container) {
        container.onchange = e => {
            const sel = e.target.closest("select.enroll-slot-select");
            if (sel && sel.dataset.weekId && sel.dataset.slot) {
                const wid = sel.dataset.weekId;
                const slotKey = sel.dataset.slot;
                const cid = sel.value;

                setEnrollSlot(wid, slotKey, cid);

                const countBadge = document.querySelector(`.enroll-sem-count[data-week-id="${esc(wid)}"]`);
                if (countBadge) {
                    const cnt = Object.keys(S.enrollOffers[wid]).length;
                    countBadge.textContent = `${cnt} horário(s) cadastrado(s)`;
                }

                persist();

                if (ENROLL_STATE.analysisRun) {
                    renderEnrollmentResults();
                }
            }
        };

        container.onclick = e => {
            const btnDel = e.target.closest("button.btn-del-week");
            if (btnDel && btnDel.dataset.weekId) {
                const wid = btnDel.dataset.weekId;
                confirma(btnDel, "Confirmar exclusão?", () => {
                    handleDeleteWeek(wid);
                });
            }
        };
    }

    const btnAdd = $("btnAddWeek");
    if (btnAdd) {
        btnAdd.onclick = () => {
            handleAddWeek();
        };
    }

    const btnClearOffers = $("btnClearOffers");
    if (btnClearOffers) {
        btnClearOffers.onclick = () => {
            confirma(btnClearOffers, "Tem certeza? Clique para limpar", () => {
                clearEnrollOffers();
                persist();
                renderEnrollment();
                toast("Todas as semanas de oferta foram limpas.");
            });
        };
    }

    const btnRun = $("btnRunAnalysis");
    if (btnRun) {
        btnRun.onclick = () => {
            ENROLL_STATE.analysisRun = true;
            renderEnrollmentResults();
            const resSec = $("enrollResultsSection");
            if (resSec) {
                resSec.style.display = "block";
                resSec.scrollIntoView({ behavior: "smooth", block: "start" });
            }
            toast("✓ Análise de inscrição e otimização concluídas!");
        };
    }

    const searchInput = $("enrollSearch");
    if (searchInput) {
        searchInput.oninput = e => {
            ENROLL_STATE.search = e.target.value || "";
            if (ENROLL_STATE.analysisRun) renderEnrollmentResults();
        };
    }

    const filterSel = $("enrollFilterStatus");
    if (filterSel) {
        filterSel.onchange = e => {
            ENROLL_STATE.filterStatus = e.target.value || "all";
            if (ENROLL_STATE.analysisRun) renderEnrollmentResults();
        };
    }

    const btnApply = $("btnApplyEnroll") || $("btnApplyEnrollCurrent");
    if (btnApply) {
        btnApply.onclick = () => {
            const decision = buildOptimalSchedule(null, ENROLL_STATE.slots, S.maxLoad || 9);
            confirma(btnApply, "Confirmar e aplicar?", () => {
                handleApply(decision);
            });
        };
    }

    const btnSched = $("btnApplyEnrollSchedule");
    if (btnSched) {
        btnSched.onclick = () => {
            const decision = buildOptimalSchedule(null, ENROLL_STATE.slots, S.maxLoad || 9);
            confirma(btnSched, "Preencher grade semanal?", () => {
                handleApplySchedule(decision.weeklyGrid);
            });
        };
    }
}
