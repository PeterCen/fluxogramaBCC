/**
 * Utilitários compartilhados pela interface: seletor, formatação, aviso e confirmação. (ui/common.js)
 */

import { esc, C, S } from "../state.js";
import { gradeOutlook } from "../risk.js";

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

/** Texto e cor da situação da nota (ver `gradeOutlook`). */
export function outlookLabel(r) {
    const { kind, max, need } = gradeOutlook(r);
    const limit = `máx. ${fmt(max)}`;
    return {
        ok: { text: "✓ Meta 6,0 atingida!", color: "var(--ok)", tag: "g" },
        aberta: { text: `precisa de ${fmt(need)} de ${fmt(r.pts)} · ${limit}`, color: "var(--mut)", tag: "y" },
        ifa: { text: `⚠️ IFA obrigatório: ${limit}, abaixo de 6`, color: "var(--warn)", tag: "y" },
        faltas: { text: `${limit}, e as faltas impedem o IFA`, color: "#f87171", tag: "r" },
        "sem-ifa": { text: `${limit}, abaixo do mínimo do IFA (4)`, color: "#f87171", tag: "r" }
    }[kind];
}

/** Executa `change` e avisa se, com isso, a matéria deixou de poder chegar a 6,0 só com as notas do semestre. */
export function withOutlookNotice(id, change) {
    const kindOf = () => {
        const r = (S.current || []).find(x => x.id === id);
        return r && gradeOutlook(r).kind;
    };
    const before = kindOf();
    change();
    const after = kindOf();
    if (after === before || !["ifa", "faltas", "sem-ifa"].includes(after)) return;
    toast(`${C[id].name}: ${outlookLabel(S.current.find(x => x.id === id)).text.replace("⚠️ ", "")}.`);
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
