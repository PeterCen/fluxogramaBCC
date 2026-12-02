/**
 * Curso Ativo e Grafo Curricular (curriculum.js)
 *
 * - Escolhe o curso ativo (parâmetro ?curso=, última escolha salva ou o padrão do manifesto).
 * - Constrói o grafo de disciplinas (C, ORDER, OBR, EST, TCC_IDS) e as colunas do fluxograma.
 * - Calcula ascendentes (anc), descendentes (desc) e a profundidade da cadeia crítica (depth).
 */

import { CURS, DEFAULT_COURSE_KEY } from "./courses.js";

let activeKey = DEFAULT_COURSE_KEY;
try {
    const hasSearch = typeof location !== "undefined" && Boolean(location.search);
    const params = hasSearch ? new URLSearchParams(location.search) : null;
    const urlCurso = params ? params.get("curso") : null;
    if (urlCurso && Object.prototype.hasOwnProperty.call(CURS, urlCurso)) {
        activeKey = urlCurso;
        localStorage.setItem("curriculo-ativo", activeKey);
    } else {
        activeKey = localStorage.getItem("curriculo-ativo") || DEFAULT_COURSE_KEY;
    }
} catch (e) { }

if (!Object.prototype.hasOwnProperty.call(CURS, activeKey)) {
    activeKey = DEFAULT_COURSE_KEY;
}

export let KEY = activeKey;
export let CUR = CURS[KEY];
export let RAW = CUR.raw;
export let LS = CUR.ls;

/** Converte aulas semanais em horas relógio (19 semanas de 50 minutos). */
export const HRS = aulas => aulas * 19 * 50 / 60;

/**
 * Converte uma tupla bruta do JSON do curso em um objeto de disciplina normalizado.
 */
export function entryFromRaw(cur, [id, name, sem, val, ext, pre]) {
    const isHours = cur.unit === "horas";
    const kind = sem === 9
        ? "el"
        : sem === 10
            ? "op"
            : id.startsWith("TCC")
                ? "tcc"
                : id.startsWith("ES")
                    ? "es"
                    : "ob";
    const h = kind === "tcc" ? cur.tccH : (isHours ? val : HRS(val));
    const aulas = isHours ? Math.max(1, Math.round(h * 60 / (19 * 50))) : val;
    return { id, name, sem, aulas, ext: Boolean(ext), pre, h, kind, kids: [] };
}

export const C = {};
export const ORDER = [];
export const OBR = [];
export const EST = [];
export const TCC_IDS = [];
export let HAS_TCC = false;
export let OBR_H = 0;
export const EL_DEFAULT = [];
export const ELETIVAS = [];
export let AC_REQ = CUR.acReq;
export let AC_SEC = CUR.acSections || {};
export let AC = CUR.acItems || [];
export const HEADS = [];
export const depth = {};

const HEADS_WITH_TCC = [
    "1º sem", "2º sem", "3º sem", "4º sem", "5º sem",
    "6º sem", "7º sem", "8º sem", "Eletivas / Optativas", "Conclusão"
];
const HEADS_NO_TCC = [
    "1º sem", "2º sem", "3º sem", "4º sem", "5º sem",
    "6º sem", "7º sem", "8º sem", "Eletivas"
];

/** Reconstrói todas as estruturas do grafo curricular em memória para o curso ativo `CUR`. */
export function rebuildCourseGraph() {
    for (const k of Object.keys(C)) delete C[k];
    ORDER.length = 0;

    RAW.forEach(row => {
        const item = entryFromRaw(CUR, row);
        C[item.id] = item;
        ORDER.push(item.id);
    });
    ORDER.forEach(id => {
        C[id].pre.forEach(p => {
            if (C[p]) C[p].kids.push(id);
        });
    });

    OBR.length = 0;
    OBR.push(...ORDER.filter(i => C[i].kind === "ob"));
    EST.length = 0;
    EST.push(...ORDER.filter(i => C[i].kind === "es"));
    TCC_IDS.length = 0;
    TCC_IDS.push(...ORDER.filter(i => C[i].kind === "tcc"));
    HAS_TCC = TCC_IDS.length > 0;
    OBR_H = OBR.reduce((sum, i) => sum + C[i].h, 0);

    EL_DEFAULT.length = 0;
    EL_DEFAULT.push(...(CUR.eletDef || []));
    ELETIVAS.length = 0;
    ELETIVAS.push(...(CUR.eletivas || []));

    AC_REQ = CUR.acReq;
    AC_SEC = CUR.acSections || {};
    AC = CUR.acItems || [];

    HEADS.length = 0;
    HEADS.push(...(HAS_TCC ? HEADS_WITH_TCC : HEADS_NO_TCC));

    for (const k of Object.keys(depth)) delete depth[k];
    const visit = id => depth[id] ?? (depth[id] = 1 + Math.max(0, ...C[id].kids.map(visit)));
    ORDER.forEach(visit);
}

rebuildCourseGraph();

/** Retorna o índice da coluna visual no fluxograma para uma disciplina. */
export const colOf = c => {
    if (c.kind === "ob" || c.kind === "es") return c.sem - 1;
    if (c.kind === "el" || c.kind === "op") return 8;
    return 9;
};

/** Retorna o conjunto de todos os pré-requisitos diretos e indiretos (ascendentes) de `id`. */
export const anc = id => {
    const visited = new Set();
    const walk = x => C[x].pre.forEach(p => {
        if (!visited.has(p)) {
            visited.add(p);
            walk(p);
        }
    });
    walk(id);
    return visited;
};

/** Retorna o conjunto de todas as disciplinas dependentes diretas e indiretas (descendentes) de `id`. */
export const desc = id => {
    const visited = new Set();
    const walk = x => C[x].kids.forEach(k => {
        if (!visited.has(k)) {
            visited.add(k);
            walk(k);
        }
    });
    walk(id);
    return visited;
};

export const hasCourse = (id, cMap = C) =>
    typeof id === "string" && Object.prototype.hasOwnProperty.call(cMap, id);

export function buildCourseMap(curKey) {
    if (curKey === KEY) return C;
    const cur = CURS[curKey] || CURS[DEFAULT_COURSE_KEY];
    const map = {};
    cur.raw.forEach(row => {
        const item = entryFromRaw(cur, row);
        map[item.id] = item;
    });
    return map;
}

/**
 * Define o curso ativo e reconstrói o grafo curricular. O estado `S` é tratado por `switchCourse()`.
 *
 * @param {string} newKey - Identificador do curso (chave em CURS).
 */
export function setActiveCourse(newKey) {
    if (!Object.prototype.hasOwnProperty.call(CURS, newKey)) {
        throw new Error(`Curso desconhecido: ${newKey}`);
    }
    KEY = newKey;
    CUR = CURS[KEY];
    RAW = CUR.raw;
    LS = CUR.ls;
    rebuildCourseGraph();
}
