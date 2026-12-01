/**
 * Configurações do plano, cabeçalho/seletor de curso e atalhos da ajuda. (ui/settings.js)
 */

import { CURS, KEY, CUR, C, OBR, EST, HAS_TCC, AC_REQ, esc, S, switchCourse, persist } from "../state.js";
import { confirma, $ } from "./common.js";
import { inspectCard, build } from "./flow.js";
import { update } from "../ui.js";

/** Atualiza os elementos visuais do cabeçalho do curso, metadados e documento. */
export function updateCourseInfo() {
    if ($("courseIcon")) $("courseIcon").textContent = CUR.icon || "🎓";
    if ($("courseTitle")) $("courseTitle").textContent = CUR.title || "Curso";
    if ($("subTxt")) $("subTxt").textContent = CUR.sub;
    if ($("acLbl")) $("acLbl").textContent = `${CUR.acName || "Atividades Complementares"} (${AC_REQ}h) concluídas`;
    if ($("tccBaseLbl")) $("tccBaseLbl").style.display = (!HAS_TCC || CUR.tccRest) ? "none" : "";
    if ($("helpTccAnt")) $("helpTccAnt").style.display = CUR.tccRest ? "" : "none";
    document.title = `Fluxograma — ${CUR.shortTitle || CUR.title}`;
    const curSwEl = $("curSw");
    if (curSwEl && curSwEl.value !== KEY) {
        curSwEl.value = KEY;
    }
}

/** Monta as opções do seletor de cursos (#curSw) a partir do catálogo carregado do manifesto (index.json). */
export function renderCourseOptions() {
    const sel = $("curSw");
    if (!sel) return;
    sel.innerHTML = Object.entries(CURS)
        .map(([key, c]) => `<option value="${esc(key)}"${key === KEY ? " selected" : ""}>${esc(c.label)}</option>`)
        .join("");
    sel.value = KEY;
}

/** Reflete o estado `S` nos controles de configuração. */
export function syncSettingsControls() {
    // Sincronização de controles de formulário
    $("startYear").value = S.startYear;
    $("startHalf").value = S.startHalf;
    $("maxLoad").value = S.maxLoad;
    $("loadV").textContent = S.maxLoad;
    $("failRate").value = S.failRate;
    $("failV").textContent = S.failRate + "%";
    $("parity").checked = S.respectParity;
    $("ac").checked = S.acDone;
    $("tccBase").value = S.tccBase || "total";
    $("expect").value = S.expect;
    $("expV").textContent = S.expect + "%";
    $("scen").value = S.scen || 0;
}

/** Liga os controles de configuração. */
export function initSettingsEvents() {
    $("startYear").onchange = e => { S.startYear = +e.target.value; update(); };
    $("startHalf").onchange = e => { S.startHalf = +e.target.value; update(); };
    $("maxLoad").oninput = e => { S.maxLoad = +e.target.value; update(); };
    $("failRate").oninput = e => { S.failRate = +e.target.value; update(); };
    $("parity").onchange = e => { S.respectParity = e.target.checked; update(); };
    $("ac").onchange = e => { S.acDone = e.target.checked; update(); };
    $("tccBase").onchange = e => { S.tccBase = e.target.value; update(); };
    $("expect").oninput = e => { S.expect = +e.target.value; update(); };
    $("scen").onchange = e => { S.scen = +e.target.value; update(); };
    $("curSort").onchange = e => { S.curSort = e.target.value; update(); };
    $("btnClear").onclick = e =>
        confirma(e.currentTarget, "Clique de novo para limpar", () => {
            S.passed = [];
            S.electivePlan = [];
            update();
        });

    for (let i = 1; i <= 8; i++) {
        const o = document.createElement("option");
        o.value = i;
        o.textContent = "…até o " + i + "º semestre";
        $("quick").appendChild(o);
    }

    $("quick").onchange = e => {
        const n = +e.target.value;
        if (!n) return;
        const P = new Set(S.passed);
        OBR.concat(EST).filter(i => C[i].sem <= n).forEach(i => P.add(i));
        S.passed = [...P];
        e.target.value = "";
        update();
    };
}

/** Preenche o cabeçalho e liga o seletor de curso. */
export function initCourseEvents() {
    updateCourseInfo();

    const curSwEl = $("curSw");
    if (curSwEl) {
        renderCourseOptions();
        curSwEl.onchange = e => {
            const nextKey = e.target.value;
            if (!Object.prototype.hasOwnProperty.call(CURS, nextKey) || nextKey === KEY) return;
            persist();
            switchCourse(nextKey);
            if (typeof history !== "undefined" && typeof history.replaceState === "function" &&
                typeof location !== "undefined" && location.search) {
                const url = new URL(location.href);
                url.searchParams.delete("curso");
                history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
            }
            inspectCard(null);
            updateCourseInfo();
            build();
            update();
        };
    }
}

/** Liga os atalhos da aba Como funciona. */
export function initHelpEvents() {
    const helpPane = $("t-help");
    if (helpPane) {
        helpPane.onclick = e => {
            const btn = e.target.closest && e.target.closest("[data-goto-tab]");
            const tabId = btn ? btn.dataset.gotoTab : e.target.dataset?.gotoTab;
            if (tabId && window.showTab) {
                window.showTab(tabId, true);
                window.scrollTo?.({ top: 0, behavior: "smooth" });
            }
        };
    }
}
