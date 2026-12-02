/**
 * Aba Prazos: visões de lista, por matéria e calendário. (ui/task-views.js)
 */

import { C, VALID_TASK_TYPES, TYPE_ICON, TYPE_LABEL, esc, S, taskStatus } from "../state.js";
import { ymd, pd, addDays, dayDiff, dfmt, subjTotals, prioOf, prioLbl } from "../calendar.js";
import { fmt, $ } from "./common.js";

export function renderTasksList(plan, today) {
    const T = S.tasks || [];
    const fSubj = S.trFilterSubj || "";
    const fType = S.trFilterType || "";
    const fStatus = S.trFilterStatus || "unresolved";
    const sort = S.trSort || "prio";

    const filtered = T.filter(t => {
        const st = taskStatus(t);
        if (fSubj && t.subj !== fSubj) return false;
        if (fType && t.type !== fType) return false;
        if (fStatus === "unresolved" && st === "avaliada") return false;
        if (fStatus === "pendente" && st !== "pendente") return false;
        if (fStatus === "avaliando" && st !== "avaliando") return false;
        if (fStatus === "avaliada" && st !== "avaliada") return false;
        return true;
    });

    filtered.sort((a, b) => {
        if (sort === "due") return (a.due || "9999").localeCompare(b.due || "9999");
        if (sort === "subj") return (C[a.subj]?.name || "").localeCompare(C[b.subj]?.name || "", "pt-BR");
        if (sort === "pts") return b.pts - a.pts;
        return prioOf(b, today, b.eff) - prioOf(a, today, a.eff);
    });

    const body = $("trListBody");
    if (!body) return;

    if (filtered.length === 0) {
        body.innerHTML = "";
        if ($("trListEmpty")) $("trListEmpty").style.display = "";
        return;
    }
    if ($("trListEmpty")) $("trListEmpty").style.display = "none";

    body.innerHTML = filtered.map(t => {
        const st = taskStatus(t);
        const p = plan[t.id];
        const pr = prioOf(t, today, t.eff);
        const [lb, cl] = prioLbl(pr);
        const d = t.due ? dayDiff(today, pd(t.due)) : null;

        let dueBadge;
        if (st === "avaliada") {
            dueBadge = `<span class="due-badge tag g">Nota lançada ✓</span>`;
        } else if (st === "avaliando") {
            dueBadge = `<span class="due-badge status-eval">🔍 Em avaliação</span>`;
        } else if (d === null) {
            dueBadge = `<span class="due-badge note">Sem data</span>`;
        } else if (d < 0) {
            dueBadge = `<span class="due-badge tag r">Atrasada ${esc(-d)}d</span>`;
        } else if (d === 0) {
            dueBadge = `<span class="due-badge tag r">Hoje! ⚡</span>`;
        } else if (d === 1) {
            dueBadge = `<span class="due-badge tag y">Amanhã</span>`;
        } else if (d <= 3) {
            dueBadge = `<span class="due-badge tag y">Em ${esc(d)} dias</span>`;
        } else {
            dueBadge = `<span class="due-badge tag b">Em ${esc(d)} dias</span>`;
        }

        const startPlan = p && p.start && st === "pendente" ? dfmt(p.start) : null;
        const safeType = VALID_TASK_TYPES.includes(t.type) ? t.type : "outro";
        const typeClass = safeType.toLowerCase();
        const rowCls = st === "avaliada" ? "fin" : st === "avaliando" ? "is-evaluating" : "";
        const weightPct = Math.round((t.pts / subjTotals(t.subj).total) * 100);
        const gotPlaceholder = st === "avaliando" ? "aguardando" : "—";
        const gotTitle = st === "avaliando"
            ? "Aguardando professor corrigir (digite para lançar nota)"
            : "Nota obtida";

        return (
            `<tr data-id="${esc(t.id)}" class="${esc(rowCls)}">` +
            `</select>` +
            `</td>` +
            `<td>` +
            `<div class="tr-task-title-cell">` +
            `<span class="tag-type tag-${esc(typeClass)}">${esc(TYPE_ICON[safeType] || "📌")} ${esc(TYPE_LABEL[safeType] || "Outro")}</span>` +
            `<b class="tr-title-text" data-act="edit" title="Clique para editar">${esc(t.title)}</b>` +
            `</div>` +
            `</td>` +
            `<td>` +
            `<button type="button" class="tr-subj-tag" data-act="filter-subj" data-subj="${esc(t.subj)}" title="Filtrar por esta matéria">` +
            `${esc(C[t.subj]?.name || t.subj)}` +
            `</button>` +
            `</td>` +
            `<td>` +
            `<div class="tr-due-cell"><span>${esc(dfmt(t.due))}</span>${dueBadge}</div>` +
            `${startPlan ? `<div class="note">Ideal começar: ${esc(startPlan)}</div>` : ""}` +
            `</td>` +

            `<td>` +
            `<span class="tag ${esc(cl)}" style="padding:2px 8px;border-radius:6px;font-weight:600">${esc(lb)} · ${esc(Math.round(pr))}</span>` +
            `<div class="note">${esc(fmt(t.pts))} pts (${esc(weightPct)}% da matéria)</div>` +
            `</td>` +

            //coluna de Esforço
            `<td>` +
            `<div class="tr-eff-cell">` +
            `<input type="number" min="0.5" step="0.5" class="tr-in-eff" data-act="set-eff" value="${esc(t.eff)}"> h` +
            `</div>` +
            `</td>` +

            `<td>` +
            `<div class="tr-grade-edit">` +
            `<input type="number" min="0" max="10" step="0.1" class="tr-in-got" data-act="set-got" ` +
            `value="${esc(t.got != null ? t.got : "")}" placeholder="${esc(gotPlaceholder)}" title="${esc(gotTitle)}">` +
            `<span class="note">/ <input type="number" min="0" step="0.5" class="tr-in-pts" data-act="set-pts" ` +
            `value="${esc(t.pts)}" title="Pontos que vale"> pts</span>` +
            `</div>` +
            `${st === "avaliando" ? `<div class="note" style="color:#f59e0b">⏳ Aguardando nota</div>` : ""}` +
            `${st === "avaliada" && t.got != null ? `<div class="note" style="color:var(--ok)">✓ Nota lançada</div>` : ""}` +
            `</td>` +
            
            
            
            // coluna de Status
            `<td style="text-align:center">` +
            `<select class="tag-status status-${esc(st)}" data-act="set-status" title="Alterar status da avaliação">` +
            `<option value="pendente"${st === "pendente" ? " selected" : ""}>⏳ A Fazer</option>` +
            `<option value="avaliando"${st === "avaliando" ? " selected" : ""}>🔍 Avaliando</option>` +
            `<option value="avaliada"${st === "avaliada" ? " selected" : ""}>✅ Avaliada</option>` +
            `</td>` +
            
            //campo de ação
            `<td style="text-align:center"><button class="x" data-act="rm" title="Excluir avaliação">✕</button></td>` +
            `</tr>`
        );
    }).join("");
}

export function renderTasksSubjects() {
    const cur = S.current || [];
    const container = $("trSubjectsCards");
    if (!container) return;

    const fSubj = S.trFilterSubj || "";
    const subjectsToShow = fSubj ? cur.filter(r => r.id === fSubj) : cur;

    if (subjectsToShow.length === 0) {
        container.innerHTML = "";
        if ($("trSubjEmpty")) $("trSubjEmpty").style.display = "";
        return;
    }
    if ($("trSubjEmpty")) $("trSubjEmpty").style.display = "none";

    container.innerHTML = subjectsToShow.map(r => {
        const id = r.id;
        const ts = (S.tasks || []).filter(t => t.subj === id);
        const gradedTasks = ts.filter(t => taskStatus(t) === "avaliada" && t.got != null && t.got !== "");
        const evaluatingTasks = ts.filter(t => taskStatus(t) === "avaliando");
        const pendingTasks = ts.filter(t => taskStatus(t) === "pendente");

        const nota = r.nota;
        const pts = r.pts;
        const maxPossivel = Math.round((nota + pts) * 10) / 10;

        let statusTag;
        let gradeColorClass;
        if (nota >= 6.0) {
            statusTag = `<span class="tag g" style="font-weight:600">🎉 Aprovado por nota! (≥ 6.0)</span>`;
            gradeColorClass = "pass";
        } else if (maxPossivel >= 6.0) {
            const need = Math.round((6.0 - nota) * 10) / 10;
            statusTag = `<span class="tag y" style="font-weight:600">Falta ${esc(fmt(need))} pts para média 6.0</span>`;
            gradeColorClass = "warn";
        } else {
            statusTag = `<span class="tag r" style="font-weight:600">⚠️ Risco: máx. ${esc(fmt(maxPossivel))} (abaixo de 6.0)</span>`;
            gradeColorClass = "crit";
        }

        const pctObt = Math.min(100, Math.max(0, nota * 10));
        const pctPend = Math.min(100 - pctObt, Math.max(0, pts * 10));

        const sortedTs = ts.slice().sort((a, b) => (a.due || "").localeCompare(b.due || ""));
        const tasksHtml = sortedTs.length
            ? sortedTs.map(t => {
                const st = taskStatus(t);
                const safeType = VALID_TASK_TYPES.includes(t.type) ? t.type : "outro";
                return (
                    `<div class="tr-subj-task-item status-${esc(st)}" data-id="${esc(t.id)}">` +
                    `<select class="mini-status-sel status-${esc(st)}" data-act="set-status" title="Alterar status da avaliação">` +
                    `<option value="pendente"${st === "pendente" ? " selected" : ""}>⏳ A Fazer</option>` +
                    `<option value="avaliando"${st === "avaliando" ? " selected" : ""}>🔍 Avaliando</option>` +
                    `<option value="avaliada"${st === "avaliada" ? " selected" : ""}>✅ Avaliada</option>` +
                    `</select>` +
                    `<span class="task-type-icon">${esc(TYPE_ICON[safeType] || "📌")}</span>` +
                    `<span class="task-item-title" title="${esc(t.title)}">${esc(t.title)}</span>` +
                    `<div class="tr-task-item-due note">${esc(dfmt(t.due))}</div>` +
                    `<div class="tr-task-item-grade">` +
                    `<input type="number" min="0" max="10" step="0.1" class="mini-grade-in" data-act="set-got" ` +
                    `value="${esc(t.got != null ? t.got : "")}" placeholder="${st === "avaliando" ? "aguardando" : "—"}" title="Nota obtida">` +
                    `<span class="pts-max">/ ${esc(fmt(t.pts))} pts</span>` +
                    `</div>` +
                    `<button class="x btn-xs" data-act="rm" title="Excluir">✕</button>` +
                    `</div>`
                );
            }).join("")
            : `<div class="note" style="padding:10px 0;text-align:center">Nenhuma avaliação cadastrada para esta matéria.</div>`;

        const evalMeta = evaluatingTasks.length
            ? ` · <b style="color:#f59e0b">${esc(evaluatingTasks.length)} avaliando</b>`
            : "";

        return (
            `<div class="tr-subj-card" id="subj-card-${esc(id)}">` +
            `<div class="tr-subj-header">` +
            `<div>` +
            `<h4 class="tr-subj-title">${esc(C[id].name)}</h4>` +
            `<div class="tr-subj-code">${esc(id)} · ${esc(C[id].aulas * 19)}h totais</div>` +
            `</div>` +
            `<div class="tr-subj-grade-badge">` +
            `<span class="grade-val ${esc(gradeColorClass)}">${esc(fmt(nota))}</span>` +
            `<span class="grade-max">/ 10.0</span>` +
            `</div>` +
            `</div>` +
            `<div class="tr-subj-meta-row">` +
            `${statusTag}` +
            `<span class="note">${esc(gradedTasks.length)} avaliada(s)${evalMeta} · ${esc(pendingTasks.length)} a fazer</span>` +
            `</div>` +
            `<div class="tr-grade-bar-wrap">` +
            `<div class="tr-grade-bar">` +
            `<div class="bar-obtained" style="width:${esc(pctObt)}%" title="Nota obtida: ${esc(fmt(nota))}"></div>` +
            `<div class="bar-pending" style="width:${esc(pctPend)}%" title="Pontos a receber: ${esc(fmt(pts))}"></div>` +
            `</div>` +
            `<div class="tr-grade-marker" style="left:60%" title="Meta IFSP: 6.0"><span class="marker-label">6.0</span></div>` +
            `</div>` +
            `<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--mut);margin-top:-6px">` +
            `<span>0.0</span>` +
            `<span>${esc(fmt(nota))} obtidos + ${esc(fmt(pts))} em disputa = máx. ${esc(fmt(maxPossivel))}</span>` +
            `<span>10.0</span>` +
            `</div>` +
            `<div class="tr-subj-tasks-header"><b>Avaliações cadastradas</b></div>` +
            `<div class="tr-subj-tasks">${tasksHtml}</div>` +
            `<div class="tr-subj-footer">` +
            `<button type="button" class="btn-sm pri" data-act="new-for-subj" data-subj="${esc(id)}">+ Adicionar avaliação</button>` +
            `</div>` +
            `</div>`
        );
    }).join("");
}

export function renderCal(plan, calMonth) {
    const y = calMonth.getFullYear();
    const m = calMonth.getMonth();
    const todayS = ymd(new Date());
    $("calTitle").textContent = calMonth.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

    const first = new Date(y, m, 1);
    const start = addDays(first, -first.getDay());
    const ev = {};
    const fSubj = S.trFilterSubj || "";
    const fType = S.trFilterType || "";

    (S.tasks || []).forEach(t => {
        if (t.due) {
            if (fSubj && t.subj !== fSubj) return;
            if (fType && t.type !== fType) return;
            (ev[t.due] = ev[t.due] || []).push({ k: "due", t });
        }
    });

    Object.values(plan).forEach(p => {
        if (fSubj && p.t.subj !== fSubj) return;
        if (fType && p.t.type !== fType) return;
        Object.entries(p.plan).forEach(([d, h]) => {
            (ev[d] = ev[d] || []).push({ k: "work", t: p.t, h, p });
        });
    });

    let h = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
        .map(d => `<div class="ch">${esc(d)}</div>`)
        .join("");

    for (let i = 0; i < 42; i++) {
        const d = addDays(start, i);
        const s = ymd(d);
        const items = (ev[s] || []).sort((a, b) => (a.k === "due" ? 0 : 1) - (b.k === "due" ? 0 : 1));
        const dayClasses = "cd" + (d.getMonth() !== m ? " oth" : "") + (s === todayS ? " tdy" : "");

        h += `<div class="${esc(dayClasses)}"><span class="dn">${esc(d.getDate())}</span>` +
            items.map(e => {
                const st = taskStatus(e.t);
                if (e.k === "due") {
                    const cls = st === "avaliada"
                        ? "ev due ok"
                        : st === "avaliando"
                            ? "ev due status-eval"
                            : "ev due";
                    const label = st === "avaliando"
                        ? `🔍 ${esc(e.t.title)} (avaliando)`
                        : `${esc(TYPE_ICON[e.t.type] || "")} ${esc(e.t.title)}`;
                    return `<div class="${esc(cls)}" title="${esc(C[e.t.subj].name)} · vale ${esc(fmt(e.t.pts))} pts">${label}</div>`;
                }
                return `<div class="ev wk" title="${esc(C[e.t.subj].name)}">${esc(fmt(e.h))}h · ${esc(e.t.title)}</div>`;
            }).join("") +
            `</div>`;
    }
    $("cal").innerHTML = h;
}
