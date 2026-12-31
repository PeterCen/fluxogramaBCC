/**
 * Utilitários compartilhados pela interface: seletor, formatação, aviso e confirmação. (ui/common.js)
 */

import { esc, C } from "../state.js";

export const $ = id => document.getElementById(id);
export const fmt = n => String(Math.round(n * 100) / 100).replace(".", ",");
export const optList = (arr, v) =>
    arr.map(o => `<option value="${esc(o)}"${o === v ? " selected" : ""}>${esc(o)}</option>`).join("");

/** Exibe um alerta temporário (toast) no rodapé da tela. */
export function toast(msg, isSuccess = false) {
    let t = $("toast");
    if (!t) {
        t = document.createElement("div");
        t.id = "toast";
        t.style.cssText =
            "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);" +
            "color:#fff;padding:8px 14px;border-radius:8px;font-size:13px;z-index:9999;transition:background 0.2s";
        document.body.appendChild(t);
    }
    t.style.background = isSuccess ? "#14532d" : "#7f1d1d";
    t.textContent = (isSuccess ? "✓ " : "⚠️ ") + msg;
    t.style.display = "block";
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.style.display = "none"; }, 3500);
}

/** Avisa quais matérias saíram de "Cursando agora" por terem sido marcadas como aprovadas. */
export function toastRemovedFromCurrent(ids) {
    if (!ids.length) return;
    const names = ids.map(id => C[id].name).join(", ");
    toast(`${names}: aprovada(s) e fora de "Cursando agora".`, true);
}

/** Confirmação em dois cliques no próprio botão (evita bloqueio de window.confirm em iframes). */
export function confirma(btn, txt, fn) {
    if (btn.dataset.arm) {
        clearTimeout(+btn.dataset.arm);
        delete btn.dataset.arm;
        btn.textContent = btn.dataset.t;
        fn();
        return;
    }
    btn.dataset.t = btn.textContent;
    btn.textContent = txt;
    btn.dataset.arm = setTimeout(() => {
        delete btn.dataset.arm;
        btn.textContent = btn.dataset.t;
    }, 4000);
}
