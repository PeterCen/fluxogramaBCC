/**
 * Escape de HTML, Estado Padrão, Sanitização e Validação (sanitize.js)
 *
 * - Escapa strings para HTML seguro (esc).
 * - Cria o estado padrão de um curso (defaultState) e normaliza itens do estado (fixCur, fixTask).
 * - Sanitiza o estado vindo do localStorage ou de um arquivo importado (sanitizeState) e valida o
 *   formato do arquivo (validateStateSchema).
 */

import { CURS } from "./courses.js";
import {
    PRIO,
    FASE,
    VALID_TASK_TYPES,
    VALID_TASK_STATUS,
    VALID_SORTS_CUR,
    VALID_VIEWS_TR,
    VALID_SORTS_TR
} from "./constants.js";
import { KEY, C, hasCourse, buildCourseMap } from "./curriculum.js";

const AC_MAX_ITEMS = 40;

/**
 * Versão do formato salvo. A 2 mudou o significado de dois campos (#78, #81), convertidos ao ler um estado antigo:
 * - `tccBase`: "total" era o padrão, e não uma escolha; passa para "obr", a regra do PPC 2022;
 * - `ac[15]` (atividades culturais, BCC 2022): era em horas; passa a ser em participações de 2 h.
 */
const STATE_VERSION = 2;
const AC_CULTURAL = 15;

const ESC_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
};

/** Escapa caracteres especiais HTML (&, <, >, ", ') para prevenir XSS em innerHTML. */
export const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ESC_MAP[ch]);

export const clampNum = (v, min, max, def) => {
    const n = typeof v === "number" ? v : parseFloat(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export const clampInt = (v, min, max, def) => Math.round(clampNum(v, min, max, def));

const now = new Date();

/** Cria um objeto de estado padrão limpo para o curso informado. */
export const defaultState = (curKey = KEY) => ({
    version: STATE_VERSION,
    curriculo: curKey,
    passed: [],
    electivePlan: [],
    startYear: now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear(),
    startHalf: now.getMonth() >= 6 ? 1 : 2,
    maxLoad: 9,
    failRate: 20,
    respectParity: true,
    acDone: false,
    expect: 70,
    scen: 0,
    hor: { cells: {} },
    enrollOffers: {},
    enrollWeeks: [1],
    ac: {},
    acHoras: 0,
    tccBase: "obr",
    curSort: "add",
    current: [],
    tasks: [],
    cap: 3,
    weekend: true,
    trView: "list",
    trSort: "prio",
    trFilterSubj: "",
    trFilterType: "",
    trFilterStatus: "unresolved",
    savedAt: null
});

/** Normaliza e limita os valores de uma disciplina em curso ("Cursando agora"). */
export const fixCur = (r, cMap = C) => {
    const defPrev = cMap[r.id].aulas * 19;
    const prev = clampInt(r.prev, 0, 1000, defPrev);
    const cum = clampInt(r.cum, 0, 1000, prev);
    const nota = Math.round(clampNum(r.nota, 0, 10, 0) * 100) / 100;
    // Lançada à mão, a nota mais os pontos a receber não passam de 10 (as vinculadas são recalculadas)
    const maxPts = r.autoGrade === false ? 10 - nota : 10;
    const pts = Math.round(Math.min(maxPts, clampNum(r.pts, 0, 10, 10 - nota)) * 100) / 100;
    const defFalt = Math.round((1 - clampNum(r.freq, 0, 100, 100) / 100) * cum);
    const falt = clampInt(r.falt, 0, 1000, defFalt);
    const prio = PRIO.includes(r.prio) ? r.prio : "Auto";
    const fase = FASE.includes(r.fase) ? r.fase : "Consumindo";
    const autoGrade = typeof r.autoGrade === "boolean" ? r.autoGrade : true;
    return { id: r.id, nota, pts, prev, cum, falt, prio, fase, autoGrade };
};

/** Determina o status normalizado de uma tarefa/avaliação ('pendente' | 'avaliando' | 'avaliada'). */
export const taskStatus = t => {
    if (t && VALID_TASK_STATUS.includes(t.status)) return t.status;
    if (t && t.got != null && t.got !== "" && Number.isFinite(Number(t.got))) return "avaliada";
    if (t && t.done) return "avaliando";
    return "pendente";
};

/** Normaliza e valida todos os campos de uma tarefa/avaliação. */
export const fixTask = t => {
    const isSafeId = typeof t.id === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(t.id);
    const id = isSafeId
        ? t.id
        : "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const subj = t.subj;
    const rawType = String(t.type ?? "").trim().toLowerCase(); //transforma o status de uma atividade em minusculo
    const type = VALID_TASK_TYPES.includes(rawType) ? rawType : "outro";
    const title = String(t.title ?? "").trim().slice(0, 200) || "Atividade";
    const due = typeof t.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : "";
    const pts = Math.round(clampNum(t.pts, 0, 100, 2) * 100) / 100;
    const hasGot = t.got != null && t.got !== "" && Number.isFinite(Number(t.got));
    const got = hasGot ? Math.round(clampNum(t.got, 0, 10, 0) * 100) / 100 : null;
    const eff = Math.round(clampNum(t.eff, 0.5, 500, 1) * 10) / 10;
    let status = taskStatus(t);
    if (hasGot) status = "avaliada";
    else if (status === "avaliada") status = "avaliando";
    const done = status === "avaliando" || status === "avaliada";
    return { id, subj, type, status, title, due, pts, got, eff, done };
};

/**
 * Sanitiza um objeto bruto de estado (vindo do localStorage ou de arquivo JSON importado),
 * garantindo tipos seguros, limites numéricos, allowlists e proteção contra Prototype Pollution.
 */
export function sanitizeState(raw, curKey = KEY) {
    const validCur = Object.prototype.hasOwnProperty.call(CURS, curKey) ? curKey : KEY;
    const def = defaultState(validCur);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return def;
    const cMap = buildCourseMap(validCur);
    const isOld = !(Number(raw.version) >= STATE_VERSION);

    const passed = [...new Set(
        (Array.isArray(raw.passed) ? raw.passed : [])
            .filter(i => typeof i === "string")
            .flatMap(i => i === "TCC" ? ["TCC1", "TCC2"] : [i])
            .filter(i => hasCourse(i, cMap))
    )];
    const electivePlan = [...new Set(
        (Array.isArray(raw.electivePlan) ? raw.electivePlan : [])
            .filter(i => hasCourse(i, cMap))
    )];
    // Aprovada não fica em curso: corrige também estados salvos com a matéria nas duas listas
    const seenCur = new Set(passed);
    const current = (Array.isArray(raw.current) ? raw.current : [])
        .filter(r => r && typeof r === "object" && hasCourse(r.id, cMap) && !seenCur.has(r.id) && seenCur.add(r.id))
        .map(r => fixCur(r, cMap));
    const tasks = (Array.isArray(raw.tasks) ? raw.tasks : [])
        .filter(t => t && typeof t === "object" && hasCourse(t.subj, cMap))
        .map(fixTask);

    const cells = {};
    const rawCells = raw.hor && typeof raw.hor === "object" ? raw.hor.cells : null;
    if (rawCells && typeof rawCells === "object" && !Array.isArray(rawCells)) {
        for (const [k, v] of Object.entries(rawCells)) {
            if (/^[0-4]-[0-4]$/.test(k) && v && typeof v === "object" && !Array.isArray(v)) {
                const cid = hasCourse(v.id, cMap) && !passed.includes(v.id) ? v.id : "";
                const sala = typeof v.sala === "string" ? v.sala.trim().slice(0, 60) : "";
                if (cid || sala) cells[k] = { id: cid, sala };
            }
        }
    }

    const enrollOffers = {};
    if (raw.enrollOffers && typeof raw.enrollOffers === "object" && !Array.isArray(raw.enrollOffers)) {
        for (const [semStr, slots] of Object.entries(raw.enrollOffers)) {
            const sem = parseInt(semStr, 10);
            if (sem >= 1 && sem <= 50 && slots && typeof slots === "object" && !Array.isArray(slots)) {
                enrollOffers[sem] = {};
                for (const [slotKey, cid] of Object.entries(slots)) {
                    if (/^[0-4]-[0-4]$/.test(slotKey) && typeof cid === "string" && hasCourse(cid, cMap)) {
                        enrollOffers[sem][slotKey] = cid;
                    }
                }
            }
        }
    }

    let enrollWeeks = [1];
    if (Array.isArray(raw.enrollWeeks)) {
        enrollWeeks = raw.enrollWeeks
            .map(x => parseInt(x, 10))
            .filter(x => Number.isInteger(x) && x >= 1 && x <= 50);
        if (enrollWeeks.length === 0) enrollWeeks = [1];
        enrollWeeks = [...new Set(enrollWeeks)];
    } else if (raw.enrollOffers && typeof raw.enrollOffers === "object") {
        const keys = Object.keys(raw.enrollOffers).map(x => parseInt(x, 10)).filter(x => x >= 1 && x <= 50);
        if (keys.length > 0) enrollWeeks = [...new Set(keys)].sort((a, b) => a - b);
    }

    const ac = {};
    if (raw.ac && typeof raw.ac === "object" && !Array.isArray(raw.ac)) {
        for (let i = 0; i < AC_MAX_ITEMS; i++) {
            if (raw.ac[i] != null && raw.ac[i] !== "") {
                const val = clampNum(raw.ac[i], 0, 100, 0);
                const isHours = isOld && validCur === "nova" && i === AC_CULTURAL;
                if (val > 0) ac[i] = isHours ? val / 2 : val;
            }
        }
    }

    return {
        version: STATE_VERSION,
        curriculo: validCur,
        passed,
        electivePlan,
        startYear: clampInt(raw.startYear, 2020, 2060, def.startYear),
        startHalf: +raw.startHalf === 1 || +raw.startHalf === 2 ? +raw.startHalf : def.startHalf,
        maxLoad: clampInt(raw.maxLoad, 3, 12, def.maxLoad),
        failRate: clampNum(raw.failRate, 0, 60, def.failRate),
        respectParity: typeof raw.respectParity === "boolean" ? raw.respectParity : def.respectParity,
        acDone: typeof raw.acDone === "boolean" ? raw.acDone : def.acDone,
        expect: clampNum(raw.expect, 30, 95, def.expect),
        scen: +raw.scen === 1 ? 1 : 0,
        hor: { cells },
        enrollOffers,
        enrollWeeks,
        ac,
        acHoras: clampNum(raw.acHoras, 0, 1000, 0),
        tccBase: raw.tccBase === "total" && !isOld ? "total" : "obr",
        curSort: VALID_SORTS_CUR.includes(raw.curSort) ? raw.curSort : def.curSort,
        current,
        tasks,
        cap: clampNum(raw.cap, 1, 10, def.cap),
        weekend: typeof raw.weekend === "boolean" ? raw.weekend : def.weekend,
        trView: VALID_VIEWS_TR.includes(raw.trView) ? raw.trView : def.trView,
        trSort: VALID_SORTS_TR.includes(raw.trSort) ? raw.trSort : def.trSort,
        trFilterSubj: hasCourse(raw.trFilterSubj, cMap) ? raw.trFilterSubj : "",
        trFilterType: ["", ...VALID_TASK_TYPES].includes(raw.trFilterType) ? raw.trFilterType : "",
        trFilterStatus: ["all", "unresolved", ...VALID_TASK_STATUS].includes(raw.trFilterStatus)
            ? raw.trFilterStatus
            : "unresolved",
        savedAt: typeof raw.savedAt === "string" ? raw.savedAt.slice(0, 40) : null
    };
}

/**
 * Valida o esquema formal de um objeto JSON antes de ser aplicado ao estado da aplicação.
 * Verifica a presença de campos estruturais, integridade dos tipos e compatibilidade de currículo.
 *
 * @param {unknown} raw - Dado bruto a validar (tipicamente retornado por JSON.parse).
 * @returns {{ valid: boolean, errors: string[], targetCur: string }}
 */
export function validateStateSchema(raw) {
    const errors = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return {
            valid: false,
            errors: ["O arquivo não contém um objeto JSON válido."],
            targetCur: KEY
        };
    }

    if (raw.version !== undefined && (typeof raw.version !== "number" || !Number.isFinite(raw.version) || raw.version < 1)) {
        errors.push("Campo 'version' inválido: deve ser um número positivo.");
    }

    let targetCur = KEY;
    if (raw.curriculo !== undefined) {
        if (typeof raw.curriculo !== "string" || !raw.curriculo.trim()) {
            errors.push("Campo 'curriculo' inválido: deve ser uma string identificadora do curso.");
        } else if (!Object.prototype.hasOwnProperty.call(CURS, raw.curriculo)) {
            const validCurs = Object.keys(CURS).join(", ");
            errors.push(`Currículo '${raw.curriculo}' desconhecido. Currículos disponíveis: ${validCurs}.`);
        } else {
            targetCur = raw.curriculo;
        }
    }

    const appKeys = [
        "curriculo", "passed", "current", "tasks", "electivePlan",
        "hor", "enrollOffers", "enrollWeeks", "ac", "acHoras", "startYear", "startHalf", "maxLoad"
    ];
    const hasAnyAppKey = appKeys.some(k => Object.prototype.hasOwnProperty.call(raw, k));
    if (!hasAnyAppKey) {
        errors.push("O arquivo JSON não é um backup reconhecido do Fluxograma (campos essenciais não encontrados).");
    }

    if (raw.passed !== undefined && !Array.isArray(raw.passed)) {
        errors.push("Campo 'passed' inválido: deve ser uma lista de códigos de disciplinas.");
    }
    if (raw.electivePlan !== undefined && !Array.isArray(raw.electivePlan)) {
        errors.push("Campo 'electivePlan' inválido: deve ser uma lista de códigos de disciplinas.");
    }

    if (raw.current !== undefined) {
        if (!Array.isArray(raw.current)) {
            errors.push("Campo 'current' inválido: deve ser uma lista de disciplinas em andamento.");
        } else {
            raw.current.forEach((item, idx) => {
                if (!item || typeof item !== "object" || Array.isArray(item)) {
                    errors.push(`Item em 'current[${idx}]' deve ser um objeto com dados da disciplina.`);
                } else if (!item.id || typeof item.id !== "string") {
                    errors.push(`Item em 'current[${idx}]' não possui o identificador 'id' da disciplina.`);
                }
            });
        }
    }

    if (raw.tasks !== undefined) {
        if (!Array.isArray(raw.tasks)) {
            errors.push("Campo 'tasks' inválido: deve ser uma lista de tarefas.");
        } else {
            raw.tasks.forEach((item, idx) => {
                if (!item || typeof item !== "object" || Array.isArray(item)) {
                    errors.push(`Item em 'tasks[${idx}]' deve ser um objeto com dados da tarefa.`);
                } else if (!item.subj || typeof item.subj !== "string") {
                    errors.push(`Item em 'tasks[${idx}]' não possui a matéria 'subj' associada.`);
                }
            });
        }
    }

    if (raw.hor !== undefined) {
        if (typeof raw.hor !== "object" || raw.hor === null || Array.isArray(raw.hor)) {
            errors.push("Campo 'hor' inválido: deve ser um objeto de grade horária.");
        } else if (raw.hor.cells !== undefined && (typeof raw.hor.cells !== "object" || raw.hor.cells === null || Array.isArray(raw.hor.cells))) {
            errors.push("Campo 'hor.cells' inválido: deve ser um mapeamento de horários.");
        }
    }

    if (raw.ac !== undefined && (typeof raw.ac !== "object" || raw.ac === null || Array.isArray(raw.ac))) {
        errors.push("Campo 'ac' inválido: deve ser um objeto de atividades complementares.");
    }

    return {
        valid: errors.length === 0,
        errors,
        targetCur
    };
}
