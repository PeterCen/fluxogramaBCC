/**
 * Abas acessíveis (WAI-ARIA tablist + navegação por teclado). (ui/tabs.js)
 */

import { $ } from "./common.js";

/**
 * Conecta navegação por teclado WAI-ARIA (ArrowLeft/Right/Up/Down, Home, End, Enter, Space)
 * e cliques a um conjunto de botões `role="tab"` dentro de um `role="tablist"`.
 */
export function bindTablist(container, btns, getVal, onSelect) {
    btns.forEach((b, idx) => {
        b.onclick = () => onSelect(getVal(b), false);
        b.onkeydown = e => {
            let nextIdx = null;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                nextIdx = (idx + 1) % btns.length;
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                nextIdx = (idx - 1 + btns.length) % btns.length;
            } else if (e.key === "Home") {
                nextIdx = 0;
            } else if (e.key === "End") {
                nextIdx = btns.length - 1;
            } else if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(getVal(b), true);
                return;
            }
            if (nextIdx !== null) {
                e.preventDefault();
                onSelect(getVal(btns[nextIdx]), true);
            }
        };
    });

    if (container) {
        container.onkeydown = e => {
            if (e.target && btns.includes(e.target)) return;
            const curIdx = Math.max(0, btns.findIndex(b => b.getAttribute("aria-selected") === "true"));
            let nextIdx = null;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                nextIdx = (curIdx + 1) % btns.length;
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                nextIdx = (curIdx - 1 + btns.length) % btns.length;
            } else if (e.key === "Home") {
                nextIdx = 0;
            } else if (e.key === "End") {
                nextIdx = btns.length - 1;
            }
            if (nextIdx !== null) {
                e.preventDefault();
                onSelect(getVal(btns[nextIdx]), true);
            }
        };
    }
}

/** Inicializa a barra de abas principal (#tabs) e restaura a última aba visitada. */
export function initMainTabs() {
    const tablist = $("tabs");
    const btns = [...document.querySelectorAll("#tabs button")];
    function show(id, focusBtn = false) {
        if (!$(id)) id = "t-flow";
        btns.forEach(b => {
            const act = b.dataset.tab === id;
            b.classList.toggle("act", act);
            b.setAttribute("aria-selected", act ? "true" : "false");
            b.setAttribute("tabindex", act ? "0" : "-1");
            if (act && focusBtn && typeof b.focus === "function") b.focus();
        });
        document.querySelectorAll(".tabpane").forEach(p => {
            const act = p.id === id;
            p.classList.toggle("act", act);
            p.hidden = !act;
            p.setAttribute("aria-hidden", act ? "false" : "true");
        });
        try {
            localStorage.setItem("aba-ativa", id);
        } catch (e) { }
    }
    bindTablist(tablist, btns, b => b.dataset.tab, show);
    window.showTab = show;
    let initialTab = "t-flow";
    try {
        initialTab = localStorage.getItem("aba-ativa") || initialTab;
    } catch (e) { }
    show(initialTab, false);
}
