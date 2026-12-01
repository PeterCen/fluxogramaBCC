/**
 * Aba Cursando agora. (ui/current.js)
 */

import { C, ORDER, anc, PRIO, FASE, TAGC, esc, S, fixCur, taskStatus } from "../state.js";
import { risk, getFinStatus, sortCur } from "../risk.js";
import { fmt, optList, toast, $ } from "./common.js";
import { update } from "../ui.js";

// ---------- ABA: CURSANDO AGORA / ESTATÍSTICAS ----------
export function resetCursForm() {
    const wrap = $("curFormWrap");
    if (wrap) wrap.style.display = "none";
    if ($("curNota")) $("curNota").value = "";
    if ($("curPts")) $("curPts").value = "";
    if ($("curFalt")) $("curFalt").value = "";
    if ($("curAdd")) $("curAdd").textContent = "Salvar";
}

export function renderCurrent() {
    const all = S.current || [];
    const P = new Set(S.passed);
    const used = new Set(all.map(r => r.id));
    const cur = sortCur(all);

    $("curSort").value = S.curSort || "add";
    const sel = $("curSel");
    sel.innerHTML = ORDER
        .filter(i => !used.has(i) && !P.has(i) && C[i].kind !== "tcc")
        .map(i => `<option value="${esc(i)}">${esc(C[i].name)}</option>`)
        .join("");

    $("curBody").innerHTML = cur.map(r => {
        const k = risk(r);
        const pc = Math.round(k.p * 100);
        const st = k.p >= 0.7
            ? "Crítico"
            : k.p >= 0.4
                ? "Moderado"
                : k.p >= 0.15
                    ? "Recuperável"
                    : "Bem viável";
        const pr = !r.prio || r.prio === "Auto"
            ? (k.p >= 0.15 && k.p <= 0.75 ? "Alta" : "Baixa")
            : r.prio;
        const prioKey = PRIO.includes(r.prio) ? r.prio : "Auto";
        const faseKey = FASE.includes(r.fase) ? r.fase : "Consumindo";

        const ts = (S.tasks || []).filter(t => t.subj === r.id);
        const hasTasks = ts.length > 0;
        const isLinked = hasTasks && r.autoGrade !== false;
        const gradedCount = ts.filter(t => taskStatus(t) === "avaliada" && t.got != null && t.got !== "").length;
        const evaluatingCount = ts.filter(t => taskStatus(t) === "avaliando").length;

        const tasksActionBtn = hasTasks
            ? `<button type="button" class="cur-tasks-btn" data-act="view-tasks" data-subj="${esc(r.id)}" ` +
            `title="Ver e gerenciar as avaliações desta matéria">📝 ${esc(ts.length)} avaliação(ões)</button>`
            : `<button type="button" class="cur-tasks-btn add" data-act="add-tasks" data-subj="${esc(r.id)}" ` +
            `title="Cadastrar provas e trabalhos para esta matéria">+ avaliar</button>`;

        let notaColHtml = "";
        const barW = Math.min(100, (Number(r.nota) || 0) * 10);
        if (isLinked) {
            const evalSpan = evaluatingCount
                ? ` · <span style="color:#f59e0b">${esc(evaluatingCount)} avaliando</span>`
                : "";
            notaColHtml =
                `<div class="mini">` +
                `<input type="number" min="0" max="10" step="0.1" value="${esc(r.nota)}" data-k="nota" class="in-linked" readonly ` +
                `title="Nota vinculada às avaliações corrigidas. Clique em 🔗 para editar manualmente.">` +
                `<button type="button" class="btn-link-icon on" data-act="toggle-link" data-subj="${esc(r.id)}" ` +
                `title="Vinculado às avaliações. Clique para editar manualmente.">🔗</button>` +
                `<div class="pb"><div style="width:${esc(barW)}%"></div></div>` +
                `</div>` +
                `<div class="note-sync" title="Calculada a partir das avaliações corrigidas">` +
                `🔗 ${esc(gradedCount)} nota(s) lançada(s)${evalSpan}` +
                `</div>`;
        } else {
            const unlockBtn = hasTasks
                ? `<button type="button" class="btn-link-icon off" data-act="toggle-link" data-subj="${esc(r.id)}" ` +
                `title="Desvinculado. Clique para vincular às avaliações.">🔓</button>`
                : "";
            notaColHtml =
                `<div class="mini">` +
                `<input type="number" min="0" max="10" step="0.1" value="${esc(r.nota)}" data-k="nota">` +
                `${unlockBtn}` +
                `<div class="pb"><div style="width:${esc(barW)}%"></div></div>` +
                `</div>` +
                `<div class="note">${hasTasks ? "Manual (desvinculada)" : ""}</div>`;
        }

        const maxPossivel = Math.round((r.nota + r.pts) * 10) / 10;
        const needToPass = Math.round((6 - r.nota) * 10) / 10;
        let goalStatus = "";
        if (r.nota >= 6.0) {
            goalStatus = `<span style="color:var(--ok)">✓ Meta 6.0 atingida!</span>`;
        } else if (maxPossivel >= 6.0) {
            goalStatus = `precisa de ${esc(fmt(needToPass))} de ${esc(fmt(r.pts))}`;
        } else {
            goalStatus = `<span style="color:#f87171">máx ${esc(fmt(maxPossivel))} (abaixo de 6)</span>`;
        }

        const ptsColHtml = isLinked
            ? `<div class="mini">` +
            `<input type="number" min="0" max="10" step="0.1" value="${esc(r.pts)}" data-k="pts" class="in-linked" readonly ` +
            `title="Pontos a receber das avaliações pendentes">` +
            `</div>` +
            `<div class="note">${goalStatus}</div>`
            : `<div class="mini">` +
            `<input type="number" min="0" max="10" step="0.1" value="${esc(r.pts)}" data-k="pts">` +
            `</div>` +
            `<div class="note">máx. possível: ${esc(fmt(maxPossivel))}</div>`;

        const folgaNote = k.folga < 0
            ? "passou " + esc(-k.folga) + " do limite"
            : "folga: " + esc(k.folga) + " (limite " + esc(k.limit) + ")";

        const fin = faseKey === "Finalizada" ? getFinStatus(r) : null;
        let riskCellHtml = "";
        let faseTagClass = TAGC[faseKey];

        if (fin) {
            if (fin.status === "pass") {
                riskCellHtml = `<span class="rk" style="color:var(--ok)">✓ Aprovada</span>`;
            } else if (fin.status === "ifa") {
                riskCellHtml = `<span class="rk" style="color:var(--warn)">⚠️ Em IFA</span>`;
            } else {
                riskCellHtml = `<span class="rk" style="color:#f87171">✕ Reprovada</span>`;
            }
        } else {
            riskCellHtml = `<span class="rk">${esc(pc)}%</span> ` +
                `<span class="tag ${esc(TAGC[st])}" style="padding:2px 6px;border-radius:6px;font-size:12px;font-weight:600">${esc(st)}</span>` +
                `<div class="note">${k.pF > k.pN ? "pesa mais: faltas" : "pesa mais: nota"}</div>`;
        }

        return (
            `<tr data-id="${esc(r.id)}">` +
            `<td><b>${esc(C[r.id].name)}</b><div class="note">${esc(r.id)}</div>${tasksActionBtn}</td>` +
            `<td>${notaColHtml}</td>` +
            `<td>${ptsColHtml}</td>` +
            `<td>` +
            `<div class="mini"><input type="number" min="0" value="${esc(r.falt)}" data-k="falt"></div>` +
            `<div class="note" style="color:${k.folga <= 2 ? "#f87171" : "var(--mut)"}">${folgaNote}</div>` +
            `</td>` +
            `<td>` +
            `<div class="mini">` +
            `<input class="sm" type="number" min="0" value="${esc(r.cum)}" data-k="cum"> / ` +
            `<input class="sm" type="number" min="0" value="${esc(r.prev)}" data-k="prev">` +
            `</div>` +
            `<div class="note" style="color:${k.freq < 75 ? "#f87171" : "var(--mut)"}">frequência ${esc(fmt(k.freq))}%</div>` +
            `</td>` +
            `<td>${riskCellHtml}</td>` +
            `<td>` +
            `<select class="tag ${esc(TAGC[prioKey])}" data-k="prio">${optList(PRIO, prioKey)}</select>` +
            `<div class="note">${prioKey === "Auto" ? "sugerida: " + esc(pr) : ""}</div>` +
            `</td>` +
            `<td><select class="tag ${esc(faseTagClass)}" data-k="fase">${optList(FASE, faseKey)}</select></td>` +
            `<td><button class="x" data-rm title="Remover">✕</button></td>` +
            `</tr>`
        );
    }).join("");

    $("curEmpty").style.display = cur.length ? "none" : "";
    const n = cur.length;
    if (n) {
        const avgNota = fmt(cur.reduce((s, r) => s + r.nota, 0) / n);
        const avgFreq = fmt(cur.reduce((s, r) => s + risk(r).freq, 0) / n);
        const sumRisk = fmt(cur.reduce((s, r) => s + risk(r).p, 0));
        $("curAvg").textContent = `Média das notas: ${avgNota} · Frequência média: ${avgFreq}%`;
    } else {
        $("curAvg").textContent = "";
    }
}

/** Liga os eventos da aba Cursando agora. */
export function initCurrentEvents() {
    // Eventos da aba Cursando Agora
    $("btnToggleCurForm").onclick = () => {
        const wrap = $("curFormWrap");
        if (!wrap) return;
        if (wrap.style.display === "none" || !wrap.style.display) {
            resetCursForm();
            wrap.style.display = "block";
            $("curSel").focus();
        } else {
            resetCursForm();
        }
    };

    $("curCancel").onclick = resetCursForm;
    $("btnCloseCurForm").onclick = resetCursForm;

    $("curAdd").onclick = () => {
        const id = $("curSel").value;
        if (!id) return alert("Não há matéria disponível para adicionar.");

        const data = { id };
        const nota = $("curNota").value.trim();
        const falt = $("curFalt").value.trim();
        if (nota !== "") data.nota = Math.min(10, Math.max(0, parseFloat(nota) || 0));
        if (falt !== "") data.falt = Math.max(0, parseInt(falt) || 0);

        S.current = [...(S.current || []), fixCur(data)];
        resetCursForm();
        update();
    };

    const cb = $("curBody");
    cb.onchange = e => {
        const tr = e.target.closest("tr");
        const k = e.target.dataset.k;
        if (!tr || !k) return;
        const r = S.current.find(x => x.id === tr.dataset.id);
        if (k === "nota" || k === "pts") {
            r.autoGrade = false;
        }
        let v = e.target.type === "number"
            ? Math.max(0, parseFloat(e.target.value) || 0)
            : e.target.value;
        if ((k === "nota" || k === "pts") && v > 10) {
            v = 10;
            toast("Valor máximo é 10.");
        }
        r[k] = v;
        if (k === "fase" && v === "Finalizada") {
            const fin = getFinStatus(r);
            if (fin.status === "pass") {
                toast(`Matéria finalizada: Aprovada!`, true);
            } else if (fin.status === "ifa") {
                toast(`Matéria finalizada: Em IFA (média ${fmt(r.nota)}).`, false);
            } else {
                toast(`Matéria finalizada: Reprovada (${fin.reason}).`, false);
            }
        }
        if (k === "cum" && r.prev && r.cum > r.prev) {
            toast("Aulas cumpridas não podem passar das aulas previstas.");
        }
        if (k === "falt" && r.prev && r.falt > r.prev) {
            toast("Faltas não podem passar das aulas previstas.");
        }
        update();
    };

    cb.onclick = e => {
        const act = e.target.dataset.act;
        const subjId = e.target.dataset.subj;
        if (act === "view-tasks") {
            window.openTasksForSubject(subjId);
            return;
        }
        if (act === "add-tasks") {
            window.openNewTaskModal(subjId);
            return;
        }
        if (act === "toggle-link") {
            const r = S.current.find(x => x.id === subjId);
            if (r) {
                r.autoGrade = r.autoGrade === false;
                update();
            }
            return;
        }
        if (!e.target.hasAttribute("data-rm")) return;
        const id = e.target.closest("tr").dataset.id;

        // 1. Busca os dados da matéria que está sendo removida
        const item = (S.current || []).find(x => x.id === id);

        if (item && item.fase === "Finalizada") {
            const fin = getFinStatus(item);
            if (fin && fin.status === "pass") {
                // Aprovado com sucesso! Adiciona no histórico permanente
                const P = new Set(S.passed);
                P.add(id);
                anc(id).forEach(x => P.add(x));
                S.passed = [...P];
                toast(`${C[id]?.name || id} aprovada com média ${fmt(item.nota)}! Carga horária somada à conclusão do curso.`, true);
            } else if (fin && fin.status === "ifa") {
                toast(`${C[id]?.name || id} removida com status IFA (média ${fmt(item.nota)}). Não foi adicionada à conclusão do curso.`, false);
            } else {
                toast(`✕ ${C[id]?.name || id} removida como Reprovada (${fin ? fin.reason : "critérios não atendidos"}). Não foi adicionada aos aprovados.`, false);
            }
        }

        // 2. Remove de 'Cursando agora' e recalcula a tela
        S.current = S.current.filter(x => x.id !== id);
        update();
    };
}
