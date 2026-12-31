/**
 * Aba Prazos: formulário, filtros e eventos. (ui/tasks.js)
 */

import { C, VALID_VIEWS_TR, esc, S, taskStatus } from "../state.js";
import { ymd, pd, addDays, planTasks } from "../calendar.js";
import { bindTablist } from "./tabs.js";
import { renderTasksList, renderTasksSubjects, renderCal } from "./task-views.js";
import { toast, withOutlookNotice, $ } from "./common.js";
import { commit, saveTask, setTaskStatus, setTaskGrade, setTaskPoints, setTaskEffort, removeTask, setPref } from "../actions.js";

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
    setPref("trFilterSubj", subjId);
    setPref("trView", "subjects");
    commit();
    setTimeout(() => {
        const card = $("subj-card-" + subjId);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
};

export function renderTasks() {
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
    $("trCap").oninput = e => { setPref("cap", +e.target.value); commit(); };
    $("trWk").onchange = e => { setPref("weekend", e.target.checked); commit(); };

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
        setPref("trView", VALID_VIEWS_TR.includes(v) ? v : "list");
        commit();
        if (focusBtn) {
            const active = trViewBtns.find(b => b.dataset.v === S.trView);
            if (active && typeof active.focus === "function") active.focus();
        }
    });

    if ($("trFilterSubj")) $("trFilterSubj").onchange = e => { setPref("trFilterSubj", e.target.value); commit(); };
    if ($("trFilterType")) $("trFilterType").onchange = e => { setPref("trFilterType", e.target.value); commit(); };
    if ($("trFilterStatus")) $("trFilterStatus").onchange = e => { setPref("trFilterStatus", e.target.value); commit(); };
    if ($("trSort")) $("trSort").onchange = e => { setPref("trSort", e.target.value); commit(); };

    $("trAdd").onclick = () => {
        const subj = $("trSubj").value;
        const title = $("trTitle").value.trim();
        const due = $("trDue").value;
        const type = $("trType").value;
        const statusVal = $("trStatus").value;
        if (!subj || !title || !due) return alert("Preencha todos os campos.");

        const pts = Math.max(0, parseFloat($("trPts").value) || 0);
        const gotVal = $("trGot").value.trim();
        const got = gotVal === "" ? null : Math.max(0, parseFloat(gotVal) || 0);
        const eff = Math.max(0.5, parseFloat($("trEff").value) || 1);

        withOutlookNotice(subj, () => {
            saveTask({ subj, type, status: statusVal, title, due, pts, got, eff }, editingTaskId);
            resetTaskForm();
            commit();
        });
    };

    const handleTaskEvents = e => {
        const act = e.target.dataset.act;
        if (!act) return;

        if (e.type === "click") {
            if (act === "filter-subj") {
                setPref("trFilterSubj", e.target.dataset.subj);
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
                removeTask(id);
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
                const wanted = e.target.value;
                if (setTaskStatus(id, wanted).status !== wanted) {
                    toast("Lance a nota obtida para marcar como Avaliada.");
                }
                commit();
            } else if (act === "set-got") {
                withOutlookNotice(t.subj, () => {
                    setTaskGrade(id, e.target.value.trim());
                    commit();
                });
            } else if (act === "set-pts") {
                setTaskPoints(id, Math.max(0, parseFloat(e.target.value) || 0));
                commit();
            } else if (act === "set-eff") {
                setTaskEffort(id, Math.max(0.5, parseFloat(e.target.value) || 0.5));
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
