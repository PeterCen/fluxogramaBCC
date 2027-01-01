/**
 * Módulo de Planejamento de Semestres e Simulação Monte Carlo (planner.js)
 *
 * Responsabilidades:
 * - Determinar paridade de semestres futuros (half, label) e disciplinas pendentes (electivesPlanned, toPlan).
 * - Verificar condições de liberação do TCC (gateH, gateNeed, tccOpen, fitsInTwoTerms) e dos estágios (doneH).
 * - Reunir o conjunto de aprovadas (passedSet).
 * - Executar o planejador guloso por caminho crítico (simulate).
 * - Executar a simulação estocástica de Monte Carlo com 1000 rodadas determinísticas (monte, seed).
 */

import {
    S,
    C,
    CUR,
    OBR,
    EST,
    TCC_IDS,
    OBR_H,
    EL_DEFAULT,
    ELETIVAS,
    anc
} from "./state.js";
import { riskMap, acH, getFinStatus, isFailed } from "./risk.js";

/** Limite de semestres simulados: folgado até para 3 disciplinas por semestre com 60% de falha. */
export const MAX_TERMS = 200;

/** Retorna a paridade (1 = ímpar/1º sem, 2 = par/2º sem) do k-ésimo semestre futuro. */
export const half = k => ((S.startHalf - 1 + k) % 2) + 1;

/** Retorna o rótulo 'ANO/SEM' (ex.: '2026/1') para o k-ésimo semestre planejado. */
export const label = k => {
    const year = S.startYear + Math.floor((S.startHalf - 1 + k) / 2);
    return year + "/" + half(k);
};

/**
 * Seleciona as disciplinas eletivas que ainda faltam cursar para atingir o mínimo exigido pelo curso,
 * priorizando as marcadas pelo usuário em `S.electivePlan` e completando com `EL_DEFAULT`.
 */
export function electivesPlanned(passed) {
    const passedElCount = ELETIVAS.filter(e => passed.has(e)).length;
    const need = Math.max(0, (CUR.eletNeed || 2) - passedElCount);
    const chosen = [];

    S.electivePlan
        .filter(e => !passed.has(e))
        .forEach(e => {
            if (chosen.length < need) chosen.push(e);
        });

    EL_DEFAULT.forEach(e => {
        if (chosen.length < need && !passed.has(e) && !chosen.includes(e)) {
            chosen.push(e);
        }
    });

    return chosen;
}

/** Retorna a lista completa de disciplinas pendentes para conclusão do curso. */
export function toPlan(passed) {
    const plan = OBR.filter(i => !passed.has(i)).concat(electivesPlanned(passed));
    EST.forEach(i => {
        if (!passed.has(i)) plan.push(i);
    });
    TCC_IDS.forEach(t => {
        if (!passed.has(t)) plan.push(t);
    });
    return plan;
}

const sumH = (ids, P) => ids.filter(i => P.has(i)).reduce((acc, i) => acc + C[i].h, 0);

/** Carga cumprida do curso, sem o TCC: obrigatórias, estágios, eletivas exigidas e atividades complementares. */
export const doneH = P => {
    const elet = ELETIVAS.filter(i => P.has(i)).slice(0, CUR.eletNeed || 2);
    return sumH(OBR, P) + sumH(EST, P) + sumH(elet, P) + acH();
};

/** Carga cumprida que conta para liberar o TCC 1, na mesma base de `gateNeed`. */
export const gateH = P => S.tccBase === "obr" ? sumH(OBR, P) : doneH(P);

/** Carga mínima exigida para liberar o TCC 1 (padrão: 75% das obrigatórias, regra do PPC 2022). */
export const gateNeed = () =>
    (CUR.tccPct || 0.75) * (S.tccBase === "obr" ? OBR_H : CUR.totalH);

/** Indica se a disciplina é ofertada num semestre de paridade `par` (eletivas são ofertadas em todos). */
const isOffered = (id, par, respectParity) =>
    !respectParity || !["ob", "tcc", "es"].includes(C[id].kind) || (C[id].sem % 2 ? 1 : 2) === par;

const chainCache = new WeakMap();

/**
 * Semestres da maior cadeia que começa em cada disciplina. Com oferta par/ímpar, duas seguidas da mesma
 * paridade custam 2 semestres, pois a segunda só é ofertada no ano seguinte.
 */
function chainTerms(respectParity) {
    const cache = chainCache.get(CUR) || chainCache.set(CUR, {}).get(CUR);
    if (cache[respectParity]) return cache[respectParity];
    const chain = {};
    const gap = (a, b) => [1, 2].some(par => isOffered(a, par, respectParity) && isOffered(b, 3 - par, respectParity)) ? 1 : 2;
    const visit = id => chain[id] ?? (chain[id] = Math.max(1, ...C[id].kids.map(k => gap(id, k) + visit(k))));
    Object.keys(C).forEach(visit);
    return (cache[respectParity] = chain);
}

/**
 * Indica se tudo o que falta, inclusive o TCC, cabe em dois semestres, o primeiro deles de paridade `par`.
 * Cada pendente vai para o 1º se já pode ser cursada nele, ou para o 2º se os pré-requisitos cabem no 1º.
 */
export function fitsInTwoTerms(P, { par = half(0), maxLoad = S.maxLoad, respectParity = S.respectParity } = {}) {
    const pending = toPlan(P);
    const missing = id => C[id].pre.filter(p => !P.has(p));
    const first = new Set(pending.filter(id => !missing(id).length && isOffered(id, par, respectParity)));
    const second = new Set(pending.filter(id => missing(id).every(p => first.has(p)) && isOffered(id, 3 - par, respectParity)));
    // Só cabem no 1º as que têm dependente pendente, pois ele fica para o 2º
    const needed = new Set(pending.flatMap(missing));

    const onlyFirst = pending.filter(id => needed.has(id) || !second.has(id));
    const onlySecond = pending.filter(id => !first.has(id));
    return onlyFirst.every(id => first.has(id)) &&
        onlyFirst.length <= maxLoad && onlySecond.length <= maxLoad && pending.length <= 2 * maxLoad;
}

/**
 * Verifica se o TCC pode começar, dado o conjunto `P` de disciplinas já aprovadas.
 * `opts` descreve o semestre avaliado (ver `fitsInTwoTerms`); o padrão é o próximo.
 */
export const tccOpen = (P, opts) => CUR.tccRest ? fitsInTwoTerms(P, opts) : gateH(P) >= gateNeed();

/** Carga mínima exigida para liberar os estágios (0 se o curso não exigir). */
export const estNeed = () => (CUR.estMinPct || 0) * CUR.totalH;

/**
 * Indica se a disciplina já foi liberada pelas regras do curso, além dos pré-requisitos: o início do TCC
 * (ver `tccOpen`; a etapa seguinte só depende da anterior) e os estágios. As demais são sempre liberadas.
 */
export function isReleased(id, P, opts) {
    const c = C[id];
    if (c.kind === "es") return estNeed() <= 0 || doneH(P) >= estNeed();
    const startsTcc = c.kind === "tcc" && !c.pre.some(p => C[p].kind === "tcc");
    return !startsTcc || tccOpen(P, opts);
}

/**
 * Retorna o conjunto consolidado de disciplinas aprovadas, incluindo aquelas
 * marcadas como 'Finalizada' na aba 'Cursando agora' (e seus respectivos pré-requisitos).
 */
export function passedSet() {
    const P = new Set(S.passed);
    (S.current || []).forEach(r => {
        if (r.fase === "Finalizada") {
            const fin = getFinStatus(r);
            if (fin && fin.status === "pass") {
                P.add(r.id);
                anc(r.id).forEach(x => P.add(x));
            }
        }
    });
    return P;
}

// Gerador pseudoaleatório determinístico (Mulberry32) para reprodutibilidade do Monte Carlo
let rng = Math.random;
export const seed = () => {
    let a = 12345;
    rng = () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/**
 * Simula a conclusão do curso semestre a semestre usando um algoritmo guloso por caminho crítico.
 * Ordem de escolha: maior cadeia em semestres (`chainTerms`), eletivas por último e, no empate, maior carga,
 * que libera antes o TCC e os estágios.
 *
 * @param {number} fail Probabilidade (0 a 1) de uma disciplina planejada não ser concluída no semestre.
 * @param {number} mode Tratamento das matérias em curso:
 *   0 = assume aprovação em todas;
 *   1 = reprova matérias com risco >= 50%;
 *   2 = sorteia aprovação pelo risco individual usando `rng()`.
 *   Em todos os modos, a matéria finalizada como reprovada volta ao plano.
 * @param {Object} rm Mapa de risco das matérias em curso.
 * @param {Object} [opts] Ajustes opcionais, usados para simular cenários hipotéticos:
 *   `passed` (Set) parte destas aprovadas e ignora as matérias em curso;
 *   `maxLoad` e `respectParity` substituem os valores de `S`;
 *   `deferId` impede que essa matéria seja cursada no primeiro semestre.
 */
export function simulate(fail, mode = 0, rm = riskMap(), opts = {}) {
    const maxLoad = opts.maxLoad || S.maxLoad;
    const respectParity = opts.respectParity !== undefined ? opts.respectParity : S.respectParity;
    const passed = opts.passed ? new Set(opts.passed) : passedSet();
    if (!opts.passed) {
        (S.current || []).forEach(r => {
            if (isFailed(r)) return;
            const p = rm[r.id] ?? 0;
            if (mode === 0 || (mode === 1 && p < 0.5) || (mode === 2 && rng() >= p)) {
                passed.add(r.id);
            }
        });
    }

    const pending = new Set(toPlan(passed));
    const terms = [];
    const chain = chainTerms(respectParity);
    const isElective = id => Number(C[id].kind === "el");
    let k = 0;

    while (pending.size && k < MAX_TERMS) {
        const par = half(k);
        const candidates = [...pending].filter(id => {
            const c = C[id];
            if (k === 0 && id === opts.deferId) return false;
            if (!c.pre.every(p => passed.has(p))) return false;
            return isOffered(id, par, respectParity) && isReleased(id, passed, { par, maxLoad, respectParity });
        }).sort((a, b) => chain[b] - chain[a] || isElective(a) - isElective(b) || C[b].h - C[a].h);

        const take = candidates.slice(0, maxLoad);
        const got = [];
        take.forEach(id => {
            if (fail > 0 && rng() < fail) return;
            got.push(id);
        });

        got.forEach(id => pending.delete(id));
        terms.push({ k, taken: got });
        got.forEach(id => {
            passed.add(id);
        });
        k++;
    }

    return {
        terms,
        n: pending.size ? Infinity : terms.length
    };
}

/**
 * Executa 1000 rodadas de simulação Monte Carlo e retorna a mediana (`med`, cenário provável)
 * e o percentil 90 (`p90`, cenário pessimista).
 */
export function monte(fail) {
    seed();
    const rm = riskMap();
    const results = [];
    for (let i = 0; i < 1000; i++) {
        results.push(simulate(fail, 2, rm).n);
    }
    results.sort((a, b) => a - b);
    return {
        med: results[500],
        p90: results[899]
    };
}
