/**
 * Aba Atividades Complementares. (ui/ac.js)
 */

import { CUR, AC_REQ, AC_SEC, AC, esc, S } from "../state.js";
import { acCalc } from "../risk.js";
import { fmt, $ } from "./common.js";
import { commit, setAcHours, setAcUnits } from "../actions.js";

// ---------- ABA: ATIVIDADES COMPLEMENTARES ----------
export function renderAC() {
    $("acDet").style.display = CUR.acTable ? "" : "none";
    $("acManual").style.display = CUR.acTable ? "none" : "";
    $("acHoras").value = S.acHoras || "";
    const { rows, g, tot } = acCalc();
    const seen = {};
    let sec = "";
    let h = "";

    (CUR.acTable ? AC : []).forEach((a, i) => {
        const r = rows[i];
        const v = +S.ac[i] || 0;
        if (a[0] !== sec) {
            sec = a[0];
            h += `<tr class="sec"><td colspan="6"><b>${esc(sec)} – ${esc(AC_SEC[sec])}</b></td></tr>`;
        }
        const isFirstInGroup = !seen[r.k];
        seen[r.k] = 1;
        const overCapWarn = v > a[5] ? ` <span class="warn">(só ${esc(a[5])} contam)</span>` : "";
        const groupCell = isFirstInGroup
            ? `${esc(fmt(g[r.k].ct))} h`
            : `<span class='note'>no grupo</span>`;
        const maxCell = isFirstInGroup ? `${esc(a[4])} h` : "";

        h +=
            `<tr>` +
            `<td>${esc(a[1])}<div class="note">${esc(a[3])} · máx. ${esc(a[5])} unid.${overCapWarn}</div></td>` +
            `<td>${esc(a[2])} h</td>` +
            `<td><div class="mini"><input type="number" min="0" step="0.5" value="${esc(S.ac[i] || "")}" data-ac="${esc(i)}"></div></td>` +
            `<td>${esc(fmt(r.ob))} h</td>` +
            `<td>${groupCell}</td>` +
            `<td>${maxCell}</td>` +
            `</tr>`;
    });

    $("acBody").innerHTML = h;
    $("acBar").style.width = (AC_REQ ? Math.min(100, (tot / AC_REQ) * 100) : 100) + "%";
    const statusSuffix = tot >= AC_REQ
        ? " · meta atingida ✓"
        : ` · faltam ${fmt(AC_REQ - tot)} h`;
    $("acSum").textContent = `${fmt(tot)} h de ${AC_REQ} h${statusSuffix}`;
}

/** Liga os eventos da aba Atividades Complementares. */
export function initACEvents() {
    // Eventos da aba Atividades Complementares e Cabeçalho de Curso
    $("acHoras").onchange = e => {
        setAcHours(Math.max(0, parseFloat(e.target.value) || 0));
        commit();
    };
    $("acBody").onchange = e => {
        const i = e.target.dataset.ac;
        if (i == null) return;
        setAcUnits(i, Math.max(0, parseFloat(e.target.value) || 0));
        commit();
    };
}
