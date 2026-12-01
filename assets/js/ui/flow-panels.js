/**
 * Fluxograma: painel de inspeção, lista por semestre e controles de modo/visão. (ui/flow-panels.js)
 */

import { CUR, C, ORDER, HEADS, colOf, anc, desc, esc, hasCourse, S } from "../state.js";
import { risk, getFinStatus } from "../risk.js";
import { label, passedSet } from "../planner.js";
import { bindTablist } from "./tabs.js";
import { pinnedId, toggleCur, inspectCard, pinCard, setMode, toggle, togglePlan } from "./flow.js";
import { $ } from "./common.js";

const isMobileViewport = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 700px)").matches;

let flowView = "graph";
try {
    const savedView = localStorage.getItem("fluxo-visao");
    if (savedView === "list" || savedView === "graph") {
        flowView = savedView;
    } else {
        flowView = isMobileViewport() ? "list" : "graph";
    }
} catch (e) { }

/** Renderiza o painel de inspeção de pré-requisitos (#flowInspect) para suporte touch/teclado. */
export function renderFlowInspect() {
    const box = $("flowInspect");
    if (!box) return;
    if (!pinnedId || !C[pinnedId]) {
        box.hidden = true;
        box.innerHTML = "";
        return;
    }
    const c = C[pinnedId];
    const P = passedSet();
    const isPassed = P.has(pinnedId);
    const cr = (S.current || []).find(r => r.id === pinnedId);
    const fin = cr && cr.fase === "Finalizada" ? getFinStatus(cr) : null;
    const isCur = !isPassed && !!cr;
    const isReady = c.pre.every(p => P.has(p));
    const statusText = isPassed
        ? "✓ Aprovada"
        : fin
            ? fin.text
            : isCur
                ? "📚 Cursando agora"
                : isReady
                    ? "Disponível"
                    : "🔒 Bloqueada";
    const statusCls = isPassed ? "g" : fin ? fin.cls : isCur ? "y" : isReady ? "b" : "r";

    const preChips = c.pre.length
        ? c.pre.map(p => {
            const okCls = P.has(p) ? "ok" : "pend";
            const icon = P.has(p) ? "✓" : "🔒";
            return `<button type="button" class="fi-chip ${esc(okCls)}" data-fi-jump="${esc(p)}">` +
                `${esc(icon)} ${esc(p)} · ${esc(C[p].name)}</button>`;
        }).join("")
        : `<span class="note">Nenhum (liberada desde o início)</span>`;

    const kidChips = c.kids.length
        ? c.kids.map(k =>
            `<button type="button" class="fi-chip" data-fi-jump="${esc(k)}">` +
            `→ ${esc(k)} · ${esc(C[k].name)}</button>`
        ).join("")
        : `<span class="note">Nenhuma diretamente</span>`;

    const passBtnLbl = isPassed ? "✓ Aprovada (desmarcar)" : "✓ Marcar aprovada";
    const curBtnHtml = c.kind !== "tcc"
        ? `<button type="button" class="btn-sm ${isCur ? "pri" : ""}" data-fi-act="cur" data-id="${esc(pinnedId)}">` +
        `${isCur ? "📚 Cursando (remover)" : "📚 Marcar cursando"}</button>`
        : "";
    const isElChosen = S.electivePlan.includes(pinnedId);
    const starBtnHtml = c.kind === "el"
        ? `<button type="button" class="btn-sm ${isElChosen ? "pri" : ""}" data-fi-act="star" data-id="${esc(pinnedId)}">` +
        `★ ${isElChosen ? "Eletiva escolhida" : "Escolher eletiva"}</button>`
        : "";

    const hStr = c.h.toFixed(1).replace(".", ",");
    box.hidden = false;
    box.innerHTML =
        `<div class="fi-head">` +
        `<div>` +
        `<b>${esc(c.name)}</b> ` +
        `<span class="note">(${esc(c.id)} · ${esc(hStr)}h · ${esc(HEADS[colOf(c)])})</span>` +
        `<span class="tag ${esc(statusCls)}" style="padding:2px 8px;border-radius:6px;font-size:11px;font-weight:600;margin-left:6px">` +
        `${esc(statusText)}` +
        `</span>` +
        `</div>` +
        `<div class="fi-actions">` +
        `<button type="button" class="btn-sm ${isPassed ? "pri" : ""}" data-fi-act="pass" data-id="${esc(pinnedId)}">` +
        `${esc(passBtnLbl)}` +
        `</button>` +
        `${curBtnHtml}` +
        `${starBtnHtml}` +
        `<button type="button" class="btn-ghost" data-fi-act="close" title="Fechar inspeção" aria-label="Fechar inspeção">✕</button>` +
        `</div>` +
        `</div>` +
        `<div class="fi-chains">` +
        `<div><small>Pré-requisitos diretos (${esc(anc(pinnedId).size)} na cadeia):</small> <div class="fi-chip-list">${preChips}</div></div>` +
        `<div><small>Libera diretamente (${esc(desc(pinnedId).size)} na cadeia):</small> <div class="fi-chip-list">${kidChips}</div></div>` +
        `</div>`;
}

/** Renderiza a visão alternativa/fallback em Lista por Semestre (#flowFallback) para celular e leitores de tela. */
export function renderFlowFallback(P, when, chosen) {
    const fb = $("flowFallback");
    if (!fb) return;
    const groups = HEADS.map((title, colIdx) => ({
        title,
        sub: colIdx < 8
            ? (colIdx % 2 ? "semestre par" : "semestre ímpar")
            : colIdx === 8
                ? (CUR.eletHeaderSub || "Eletivas")
                : "TCC + Complementares",
        items: ORDER.filter(id => colOf(C[id]) === colIdx)
    }));

    fb.innerHTML = groups.map(g => {
        const doneCount = g.items.filter(id => P.has(id)).length;
        const cardsHtml = g.items.map(id => {
            const c = C[id];
            const isPassed = P.has(id);
            const isCur = !isPassed && (S.current || []).some(r => r.id === id);
            const isReady = c.pre.every(p => P.has(p));
            const isOff = (c.kind === "el" && !isPassed && !chosen.includes(id)) || (c.kind === "op" && !isPassed);
            const cr = (S.current || []).find(r => r.id === id);
            const fin = cr && cr.fase === "Finalizada" ? getFinStatus(cr) : null;
            const rp = cr && !isPassed ? risk(cr).p : 0;
            const planTxt = cr && !isPassed
                ? (fin ? (fin.status === "pass" ? "" : fin.text) : "⚠ Risco " + Math.round(rp * 100) + "%")
                : ((!isPassed && when[id] !== undefined) ? "Previsto: " + label(when[id]) : "");

            const stBadge = isPassed
                ? `<span class="tag g">✓ Aprovada</span>`
                : fin
                    ? `<span class="tag ${esc(fin.cls)}">${esc(fin.text)}</span>`
                    : isCur
                        ? `<span class="tag y">📚 Cursando</span>`
                        : isReady
                            ? `<span class="tag b">Disponível</span>`
                            : `<span class="tag r">🔒 Bloqueada</span>`;

            const preHtml = c.pre.length
                ? `<div class="fb-card-rel"><b>Pré-requisitos:</b> ` +
                c.pre.map(p =>
                    `<span class="${P.has(p) ? "rel-ok" : "rel-pend"}">` +
                    `${P.has(p) ? "✓" : "🔒"} ${esc(C[p].name)} (${esc(p)})</span>`
                ).join(" · ") +
                `</div>`
                : "";

            const kidsHtml = c.kids.length
                ? `<div class="fb-card-rel"><b>Libera:</b> ` +
                c.kids.map(k => `<span>${esc(C[k].name)} (${esc(k)})</span>`).join(" · ") +
                `</div>`
                : "";

            const curBtnHtml = c.kind !== "tcc"
                ? `<button type="button" class="btn-xs ${isCur ? "pri" : ""}" data-fb-act="cur" ` +
                `data-id="${esc(id)}" aria-pressed="${isCur ? "true" : "false"}">` +
                `${isCur ? "📚 Cursando" : "+ Cursando"}</button>`
                : "";

            const isElSelected = S.electivePlan.includes(id);
            const isElActive = isElSelected || chosen.includes(id);
            const starBtnHtml = c.kind === "el"
                ? `<button type="button" class="btn-xs ${isElActive ? "pri" : ""}" data-fb-act="star" ` +
                `data-id="${esc(id)}" aria-pressed="${isElSelected ? "true" : "false"}">★ Eletiva</button>`
                : "";

            const stateCls = isPassed ? "passed" : isCur ? "cur" : isReady ? "avail" : "";
            const hStr = c.h.toFixed(1).replace(".", ",");
            return (
                `<div class="fb-card ${esc(stateCls)} ${isOff ? "off" : ""} ${c.ext ? "ext" : ""}" data-id="${esc(id)}">` +
                `<div class="fb-card-top">` +
                `<div>` +
                `<div class="fb-card-title">${esc(c.name)}</div>` +
                `<div class="fb-card-meta">${esc(id)} · ${esc(hStr)}h` +
                `${c.ext ? " · Extensão" : ""}${planTxt ? " · " + esc(planTxt) : ""}</div>` +
                `</div>` +
                `<div class="fb-card-badges">${stBadge}</div>` +
                `</div>` +
                `${preHtml}` +
                `${kidsHtml}` +
                `<div class="fb-card-actions">` +
                `<button type="button" class="btn-xs ${isPassed ? "pri" : ""}" data-fb-act="pass" ` +
                `data-id="${esc(id)}" aria-pressed="${isPassed ? "true" : "false"}">` +
                `${isPassed ? "✓ Aprovada" : "Marcar aprovada"}` +
                `</button>` +
                `${curBtnHtml}` +
                `${starBtnHtml}` +
                `</div>` +
                `</div>`
            );
        }).join("");

        return (
            `<section class="fb-sem-group">` +
            `<header class="fb-sem-head">` +
            `<h4>${esc(g.title)} <small>${esc(g.sub)}</small></h4>` +
            `<span class="note">${esc(doneCount)}/${esc(g.items.length)} concluídas</span>` +
            `</header>` +
            `<div class="fb-sem-list">${cardsHtml}</div>` +
            `</section>`
        );
    }).join("");
}

/** Liga os controles de modo, visão, inspeção e lista do fluxograma. */
export function initFlowControls() {
    // Controles de modo de toque/clique e alternância Grafo vs. Lista (Fallback) no Fluxograma
    const flowModeBtns = [...document.querySelectorAll(".flow-mode-btn")];
    function setFlowMode(mode) {
        const flowMode = setMode(mode);
        flowModeBtns.forEach(b => {
            const act = b.dataset.mode === flowMode;
            b.classList.toggle("act", act);
            b.setAttribute("aria-pressed", act ? "true" : "false");
        });
    }
    flowModeBtns.forEach(b => {
        b.onclick = () => setFlowMode(b.dataset.mode);
    });

    const flowViewBtns = [...document.querySelectorAll(".flow-view-btn")];
    function setFlowView(v, focusBtn = false) {
        flowView = v === "list" ? "list" : "graph";
        flowViewBtns.forEach(b => {
            const act = b.dataset.fview === flowView;
            b.classList.toggle("act", act);
            b.setAttribute("aria-selected", act ? "true" : "false");
            b.setAttribute("tabindex", act ? "0" : "-1");
            if (act && focusBtn && typeof b.focus === "function") b.focus();
        });
        const sc = $("flowScroll");
        const fb = $("flowFallback");
        if (sc) {
            sc.style.display = flowView === "graph" ? "" : "none";
            sc.hidden = flowView !== "graph";
        }
        if (fb) {
            fb.style.display = flowView === "list" ? "" : "none";
            fb.hidden = flowView !== "list";
        }
        try {
            localStorage.setItem("fluxo-visao", flowView);
        } catch (e) { }
    }
    bindTablist($("flowViewSw"), flowViewBtns, b => b.dataset.fview, setFlowView);
    setFlowView(flowView, false);

    const fiBox = $("flowInspect");
    if (fiBox) {
        fiBox.onclick = e => {
            const jump = e.target.closest && e.target.closest("[data-fi-jump]");
            const jumpId = jump ? jump.dataset.fiJump : e.target.dataset?.fiJump;
            if (jumpId && hasCourse(jumpId)) {
                pinCard(jumpId);
                return;
            }
            const actBtn = e.target.closest && e.target.closest("[data-fi-act]");
            const act = actBtn ? actBtn.dataset.fiAct : e.target.dataset?.fiAct;
            const id = actBtn ? actBtn.dataset.id : e.target.dataset?.id;
            if (act === "close") inspectCard(null);
            else if (act === "pass" && hasCourse(id)) toggle(id);
            else if (act === "cur" && hasCourse(id)) toggleCur(id);
            else if (act === "star" && hasCourse(id)) togglePlan(id);
        };
    }

    const fbBox = $("flowFallback");
    if (fbBox) {
        fbBox.onclick = e => {
            const actBtn = e.target.closest && e.target.closest("[data-fb-act]");
            const act = actBtn ? actBtn.dataset.fbAct : e.target.dataset?.fbAct;
            const id = actBtn ? actBtn.dataset.id : e.target.dataset?.id;
            if (!act || !hasCourse(id)) return;
            if (act === "pass") toggle(id);
            else if (act === "cur") toggleCur(id);
            else if (act === "star") togglePlan(id);
        };
    }
}
