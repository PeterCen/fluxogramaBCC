/**
 * Fluxograma: grafo de cards e arestas, interação e estado de inspeção. (ui/flow.js)
 */

import { CUR, C, ORDER, HEADS, colOf, anc, desc, esc, hasCourse, S, fixCur } from "../state.js";
import { risk, getFinStatus } from "../risk.js";
import { label, passedSet } from "../planner.js";
import { renderFlowInspect, renderFlowFallback } from "./flow-panels.js";
import { $ } from "./common.js";
import { update } from "../ui.js";

// ---------- LAYOUT E INTERAÇÃO DO FLUXOGRAMA ----------
const CW = 190, CH = 66, GX = 64, GY = 14, X0 = 20, Y0 = 56;
const flow = $("flow");
const svg = $("edges");
const pos = {};
const els = {};
const colItems = {};
let flowMode = "pass"; // "pass" | "cur" | "info"
export let pinnedId = null;

/** Adiciona ou remove uma disciplina da lista 'Cursando agora'. */
export function toggleCur(id) {
    if (!hasCourse(id) || C[id].kind === "tcc") return;
    const cur = S.current || [];
    if (cur.some(r => r.id === id)) {
        const item = cur.find(r => r.id === id);
        if (item && item.fase === "Finalizada") {
            const fin = getFinStatus(item);
            if (fin && fin.status === "pass") {
                const P = new Set(S.passed);
                P.add(id);
                anc(id).forEach(x => P.add(x));
                S.passed = [...P];
            }
        }
        S.current = cur.filter(r => r.id !== id);
    } else if (!passedSet().has(id)) {
        S.current = [...cur, fixCur({ id })];
    }
    update();
}

/** Fixa/desfixa a inspeção da cadeia de pré-requisitos de uma disciplina no fluxograma. */
export function inspectCard(id) {
    pinCard((id && hasCourse(id) && pinnedId !== id) ? id : null);
}

/** Fixa a disciplina `id` (ou nenhuma) e atualiza o destaque e o painel de inspeção. */
export function pinCard(id) {
    pinnedId = id;
    hover(pinnedId);
    renderFlowInspect();
}

/** Define a ação do clique nos cards ('pass' | 'cur' | 'info') e retorna o modo aplicado. */
export function setMode(mode) {
    flowMode = ["pass", "cur", "info"].includes(mode) ? mode : "pass";
    return flowMode;
}

/** Move o foco do teclado entre os cards do fluxograma usando as setas direcionais. */
function navigateCardGrid(currentId, key) {
    const c = C[currentId];
    if (!c) return;
    const col = colOf(c);
    const list = colItems[col] || [];
    const rowIdx = list.indexOf(currentId);
    let targetId = null;

    if (key === "ArrowDown" && rowIdx < list.length - 1) {
        targetId = list[rowIdx + 1];
    } else if (key === "ArrowUp" && rowIdx > 0) {
        targetId = list[rowIdx - 1];
    } else if (key === "ArrowRight" || key === "ArrowLeft") {
        const dir = key === "ArrowRight" ? 1 : -1;
        for (let nc = col + dir; nc >= 0 && nc < HEADS.length; nc += dir) {
            const nList = colItems[nc] || [];
            if (nList.length) {
                targetId = nList[Math.min(Math.max(0, rowIdx), nList.length - 1)];
                break;
            }
        }
    }
    if (targetId && els[targetId] && typeof els[targetId].focus === "function") {
        els[targetId].focus();
    }
}

/** Constrói os cabeçalhos de coluna, cards de disciplinas e arestas SVG do fluxograma. */
export function build() {
    for (const k of Object.keys(pos)) delete pos[k];
    for (const k of Object.keys(els)) delete els[k];
    for (const k of Object.keys(colItems)) delete colItems[k];
    if (svg) svg.innerHTML = "";
    if (flow) {
        flow.querySelectorAll(".colh, .card").forEach(el => el.remove());
    }

    const rows = {};
    ORDER.forEach(id => {
        const c = C[id];
        const col = colOf(c);
        rows[col] = rows[col] || 0;
        (colItems[col] = colItems[col] || []).push(id);
        let r = rows[col]++;
        if (c.kind === "op" && col === 8) r += 0.4;
        pos[id] = { x: X0 + col * (CW + GX), y: Y0 + r * (CH + GY) };
    });

    pos["TCC"] = { x: X0 + 9 * (CW + GX), y: Y0 };

    HEADS.forEach((h, i) => {
        const d = document.createElement("div");
        d.className = "colh";
        d.style.left = (X0 + i * (CW + GX)) + "px";
        const subTxt = i < 8
            ? (i % 2 ? "semestre par" : "semestre ímpar")
            : i === 8
                ? (CUR.eletHeaderSub || "Eletivas")
                : "TCC + Complementares";
        d.innerHTML = `${esc(h)}<small>${esc(subTxt)}</small>`;
        flow.appendChild(d);
    });

    ORDER.forEach(id => {
        const c = C[id];
        const p = pos[id];
        const d = document.createElement("div");
        d.className = "card" + (c.ext ? " ext" : "");
        d.style.left = p.x + "px";
        d.style.top = p.y + "px";
        d.setAttribute("role", "button");
        d.setAttribute("tabindex", "0");
        d.dataset.id = id;

        const curBtnHtml = c.kind !== "tcc"
            ? `<button type="button" class="card-act card-cur" data-card-act="cur" ` +
            `title="Marcar/desmarcar como Cursando agora (atalho: tecla C)" aria-label="Cursando agora">📚</button>`
            : "";
        const infoBtnHtml =
            `<button type="button" class="card-act card-info" data-card-act="info" ` +
            `title="Ver pré-requisitos e disciplinas que libera (atalho: tecla I)" aria-label="Ver pré-requisitos">🔍</button>`;
        const starBtnHtml = c.kind === "el"
            ? `<button type="button" class="star" data-card-act="star" ` +
            `title="Escolher esta eletiva" aria-label="Escolher eletiva">★</button>`
            : "";

        const hFormatted = c.h.toFixed(1).replace(".", ",");
        d.innerHTML =
            `<div class="chk"></div>` +
            `<div class="card-acts">${infoBtnHtml}${curBtnHtml}</div>` +
            `<div class="n">${esc(c.name)}</div>` +
            `<div class="m"><span>${esc(id)} · ${esc(hFormatted)}h</span><span class="plan"></span></div>` +
            starBtnHtml;

        let clickT = null;
        let lastTouch = 0;
        d.ontouchstart = () => { lastTouch = Date.now(); };
        d.onclick = e => {
            const actBtn = e.target.closest && e.target.closest("[data-card-act]");
            const cardAct = actBtn ? actBtn.dataset.cardAct : e.target.dataset?.cardAct;
            if (cardAct === "star" || e.target.classList.contains("star")) {
                togglePlan(id);
                return;
            }
            if (cardAct === "cur") {
                toggleCur(id);
                return;
            }
            if (cardAct === "info") {
                inspectCard(id);
                return;
            }

            if (flowMode === "cur") {
                toggleCur(id);
                return;
            }
            if (flowMode === "info") {
                inspectCard(id);
                return;
            }

            const noHover = typeof window !== "undefined" &&
                typeof window.matchMedia === "function" &&
                window.matchMedia("(hover: none)").matches;
            const isTouch = (Date.now() - lastTouch < 600) || noHover;
            if (isTouch) {
                clearTimeout(clickT);
                toggle(id);
                return;
            }
            if (e.detail > 1) return;
            clearTimeout(clickT);
            clickT = setTimeout(() => toggle(id), 240);
        };

        d.ondblclick = e => {
            if (e.target.classList.contains("star") || e.target.dataset?.cardAct) return;
            clearTimeout(clickT);
            toggleCur(id);
        };

        d.onkeydown = e => {
            if (e.target !== d) return;
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (flowMode === "cur") toggleCur(id);
                else if (flowMode === "info") inspectCard(id);
                else toggle(id);
            } else if (e.key === "c" || e.key === "C") {
                e.preventDefault();
                toggleCur(id);
            } else if (e.key === "i" || e.key === "I") {
                e.preventDefault();
                inspectCard(id);
            } else if ((e.key === "s" || e.key === "S") && c.kind === "el") {
                e.preventDefault();
                togglePlan(id);
            } else if (e.key === "Escape" && pinnedId) {
                e.preventDefault();
                inspectCard(null);
            } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
                e.preventDefault();
                navigateCardGrid(id, e.key);
            }
        };

        d.onmouseenter = () => hover(id);
        d.onmouseleave = () => hover(pinnedId);
        d.onfocus = () => hover(id);
        d.onblur = () => hover(pinnedId);
        flow.appendChild(d);
        els[id] = d;
    });

    const W = X0 * 2 + HEADS.length * (CW + GX) - GX;
    const maxRow = Math.max(...Object.values(rows));
    flow.style.width = W + "px";
    flow.style.height = (Y0 + (maxRow + 0.6) * (CH + GY) + 20) + "px";
    svg.setAttribute("width", W);
    svg.setAttribute("height", parseFloat(flow.style.height));

    ORDER.forEach(id => {
        C[id].pre.forEach(p => {
            const a = pos[p];
            const b = pos[id];
            const x1 = a.x + CW;
            const y1 = a.y + CH / 2;
            const x2 = b.x;
            const y2 = b.y + CH / 2;
            const dx = Math.max(40, (x2 - x1) / 2);
            const pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
            pathEl.setAttribute("d", `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`);
            pathEl.setAttribute("class", "e");
            pathEl.dataset.f = p;
            pathEl.dataset.t = id;
            svg.appendChild(pathEl);
        });
    });

    if (els.TCC1 && CUR.tccLbl) {
        const tccTitleEl = els.TCC1.querySelector(".n");
        tccTitleEl.innerHTML = `TCC 1 <span style='font-weight:400;color:var(--mut)'>(${esc(CUR.tccLbl)})</span>`;
    }
}

/** Destaca visualmente a cadeia de pré-requisitos e dependentes da disciplina `id`. */
export function hover(id) {
    const activeId = id || pinnedId;
    const cards = Object.values(els);
    const edges = [...svg.children];
    if (!activeId || !C[activeId]) {
        cards.forEach(c => c.classList.remove("dim", "hl", "pinned"));
        edges.forEach(e => e.classList.remove("dim", "hl"));
        return;
    }
    const A = anc(activeId);
    const D = desc(activeId);
    const chainSet = new Set([activeId, ...A, ...D]);

    ORDER.forEach(i => {
        els[i].classList.toggle("dim", !chainSet.has(i));
        els[i].classList.toggle("hl", chainSet.has(i) && i !== activeId);
        els[i].classList.toggle("pinned", i === pinnedId);
    });
    edges.forEach(e => {
        const on = chainSet.has(e.dataset.f) && chainSet.has(e.dataset.t);
        e.classList.toggle("hl", on);
        e.classList.toggle("dim", !on);
        if (on) svg.appendChild(e);
    });
}

/** Alterna o estado de aprovação (checkpoint) de uma disciplina em cascata. */
export function toggle(id) {
    const finCur = (S.current || []).find(x => x.id === id);
    if (finCur && finCur.fase === "Finalizada") {
        finCur.fase = "Consumindo";
        update();
        return;
    }
    const P = new Set(S.passed);
    if (P.has(id)) {
        P.delete(id);
        desc(id).forEach(x => P.delete(x));
    } else {
        P.add(id);
        anc(id).forEach(x => P.add(x));
    }
    S.passed = [...P];
    update();
}

/** Alterna a escolha manual de uma disciplina eletiva (★). */
export function togglePlan(id) {
    const set = new Set(S.electivePlan);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    S.electivePlan = [...set];
    update();
}

/** Atualiza cards, arestas, painel de inspeção e lista do fluxograma conforme o estado. */
export function renderFlow(P, when, chosen) {
    ORDER.forEach(id => {
        const c = C[id];
        const el = els[id];
        const ready = c.pre.every(p => P.has(p));
        const isPassed = P.has(id);
        const isCur = !isPassed && (S.current || []).some(r => r.id === id);

        el.classList.toggle("passed", isPassed);
        el.classList.toggle("cur", isCur);
        el.classList.toggle("avail", !isPassed && ready && c.kind !== "tcc");
        el.classList.toggle("off", (c.kind === "el" && !isPassed && !chosen.includes(id)) || (c.kind === "op" && !isPassed));
        el.setAttribute("aria-pressed", isPassed ? "true" : "false");

        const stText = isPassed ? "Aprovada" : isCur ? "Cursando agora" : ready ? "Disponível" : "Bloqueada";
        el.setAttribute("aria-label", `${c.name} (${id}), ${c.h.toFixed(1).replace(".", ",")}h, ${stText}`);

        const pl = el.querySelector(".plan");
        const cr = (S.current || []).find(r => r.id === id);
        const fin = cr && cr.fase === "Finalizada" ? getFinStatus(cr) : null;
        const rp = cr && !isPassed ? risk(cr).p : 0;
        el.classList.toggle("hi", fin ? fin.status === "fail" : rp >= 0.6);
        el.classList.toggle("ifa-card", !!(fin && fin.status === "ifa"));
        pl.textContent = fin
            ? (fin.status === "pass" ? "" : fin.text)
            : cr && !isPassed
                ? "⚠ " + Math.round(rp * 100) + "%"
                : ((!isPassed && when[id] !== undefined) ? label(when[id]) : "");

        const st = el.querySelector(".star");
        if (st) st.classList.toggle("on", S.electivePlan.includes(id) || chosen.includes(id));
        const curBtn = el.querySelector(".card-cur");
        if (curBtn) curBtn.classList.toggle("on", isCur);
        const infoBtn = el.querySelector(".card-info");
        if (infoBtn) infoBtn.classList.toggle("on", pinnedId === id);
    });

    svg.querySelectorAll("path.e").forEach(e => e.classList.toggle("pass", P.has(e.dataset.f)));
    hover(pinnedId);
    renderFlowInspect();
    renderFlowFallback(P, when, chosen);
}
