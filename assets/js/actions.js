/**
 * Ações sobre o Estado Global S (actions.js)
 *
 * Único lugar por onde a interface altera o estado. As ações só alteram `S`: sem DOM,
 * sem salvar e sem redesenhar. Quem trata o evento chama uma ou mais ações e depois
 * `commit()` uma única vez.
 */

import { S, C, KEY, anc, desc, fixCur, defaultState, OBR, EST, persist } from "./state.js";
import { getFinStatus, syncSubjectGrades } from "./risk.js";
import { ENROLL_STATE, normalizeEnrollOffers } from "./enrollment-core.js";
import { passedSet } from "./planner.js";

/** Nota máxima do semestre e de uma avaliação. */
const MAX_GRADE = 10;

let render = () => { };

/** Registra o redesenho da interface chamado por `commit()` (o estado não importa a UI). */
export function registerRenderer(fn) {
    render = fn;
}

/** Ajusta os valores derivados do estado, que dependem do que as ações alteraram. */
function normalizeState() {
    syncSubjectGrades();
    normalizeEnrollOffers();
}

/** Conclui um conjunto de ações: ajusta os valores derivados, redesenha a tela e salva. */
export function commit() {
    normalizeState();
    render();
    persist();
}

// ---------- APROVADAS E ELETIVAS ----------

/**
 * Põe as disciplinas no histórico e as tira de "Cursando agora": uma matéria não fica nas duas listas.
 * Retorna os ids que saíram de "Cursando agora".
 */
function moveToPassed(ids) {
    const P = new Set([...S.passed, ...ids]);
    const removed = (S.current || []).filter(r => P.has(r.id)).map(r => r.id);
    S.passed = [...P];
    leaveCurrent(P);
    return removed;
}

/**
 * Tira as matérias (Set de ids) de "Cursando agora", da grade de Horários e do filtro de Prazos.
 * As salas anotadas e as atividades são mantidas; `planTasks` ignora as de matérias fora de curso.
 */
function leaveCurrent(ids) {
    S.current = (S.current || []).filter(r => !ids.has(r.id));
    for (const [slot, cell] of Object.entries(S.hor.cells)) {
        if (!ids.has(cell.id)) continue;
        if (cell.sala) cell.id = "";
        else delete S.hor.cells[slot];
    }
    if (ids.has(S.trFilterSubj)) S.trFilterSubj = "";
}

/** Marca a disciplina como aprovada, junto com todos os seus pré-requisitos (ver `moveToPassed`). */
export function approve(id) {
    return moveToPassed([id, ...anc(id)]);
}

/** Desmarca a aprovação da disciplina e de todas as que dependem dela. */
export function unapprove(id) {
    const P = new Set(S.passed);
    P.delete(id);
    desc(id).forEach(x => P.delete(x));
    S.passed = [...P];
}

/** Marca como aprovadas as obrigatórias e estágios até o semestre `n` (ver `moveToPassed`). */
export function approveUpToSemester(n) {
    return moveToPassed(OBR.concat(EST).filter(i => C[i].sem <= n));
}

/** Alterna a escolha manual de uma disciplina eletiva (★). */
export function toggleElective(id) {
    const set = new Set(S.electivePlan);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    S.electivePlan = [...set];
}

/** Campos de S que guardam o progresso do aluno; as demais (configurações e ordenação) são mantidas. */
const PROGRESS_FIELDS = [
    "passed", "electivePlan", "current", "tasks", "hor", "enrollOffers", "enrollWeeks",
    "ac", "acHoras", "acDone", "trFilterSubj"
];

/**
 * Apaga todo o progresso da grade: aprovadas, eletivas escolhidas, Cursando agora, atividades, horários,
 * ofertas da inscrição e atividades complementares. As configurações do plano são mantidas.
 */
export function clearProgress() {
    const limpo = defaultState(KEY);
    PROGRESS_FIELDS.forEach(campo => { S[campo] = limpo[campo]; });
    ENROLL_STATE.analysisRun = false;
}

// ---------- CURSANDO AGORA ----------

/**
 * Adiciona uma matéria a "Cursando agora", normalizando os valores informados. É o único caminho para isso:
 * matéria nova começa com 0 aulas dadas. (Em estados salvos sem esse valor, `fixCur` supõe todas dadas.)
 */
export function addCurrent(data) {
    S.current = [...(S.current || []), fixCur({ cum: 0, ...data })];
}

/** Altera campos de uma matéria em curso e a retorna (`undefined` se não estiver em curso). */
export function updateCurrent(id, patch) {
    const item = (S.current || []).find(r => r.id === id);
    if (item) Object.assign(item, patch);
    return item;
}

/**
 * Lança à mão a nota atual (`field` = 'nota') ou os pontos a receber ('pts'), desvinculando das avaliações.
 * O semestre vale 10 pontos: os pontos a receber nunca passam do que falta para 10.
 */
export function setManualGrade(id, field, value) {
    const item = updateCurrent(id, { autoGrade: false, [field]: Math.min(MAX_GRADE, Math.max(0, value)) });
    if (item) item.pts = Math.min(item.pts, Math.round((MAX_GRADE - item.nota) * 100) / 100);
    return item;
}

/** Vincula ou desvincula a nota da matéria às avaliações cadastradas. */
export function toggleGradeLink(id) {
    const item = (S.current || []).find(r => r.id === id);
    if (item) item.autoGrade = item.autoGrade === false;
    return item;
}

/**
 * Remove a matéria de "Cursando agora". Se estava finalizada com aprovação, ela passa ao histórico.
 * Retorna o item removido e a sua situação final (`fin`, apenas quando finalizada).
 */
export function removeCurrent(id) {
    const item = (S.current || []).find(r => r.id === id);
    const fin = item && item.fase === "Finalizada" ? getFinStatus(item) : null;
    if (fin && fin.status === "pass") approve(id);
    leaveCurrent(new Set([id]));
    return { item, fin };
}

// ---------- ATIVIDADES (PRAZOS) ----------

/** Sem avaliações, a nota vinculada não tem mais de onde vir: volta ao valor inicial. */
function resetGradeWithoutTasks(subj) {
    const item = (S.current || []).find(r => r.id === subj);
    if (item && item.autoGrade !== false && !S.tasks.some(t => t.subj === subj)) {
        Object.assign(item, { nota: 0, pts: MAX_GRADE });
    }
}

const findTask = id => (S.tasks || []).find(t => t.id === id);

/**
 * Cria uma atividade ou, quando `editingId` é informado, atualiza a existente.
 * Com nota lançada o status passa a 'avaliada'; sem nota, 'avaliada' volta a 'avaliando'.
 */
export function saveTask({ subj, type, status, title, due, pts, got, eff }, editingId = null) {
    let st = status;
    if (got !== null) {
        got = Math.min(MAX_GRADE, got);
        st = "avaliada";
    } else if (st === "avaliada") st = "avaliando";
    const done = st === "avaliando" || st === "avaliada";
    const fields = { subj, type, status: st, title, due, pts, got, eff, done };

    if (editingId) {
        const t = findTask(editingId);
        if (t) {
            const previousSubj = t.subj;
            Object.assign(t, fields);
            resetGradeWithoutTasks(previousSubj);
        }
    } else {
        const id = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        S.tasks.push({ id, ...fields });
    }
}

/**
 * Altera o status da atividade, ajustando a nota e a marcação de concluída, e a retorna.
 * Como em `saveTask`, sem nota lançada 'avaliada' vira 'avaliando'.
 */
export function setTaskStatus(id, status) {
    const t = findTask(id);
    if (!t) return undefined;
    if (status === "avaliada" && t.got == null) status = "avaliando";
    t.status = status;
    if (status === "pendente") {
        t.done = false;
        t.got = null;
    } else if (status === "avaliando") {
        t.done = true;
        t.got = null;
    } else if (status === "avaliada") {
        t.done = true;
    }
    return t;
}

/** Lança a nota obtida a partir do texto digitado; texto vazio remove a nota. */
export function setTaskGrade(id, text) {
    const t = findTask(id);
    if (!t) return;
    if (text === "") {
        t.got = null;
        if (t.status === "avaliada") t.status = "avaliando";
    } else {
        t.got = Math.min(MAX_GRADE, Math.max(0, parseFloat(text) || 0));
        t.status = "avaliada";
        t.done = true;
    }
}

/** Altera quantos pontos a atividade vale. */
export function setTaskPoints(id, pts) {
    const t = findTask(id);
    if (t) t.pts = pts;
}

/** Altera as horas de estudo estimadas. */
export function setTaskEffort(id, eff) {
    const t = findTask(id);
    if (t) t.eff = eff;
}

/** Exclui a atividade. */
export function removeTask(id) {
    const t = findTask(id);
    S.tasks = (S.tasks || []).filter(x => x.id !== id);
    if (t) resetGradeWithoutTasks(t.subj);
}

// ---------- HORÁRIOS ----------

/**
 * Altera a matéria (`field` = 'id') ou a sala ('sala') de um horário. Escolher uma matéria
 * ainda não cursada também a coloca em "Cursando agora".
 */
export function setScheduleCell(slot, field, value) {
    S.hor.cells[slot] = { ...(S.hor.cells[slot] || {}), [field]: value };
    if (field === "id" && value && !(S.current || []).some(r => r.id === value) && !passedSet().has(value)) {
        addCurrent({ id: value });
    }
}

/** Apaga toda a grade de horários. */
export function clearSchedule() {
    S.hor.cells = {};
}

// ---------- ATIVIDADES COMPLEMENTARES ----------

/** Define o total manual de horas complementares. */
export function setAcHours(hours) {
    S.acHoras = hours;
}

/** Define a quantidade de unidades de um item da tabela de atividades complementares. */
export function setAcUnits(index, units) {
    S.ac[index] = units;
}

// ---------- PREFERÊNCIAS, FILTROS E ORDENAÇÃO ----------

const PREFS = new Set([
    "startYear", "startHalf", "maxLoad", "failRate", "respectParity", "acDone", "tccBase",
    "expect", "scen", "curSort", "cap", "weekend", "trView", "trSort",
    "trFilterSubj", "trFilterType", "trFilterStatus"
]);

/** Altera uma preferência, filtro ou ordenação. Dados acadêmicos têm ações próprias. */
export function setPref(key, value) {
    if (!PREFS.has(key)) throw new Error(`Preferência desconhecida: ${key}`);
    S[key] = value;
}
