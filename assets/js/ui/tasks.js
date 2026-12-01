/**
 * Aba Prazos: formulário, filtros e eventos. (ui/tasks.js)
 */

import { C, VALID_VIEWS_TR, esc, S, taskStatus } from "../state.js";
import { syncSubjectGrades } from "../risk.js";
import { ymd, pd, addDays, planTasks } from "../calendar.js";
import { bindTablist } from "./tabs.js";
import { renderTasksList, renderTasksSubjects, renderCal } from "./task-views.js";
import { $ } from "./common.js";
import { commit } from "../actions.js";

// ---------- ABA: PRAZOS (TAREFAS, PROVAS, NOTAS E CALENDÁRIO) ----------
let calMonth = new Date();
calMonth.setDate(1);
let editingTaskId = null;

function resetTaskForm() {
    editingTaskId = null;
    const wrap = $("trFormWrap");
    if (wrap) wrap.style.display = "none";
    if ($("trFormLegend")) $("trFormLegend").textContent = "Adicionar nova atividade";
    if ($("trTitle")) $("trTitle").value = "";
    if ($("trGot")) $("trGot").value = "";
    if ($("trStatus")) $("trStatus").value = "pendente";
    if ($("trType")) $("trType").value = "trabalho";
    if ($("trPts")) $("trPts").value = "";
    if ($("trEff")) $("trEff").value = "";
    if ($("trAdd")) $("trAdd").textContent = "Salvar";
}

function openEditTaskModal(t) {
    editingTaskId = t.id;
    const wrap = $("trFormWrap");
    if (!wrap) return;
    wrap.style.display = "block";
    if ($("trFormLegend")) $("trFormLegend").textContent = "Editar atividade — " + t.title;
    if ($("trSubj")) $("trSubj").value = t.subj;
    if ($("trType")) $("trType").value = t.type;
    if ($("trStatus")) $("trStatus").value = taskStatus(t);
    if ($("trTitle")) $("trTitle").value = t.title;
    if ($("trDue")) $("trDue").value = t.due || "";
    if ($("trPts")) $("trPts").value = t.pts;
    if ($("trGot")) $("trGot").value = t.got != null ? t.got : "";
    if ($("trEff")) $("trEff").value = t.eff;
    if ($("trAdd")) $("trAdd").textContent = "Atualizar Atividade";
    wrap.scrollIntoView({ behavior: "smooth", block: "center" });
    if ($("trTitle")) $("trTitle").focus();
}

window.openNewTaskModal = function (subjId) {
    if (window.showTab) window.showTab("t-tr");
    resetTaskForm();
    const wrap = $("trFormWrap");
    if (wrap) wrap.style.display = "block";
    if (subjId && $("trSubj")) $("trSubj").value = subjId;
    if (wrap) wrap.scrollIntoView({ behavior: "smooth", block: "center" });
    if ($("trTitle")) $("trTitle").focus();
};

window.openTasksForSubject = function (subjId) {
    if (window.showTab) window.showTab("t-tr");
    S.trFilterSubj = subjId;
    S.trView = "subjects";
    commit();
    setTimeout(() => {
        const card = $("subj-card-" + subjId);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
};

export function renderTasks() {
    syncSubjectGrades();
    const cur = S.current || [];
    const today = pd(ymd(new Date()));

    const selForm = $("trSubj");
    if (selForm) {
        const prev = selForm.value;
        selForm.innerHTML =
            cur.map(r => `<option value="${esc(r.id)}">${esc(C[r.id].name)}</option>`).join("") ||
            `<option value="">(adicione matérias em "Cursando agora")</option>`;
        if (prev && cur.some(r => r.id === prev)) selForm.value = prev;
    }

    const selFilter = $("trFilterSubj");
    if (selFilter) {
        const prevF = S.trFilterSubj || "";
        selFilter.innerHTML =
            `<option value="">Todas as matérias (${esc(cur.length)})</option>` +
            cur.map(r =>
                `<option value="${esc(r.id)}"${r.id === prevF ? " selected" : ""}>${esc(C[r.id].name)}</option>`
            ).join("");
    }

    if ($("trFilterType")) $("trFilterType").value = S.trFilterType || "";
    if ($("trFilterStatus")) $("trFilterStatus").value = S.trFilterStatus || "unresolved";
    if ($("trSort")) $("trSort").value = S.trSort || "prio";

    if ($("trDue") && !$("trDue").value) $("trDue").value = ymd(addDays(today, 7));
    if ($("trCap")) {
        $("trCap").value = S.cap;
        if ($("capV")) $("capV").textContent = S.cap + " h";
    }
    if ($("trWk")) $("trWk").checked = S.weekend;

    const plan = planTasks();
    const activeView = S.trView || "list";

    document.querySelectorAll(".tr-v-btn").forEach(b => {
        const act = b.dataset.v === activeView;
        b.classList.toggle("act", act);
        b.setAttribute("aria-selected", act ? "true" : "false");
        b.setAttribute("tabindex", act ? "0" : "-1");
    });

    const setPane = (id, show) => {
        const el = $(id);
        if (!el) return;
        el.style.display = show ? "" : "none";
        el.hidden = !show;
        el.setAttribute("aria-hidden", show ? "false" : "true");
    };
    setPane("trPaneList", activeView === "list");
    setPane("trPaneSubjects", activeView === "subjects");
    setPane("trPaneCal", activeView === "cal");

    renderTasksList(plan, today);
    renderTasksSubjects();
    renderCal(plan, calMonth);
}

/** Liga os eventos da aba Prazos e do calendário. */
export function initTaskEvents() {
    // Eventos da aba Prazos / Calendário
    $("calPrev").onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderTasks(); };
    $("calNext").onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderTasks(); };
    $("calToday").onclick = () => { calMonth = new Date(); calMonth.setDate(1); renderTasks(); };
    $("trCap").oninput = e => { S.cap = +e.target.value; commit(); };
    $("trWk").onchange = e => { S.weekend = e.target.checked; commit(); };

    $("btnToggleForm").onclick = () => {
        const wrap = $("trFormWrap");
        if (!wrap) return;
        if (wrap.style.display === "none" || !wrap.style.display) {
            resetTaskForm();
            wrap.style.display = "block";
            $("trTitle").focus();
        } else {
            resetTaskForm();
        }
    };

    $("btnCloseForm").onclick = resetTaskForm;
    $("trCancel").onclick = resetTaskForm;

    const trViewBtns = [...document.querySelectorAll(".tr-v-btn")];
    bindTablist($("trViewSw"), trViewBtns, b => b.dataset.v, (v, focusBtn) => {
        S.trView = VALID_VIEWS_TR.includes(v) ? v : "list";
        commit();
        if (focusBtn) {
            const active = trViewBtns.find(b => b.dataset.v === S.trView);
            if (active && typeof active.focus === "function") active.focus();
        }
    });

    if ($("trFilterSubj")) $("trFilterSubj").onchange = e => { S.trFilterSubj = e.target.value; commit(); };
    if ($("trFilterType")) $("trFilterType").onchange = e => { S.trFilterType = e.target.value; commit(); };
    if ($("trFilterStatus")) $("trFilterStatus").onchange = e => { S.trFilterStatus = e.target.value; commit(); };
    if ($("trSort")) $("trSort").onchange = e => { S.trSort = e.target.value; commit(); };

    $("trAdd").onclick = () => {
        const subj = $("trSubj").value;
        const title = $("trTitle").value.trim();
        const due = $("trDue").value;
        const type = $("trType").value;
        const statusVal = $("trStatus").value;
        if (!subj || !title || !due) return alert("Preencha todos os campos.");

        const pts = Math.max(0, parseFloat($("trPts").value) || 0);
        const gotVal = $("trGot").value.trim();
        let status = statusVal;
        let got = null;
        if (gotVal !== "") {
            got = Math.max(0, parseFloat(gotVal) || 0);
            status = "avaliada";
        } else if (status === "avaliada") {
            status = "avaliando";
        }
        const eff = Math.max(0.5, parseFloat($("trEff").value) || 1);
        const done = status === "avaliando" || status === "avaliada";

        if (editingTaskId) {
            const t = (S.tasks || []).find(x => x.id === editingTaskId);
            if (t) {
                t.subj = subj;
                t.type = type;
                t.status = status;
                t.title = title;
                t.due = due;
                t.pts = pts;
                t.got = got;
                t.eff = eff;
                t.done = done;
            }
        } else {
            S.tasks.push({
                id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                subj,
                type: $("trType").value,
                status,
                title,
                due,
                pts,
                got,
                eff,
                done
            });
        }

        resetTaskForm();
        commit();
    };

    const handleTaskEvents = e => {
        const act = e.target.dataset.act;
        if (!act) return;

        if (e.type === "click") {
            if (act === "filter-subj") {
                S.trFilterSubj = e.target.dataset.subj;
                commit();
                return;
            }
            if (act === "new-for-subj") {
                window.openNewTaskModal(e.target.dataset.subj);
                return;
            }
            const elem = e.target.closest("[data-id]");
            if (!elem) return;
            const id = elem.dataset.id;
            const t = (S.tasks || []).find(x => x.id === id);
            if (!t) return;

            if (act === "rm") {
                S.tasks = S.tasks.filter(x => x.id !== id);
                commit();
            } else if (act === "edit") {
                openEditTaskModal(t);
            }
            return;
        }

        if (e.type === "change") {
            const elem = e.target.closest("[data-id]");
            if (!elem) return;
            const id = elem.dataset.id;
            const t = (S.tasks || []).find(x => x.id === id);
            if (!t) return;

            if (act === "set-status") {
                const newStatus = e.target.value;
                t.status = newStatus;
                if (newStatus === "pendente") {
                    t.done = false;
                    t.got = null;
                } else if (newStatus === "avaliando") {
                    t.done = true;
                    t.got = null;
                } else if (newStatus === "avaliada") {
                    t.done = true;
                }
                commit();
            } else if (act === "set-got") {
                const v = e.target.value.trim();
                if (v === "") {
                    t.got = null;
                    if (t.status === "avaliada") t.status = "avaliando";
                } else {
                    t.got = Math.max(0, parseFloat(v) || 0);
                    t.status = "avaliada";
                    t.done = true;
                }
                commit();
            } else if (act === "set-pts") {
                t.pts = Math.max(0, parseFloat(e.target.value) || 0);
                commit();
            } else if (act === "set-eff") {
                t.eff = Math.max(0.5, parseFloat(e.target.value) || 0.5);
                commit();
            }
        }
    };

    const tblList = $("tblTrList");
    if (tblList) {
        tblList.onchange = handleTaskEvents;
        tblList.onclick = handleTaskEvents;
    }

    const subjCards = $("trSubjectsCards");
    if (subjCards) {
        subjCards.onchange = handleTaskEvents;
        subjCards.onclick = handleTaskEvents;
    }
}
