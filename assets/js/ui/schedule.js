/**
 * Aba Horários. (ui/schedule.js)
 */

import { C, ORDER, DIAS, HORAS, esc, hasCourse, S, fixCur } from "../state.js";
import { passedSet } from "../planner.js";
import { semAtual } from "../calendar.js";
import { confirma, $ } from "./common.js";
import { commit } from "../actions.js";

// ---------- ABA: HORÁRIOS ----------
export function renderHor() {
    const H = S.hor.cells;
    const P = passedSet();
    const cur = (S.current || []).map(r => r.id);
    const hoje = new Date().getDay() - 1;
    const curHalf = semAtual();
    const yr = new Date().getFullYear();

    const disp = ORDER.filter(id => {
        const c = C[id];
        if (cur.includes(id) || P.has(id) || c.kind === "tcc" || c.kind === "op") return false;
        if (!c.pre.every(p => P.has(p))) return false;
        return c.kind !== "ob" || ((c.sem % 2) ? 1 : 2) === curHalf;
    });

    const op = (x, sel) =>
        `<option value="${esc(x)}"${x === sel ? " selected" : ""}>${esc(x)} · ${esc(C[x].name)}</option>`;
    const opts = sel =>
        `<option value="">—</option>` +
        (cur.length ? `<optgroup label="Cursando agora">${cur.map(x => op(x, sel)).join("")}</optgroup>` : "") +
        `<optgroup label="Ofertadas em ${esc(yr)}/${esc(curHalf)}">${disp.map(x => op(x, sel)).join("")}</optgroup>` +
        (sel && hasCourse(sel) && !cur.includes(sel) && !disp.includes(sel) ? op(sel, sel) : "");

    $("horNote").textContent =
        `Semestre atual: ${yr}/${curHalf}. A lista traz o que você cursa e o que é ofertado neste semestre ` +
        `(com pré-requisitos cumpridos). Escolher uma matéria aqui também a coloca em "Cursando agora".`;

    document.querySelectorAll("table.hor thead th").forEach((th, j) => {
        th.classList.toggle("today", j - 1 === hoje);
    });

    $("horBody").innerHTML = HORAS.map((h, i) =>
        `<tr><th>${esc(h)}</th>` +
        DIAS.map((_d, j) => {
            const c = H[i + "-" + j] || {};
            return (
                `<td class="${j === hoje ? "today" : ""}">` +
                `<select data-c="${esc(i)}-${esc(j)}" data-k="id">${opts(c.id)}</select>` +
                `<input data-c="${esc(i)}-${esc(j)}" data-k="sala" placeholder="sala" value="${esc(c.sala || "")}">` +
                `</td>`
            );
        }).join("") +
        `</tr>`
    ).join("");
}

/** Liga os eventos da aba Horários. */
export function initScheduleEvents() {
    // Eventos da aba Horários
    $("horBody").onchange = e => {
        const t = e.target;
        const c = t.dataset.c;
        if (!c || !/^[0-4]-[0-4]$/.test(c)) return;
        const k = t.dataset.k;
        if (k !== "id" && k !== "sala") return;
        const val = k === "id"
            ? (hasCourse(t.value.trim()) ? t.value.trim() : "")
            : t.value.trim().slice(0, 60);
        S.hor.cells[c] = { ...(S.hor.cells[c] || {}), [k]: val };
        if (k === "id" && val && !(S.current || []).some(r => r.id === val) && !passedSet().has(val)) {
            S.current = [...(S.current || []), fixCur({ id: val })];
        }
        commit();
    };

    $("horClear").onclick = e =>
        confirma(e.currentTarget, "Clique de novo para limpar", () => {
            S.hor.cells = {};
            commit();
        });
}
