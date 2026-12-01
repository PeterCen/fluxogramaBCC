/**
 * Núcleo da Decisão de Inscrição no Semestre (enrollment-core.js)
 *
 * Algoritmos e mudanças de estado, sem DOM, sem interface e sem persistência:
 * - Ofertas por semana e horários das matérias.
 * - Pontuação (impacto na formatura, caminho crítico, dependentes) e conflitos de horário.
 * - Otimização da grade, priorizando a MAIOR QUANTIDADE de matérias sem conflitos.
 * - Aplicação da decisão em S.current ("Cursando agora") e S.hor.cells ("Horários").
 *
 * Quem altera `S` não salva nem redesenha a tela: isso é feito por enrollment-ui.js.
 */

import {
    S,
    C,
    CUR,
    ORDER,
    DIAS,
    HORAS,
    depth,
    desc,
    hasCourse
} from "./state.js";
import { passedSet } from "./planner.js";

/**
 * Estado reativo da interface de tomada de decisão de inscrição.
 */
export const ENROLL_STATE = {
    activeSem: 1,
    search: "",
    filterStatus: "all",
    parity: "odd",
    offered: new Set(),
    slots: {},
    lastCurKey: null,
    lastStartHalf: null,
    analysisRun: false
};

export const ELECTIVES_SEM = 9;

/**
 * Retorna a lista dos semestres regulares ofertados com base no semestre letivo (1 = ímpar, 2 = par).
 * includeElectives: se true, anexa também a semana 9 dedicada a disciplinas eletivas/optativas.
 */
export function getOfferedSemesters(startHalf = S.startHalf, includeElectives = false) {
    const regular = +startHalf === 2 ? [2, 4, 6, 8] : [1, 3, 5, 7];
    return includeElectives ? [...regular, ELECTIVES_SEM] : regular;
}

/**
 * Retorna todos os semestres/turmas de inscrição a serem renderizados (4 regulares + 1 eletivas).
 */
export function getAllEnrollmentSemesters(startHalf = S.startHalf) {
    return getOfferedSemesters(startHalf, true);
}

/**
 * Retorna a lista de semanas ativas cadastradas pelo usuário.
 */
export function getEnrollWeeks() {
    return Array.isArray(S.enrollWeeks) && S.enrollWeeks.length > 0 ? S.enrollWeeks : [1];
}

/**
 * Adiciona uma nova semana de oferta à lista.
 */
export function addEnrollWeek() {
    if (!Array.isArray(S.enrollWeeks)) S.enrollWeeks = [1];
    const maxId = S.enrollWeeks.reduce((m, w) => Math.max(m, parseInt(w, 10) || 0), 0);
    const newId = maxId + 1;
    S.enrollWeeks.push(newId);
    if (!S.enrollOffers) S.enrollOffers = {};
    S.enrollOffers[newId] = {};
}

/**
 * Exclui uma semana de oferta cadastrada.
 */
export function deleteEnrollWeek(weekId) {
    const wid = parseInt(weekId, 10);
    if (!Array.isArray(S.enrollWeeks)) S.enrollWeeks = [1];
    S.enrollWeeks = S.enrollWeeks.filter(w => parseInt(w, 10) !== wid);
    if (S.enrollOffers) delete S.enrollOffers[wid];
    if (S.enrollWeeks.length === 0) {
        S.enrollWeeks = [1];
        if (!S.enrollOffers) S.enrollOffers = {};
        S.enrollOffers[1] = {};
    }
}

/**
 * Converte índice de período (0..4) e dia (0..4) em rótulo amigável (ex.: "Seg 07:10").
 */
export function formatSlotLabel(slotKey) {
    if (!slotKey || typeof slotKey !== "string") return "—";
    const [pStr, dStr] = slotKey.split("-");
    const p = parseInt(pStr, 10);
    const d = parseInt(dStr, 10);
    const dia = DIAS[d] || `Dia ${d}`;
    const hora = (HORAS[p] || "").split("/")[0] || `Horário ${p}`;
    return `${dia} ${hora}`;
}

/**
 * Gera deterministicamente horários padrão sem conflitos internos para um semestre.
 */
export function getDefaultCourseSlots(courseId, cur = CUR) {
    const raw = cur.raw || [];
    const item = raw.find(r => r[0] === courseId);
    if (!item) return ["0-0"];

    const sem = Number(item[2]) || 1;
    const aulas = Number(item[3]) || 2;
    const neededSlots = Math.max(1, Math.min(3, Math.round(aulas / 2)));

    const sameSem = raw.filter(r => Number(r[2]) === sem);
    const posInSem = sameSem.findIndex(r => r[0] === courseId);
    const idx = posInSem >= 0 ? posInSem : 0;

    let offset = 0;
    for (let i = 0; i < idx; i++) {
        const a = Number(sameSem[i][3]) || 2;
        offset += Math.max(1, Math.min(3, Math.round(a / 2)));
    }

    const semBasePeriod = (sem > 4 ? 2 : 0);
    const slots = [];
    for (let s = 0; s < neededSlots; s++) {
        const k = offset + s;
        const d = k % 5;
        const p = (semBasePeriod + Math.floor(k / 5)) % 5;
        slots.push(`${p}-${d}`);
    }

    return [...new Set(slots)];
}

/**
 * Preenche deterministicamente as grades de horários das 4 semanas de oferta.
 */
export function populateDefaultSemesterOffers(semesters = getOfferedSemesters(), cur = CUR) {
    if (!S.enrollOffers) S.enrollOffers = {};
    semesters.forEach(sem => {
        S.enrollOffers[sem] = {};
        const sameSem = (cur.raw || []).filter(r => Number(r[2]) === sem);
        sameSem.forEach(r => {
            const cid = r[0];
            const sls = getDefaultCourseSlots(cid, cur);
            sls.forEach(s => {
                S.enrollOffers[sem][s] = cid;
            });
        });
    });
}

/**
 * Retorna o mapa de matérias e seus respectivos slots cadastrados nas semanas de oferta.
 */
export function getAllOfferedCoursesFromOffers(offers = S.enrollOffers, targetSemesters = null) {
    const slotsByCourse = {};
    if (!offers || typeof offers !== "object") return slotsByCourse;

    const keys = Array.isArray(targetSemesters) && targetSemesters.length > 0
        ? targetSemesters
        : [...new Set([...getEnrollWeeks(), ...Object.keys(offers).map(Number)])];

    keys.forEach(sem => {
        const semGrid = offers[sem] || {};
        for (const [slotKey, cid] of Object.entries(semGrid)) {
            if (cid && hasCourse(cid)) {
                if (!slotsByCourse[cid]) slotsByCourse[cid] = [];
                if (!slotsByCourse[cid].includes(slotKey)) {
                    slotsByCourse[cid].push(slotKey);
                }
            }
        }
    });

    return slotsByCourse;
}

/**
 * Retorna os slots de horário configurados para uma matéria.
 */
export function getCourseSlots(courseId) {
    if (ENROLL_STATE.slots[courseId] && ENROLL_STATE.slots[courseId].length > 0) {
        return ENROLL_STATE.slots[courseId];
    }
    const fromOffers = getAllOfferedCoursesFromOffers();
    if (fromOffers[courseId] && fromOffers[courseId].length > 0) {
        return fromOffers[courseId];
    }
    return getDefaultCourseSlots(courseId);
}

/**
 * Simula determinística de conclusão do curso com ou sem adiamento de uma disciplina.
 */
export function calcGraduationImpact(courseId, passed = passedSet(), options = {}) {
    const maxLoad = options.maxLoad || S.maxLoad || 9;
    const respectParity = options.respectParity !== undefined ? options.respectParity : S.respectParity;

    function runSim(deferId = null) {
        const pSet = new Set(passed);
        const pending = new Set(
            ORDER.filter(id => {
                const c = C[id];
                if (pSet.has(id)) return false;
                return c.kind === "ob" || c.kind === "tcc" || c.kind === "es";
            })
        );

        let k = 0;
        while (pending.size > 0 && k < 40) {
            const par = ((k % 2) === 0 ? 1 : 2);
            const cands = [];

            for (const cid of pending) {
                if (k === 0 && cid === deferId) continue;
                const c = C[cid];
                if (!c.pre.every(p => pSet.has(p))) continue;
                if (respectParity && (c.kind === "ob" || c.kind === "tcc" || c.kind === "es")) {
                    const expectedPar = (c.sem % 2 !== 0) ? 1 : 2;
                    if (expectedPar !== par) continue;
                }
                cands.push(cid);
            }

            cands.sort((a, b) => (depth[b] || 0) - (depth[a] || 0) || C[a].sem - C[b].sem);
            const take = cands.slice(0, maxLoad);

            if (take.length === 0 && pending.size > 0) {
                k++;
                continue;
            }

            take.forEach(cid => {
                pending.delete(cid);
                pSet.add(cid);
            });
            k++;
        }
        return k;
    }

    const normalTerms = runSim(null);
    const deferredTerms = runSim(courseId);
    const deltaTerms = Math.max(0, deferredTerms - normalTerms);

    return { deltaTerms, normalTerms, deferredTerms };
}

/**
 * Calcula a pontuação e os critérios de decisão de inscrição para uma matéria.
 */
export function calcCourseDecisionScore(courseId, passed = passedSet(), options = {}) {
    const c = C[courseId];
    if (!c) {
        return {
            id: courseId,
            score: 0,
            isPassed: false,
            isEligible: false,
            missingPre: [],
            deltaTerms: 0,
            depthVal: 0,
            descCount: 0,
            directUnlocks: [],
            reasons: ["Disciplina inexistente no catálogo"]
        };
    }

    const isPassed = passed.has(courseId);
    const missingPre = c.pre.filter(p => !passed.has(p));
    const isEligible = !isPassed && missingPre.length === 0;

    if (isPassed) {
        return {
            id: courseId,
            c,
            score: 0,
            isPassed: true,
            isEligible: false,
            missingPre: [],
            deltaTerms: 0,
            depthVal: depth[courseId] || 1,
            descCount: desc(courseId).size,
            directUnlocks: [],
            reasons: ["Matéria já concluída no histórico escolar"]
        };
    }

    if (!isEligible) {
        return {
            id: courseId,
            c,
            score: 0,
            isPassed: false,
            isEligible: false,
            missingPre,
            deltaTerms: 0,
            depthVal: depth[courseId] || 1,
            descCount: desc(courseId).size,
            directUnlocks: [],
            reasons: [`Pré-requisitos pendentes: ${missingPre.join(", ")}`]
        };
    }

    const depthVal = depth[courseId] || 1;
    const descSet = desc(courseId);
    const descCount = descSet.size;
    const directKids = c.kids || [];
    const directUnlocks = directKids.filter(k =>
        C[k] && C[k].pre.every(p => p === courseId || passed.has(p))
    );

    const { deltaTerms } = calcGraduationImpact(courseId, passed, options);

    let score = 0;
    const reasons = [];

    if (deltaTerms > 0) {
        score += deltaTerms * 160;
        reasons.push(`Atrasa a formatura em +${deltaTerms} sem. se adiada (+${deltaTerms * 160} pts)`);
    } else {
        reasons.push("Sem impacto direto na data final de formatura");
    }

    score += depthVal * 20;
    reasons.push(`Caminho crítico: profundidade ${depthVal} (+${depthVal * 20} pts)`);

    if (directUnlocks.length > 0) {
        const unlockBonus = directUnlocks.length * 35;
        score += unlockBonus;
        reasons.push(`Destrava no próximo semestre: ${directUnlocks.join(", ")} (+${unlockBonus} pts)`);
    }

    if (descCount > 0) {
        const descBonus = descCount * 8;
        score += descBonus;
        reasons.push(`Cadeia a jusante: ${descCount} matéria(s) (+${descBonus} pts)`);
    }

    if (c.kind === "ob") {
        score += 40;
        reasons.push("Disciplina obrigatória (+40 pts)");
    } else if (c.kind === "tcc" || c.kind === "es") {
        score += 60;
        reasons.push("TCC ou Estágio (+60 pts)");
    } else {
        score += 15;
        reasons.push("Eletiva ou optativa (+15 pts)");
    }

    // Prioridade para matérias de semestres anteriores (mais básicas)
    const semRank = Math.max(0, 10 - Math.min(10, c.sem || 1));
    if (semRank > 0) {
        const semBonus = semRank * 3;
        score += semBonus;
        reasons.push(`Semestre anterior/básico: ${c.sem}º sem (+${semBonus} pts)`);
    }

    return {
        id: courseId,
        c,
        score,
        isPassed: false,
        isEligible: true,
        missingPre: [],
        deltaTerms,
        depthVal,
        descCount,
        directKids,
        directUnlocks,
        reasons
    };
}

/**
 * Algoritmo exato de busca e otimização para encontrar a combinação de matérias sem choques:
 * 1. Prioriza ESTRITAMENTE a MAIOR QUANTIDADE de matérias possíveis (|M|).
 * 2. Em caso de empate na quantidade, desempata pela maior soma de pontuação acadêmica.
 */
export function findMaxCoursesSchedule(eligibleCids, slotsByCourse, maxLoad, scoreMap) {
    const sorted = [...eligibleCids].sort((a, b) =>
        (scoreMap[b] || 0) - (scoreMap[a] || 0) ||
        ((C[a] && C[a].sem) || 99) - ((C[b] && C[b].sem) || 99) ||
        a.localeCompare(b)
    );
    let bestSubset = [];
    let bestCount = 0;
    let bestScore = -1;

    function search(index, currentSubset, occupiedSlots, currentScore) {
        const remaining = sorted.length - index;
        if (currentSubset.length + remaining < bestCount) return;

        if (currentSubset.length >= maxLoad || index === sorted.length) {
            if (
                currentSubset.length > bestCount ||
                (currentSubset.length === bestCount && currentScore > bestScore)
            ) {
                bestCount = currentSubset.length;
                bestScore = currentScore;
                bestSubset = [...currentSubset];
            }
            return;
        }

        const cand = sorted[index];
        const cSlots = slotsByCourse[cand] || [];
        const hasConflict = cSlots.some(s => occupiedSlots.has(s));

        if (!hasConflict && currentSubset.length < maxLoad) {
            cSlots.forEach(s => occupiedSlots.add(s));
            currentSubset.push(cand);
            search(index + 1, currentSubset, occupiedSlots, currentScore + (scoreMap[cand] || 0));
            currentSubset.pop();
            cSlots.forEach(s => occupiedSlots.delete(s));
        }

        search(index + 1, currentSubset, occupiedSlots, currentScore);
    }

    search(0, [], new Set(), 0);
    return bestSubset;
}

/**
 * Detecta conflitos de horário entre as matérias candidatas.
 */
export function analyzeConflicts(candidates, slotsMap = {}) {
    const slotToCourses = {};
    candidates.forEach(cand => {
        const slots = slotsMap[cand.id] || getCourseSlots(cand.id);
        slots.forEach(slotKey => {
            if (!slotToCourses[slotKey]) slotToCourses[slotKey] = [];
            slotToCourses[slotKey].push(cand);
        });
    });

    const conflicts = [];
    for (const [slotKey, list] of Object.entries(slotToCourses)) {
        if (list.length > 1) {
            const sorted = [...list].sort((a, b) =>
                (b.score - a.score) ||
                ((a.c && a.c.sem) || 99) - ((b.c && b.c.sem) || 99) ||
                a.id.localeCompare(b.id)
            );
            const winner = sorted[0];
            const losers = sorted.slice(1);

            losers.forEach(loser => {
                const diffPts = winner.score - loser.score;
                let reason = "";

                if (winner.deltaTerms > loser.deltaTerms) {
                    reason = `${winner.id} evita atraso de +${winner.deltaTerms} sem. na formatura, enquanto ${loser.id} não impacta o prazo.`;
                } else if (winner.depthVal > loser.depthVal) {
                    reason = `${winner.id} está mais profunda no caminho crítico (prof. ${winner.depthVal} vs ${loser.depthVal}).`;
                } else if (winner.directUnlocks.length > loser.directUnlocks.length) {
                    reason = `${winner.id} destrava ${winner.directUnlocks.length} matéria(s) imediatamente, contra ${loser.directUnlocks.length} de ${loser.id}.`;
                } else if (winner.descCount > loser.descCount) {
                    reason = `${winner.id} possui mais dependentes no curso (${winner.descCount} vs ${loser.descCount}).`;
                } else if (winner.c && loser.c && winner.c.sem < loser.c.sem) {
                    reason = `${winner.id} é de um semestre anterior mais básico (${winner.c.sem}º sem vs ${loser.c.sem}º sem de ${loser.id}).`;
                } else if (diffPts > 0) {
                    reason = `${winner.id} possui pontuação acadêmica superior (+${diffPts} pts).`;
                } else {
                    reason = `${winner.id} foi priorizada pelo algoritmo para viabilizar a melhor combinação da grade.`;
                }

                conflicts.push({
                    slotKey,
                    slotLabel: formatSlotLabel(slotKey),
                    winner,
                    loser,
                    diffPts,
                    reason
                });
            });
        }
    }

    return { slotToCourses, conflicts };
}

/**
 * Constrói a recomendação da melhor grade possível sem conflitos de horário,
 * maximizando a quantidade de matérias cursáveis e respeitando maxLoad.
 */
export function buildOptimalSchedule(candidateCourses = null, slotsMap = {}, maxLoad = S.maxLoad || 9) {
    const passed = passedSet();
    const offersSlots = getAllOfferedCoursesFromOffers(S.enrollOffers);

    let courseIds = [];
    const isCustomCandidates = candidateCourses && Array.isArray(candidateCourses) && candidateCourses.length > 0;
    if (isCustomCandidates) {
        courseIds = [...new Set(candidateCourses)];
    } else {
        const fromOffers = Object.keys(offersSlots);
        if (fromOffers.length > 0) {
            courseIds = fromOffers;
        } else {
            courseIds = ORDER.filter(id => !passed.has(id));
        }
    }

    const effectiveSlotsMap = {};
    courseIds.forEach(cid => {
        if (slotsMap && slotsMap[cid] && slotsMap[cid].length > 0) {
            effectiveSlotsMap[cid] = slotsMap[cid];
        } else if (!isCustomCandidates && offersSlots[cid] && offersSlots[cid].length > 0) {
            effectiveSlotsMap[cid] = offersSlots[cid];
        } else {
            effectiveSlotsMap[cid] = getDefaultCourseSlots(cid);
        }
    });

    const evaluatedList = courseIds.map(cid => calcCourseDecisionScore(cid, passed));
    const scoreMap = {};
    evaluatedList.forEach(item => { scoreMap[item.id] = item.score; });

    const eligibleList = evaluatedList.filter(cand => cand.isEligible && !cand.isPassed);
    const eligibleCids = eligibleList.map(item => item.id);

    const optimalCids = findMaxCoursesSchedule(
        eligibleCids,
        effectiveSlotsMap,
        maxLoad,
        scoreMap
    );

    const optimalSet = new Set(optimalCids);
    const recommended = eligibleList.filter(item => optimalSet.has(item.id));
    const weeklyGrid = {};
    const occupiedSlots = new Map();

    recommended.forEach(item => {
        const slots = effectiveSlotsMap[item.id] || [];
        slots.forEach(slotKey => {
            occupiedSlots.set(slotKey, item.id);
            weeklyGrid[slotKey] = item.id;
        });
    });

    const deferred = [];
    eligibleList.forEach(item => {
        if (!optimalSet.has(item.id)) {
            const slots = effectiveSlotsMap[item.id] || [];
            let conflictSlot = null;
            const conflictingWithRec = [];
            const conflictingSlots = [];

            for (const s of slots) {
                if (occupiedSlots.has(s)) {
                    const recId = occupiedSlots.get(s);
                    if (!conflictingWithRec.includes(recId)) {
                        conflictingWithRec.push(recId);
                    }
                    conflictingSlots.push(s);
                    if (!conflictSlot) conflictSlot = s;
                }
            }

            let deferReason = "";
            if (conflictingWithRec.length > 1) {
                deferReason = `Otimização 1 vs ${conflictingWithRec.length}: sua exclusão viabilizou alocar ${conflictingWithRec.length} matérias recomendadas (${conflictingWithRec.join(", ")}), aumentando a quantidade total cursada`;
            } else if (conflictingWithRec.length === 1) {
                deferReason = `Choque de horário no slot ${formatSlotLabel(conflictSlot)} com a disciplina selecionada ${conflictingWithRec[0]}`;
            } else if (recommended.length >= maxLoad) {
                deferReason = `Limite máximo de matérias por semestre atingido (${maxLoad} disciplinas)`;
            } else {
                deferReason = "Não incluída na combinação ótima de horários";
            }

            deferred.push({
                ...item,
                deferReason,
                conflictWith: conflictingWithRec[0] || null,
                conflictingWithRec,
                conflictingSlots,
                conflictSlot
            });
        }
    });

    // Avaliação de trocas multi-matérias (1 vs N): quando cancelar 1 matéria permitiu alocar 2 ou mais matérias
    const tradeoffs = [];
    deferred.forEach(item => {
        if (item.conflictingWithRec && item.conflictingWithRec.length > 1) {
            const gain = item.conflictingWithRec.length - 1;
            tradeoffs.push({
                deferredId: item.id,
                deferredSem: item.c.sem,
                replacedBy: item.conflictingWithRec,
                gainCount: gain,
                slots: item.conflictingSlots.map(formatSlotLabel),
                explanation: `Ao não cursar ${item.id}, foi possível alocar ${item.conflictingWithRec.length} matérias na grade (${item.conflictingWithRec.join(", ")}), gerando um ganho líquido de +${gain} disciplina(s) na semana.`
            });
        }
    });

    const { conflicts } = analyzeConflicts(eligibleList, effectiveSlotsMap);

    const totalAulas = recommended.reduce((sum, item) => sum + (item.c.aulas || 0), 0);
    const totalHoras = recommended.reduce((sum, item) => sum + (item.c.h || 0), 0);
    const avoidedDelays = recommended.reduce((sum, item) => sum + (item.deltaTerms || 0), 0);

    return {
        recommended,
        deferred,
        conflicts,
        tradeoffs,
        weeklyGrid,
        effectiveSlotsMap,
        metrics: {
            recommendedCount: recommended.length,
            maxLoad,
            totalAulas,
            totalHoras: Math.round(totalHoras * 10) / 10,
            avoidedDelays,
            conflictsCount: conflicts.length,
            tradeoffsCount: tradeoffs.length,
            totalOfferedCount: courseIds.length
        }
    };
}

/**
 * Inicializa e sincroniza as ofertas do curso atual de acordo com a paridade selecionada.
 * Mantido para paridade com suítes de testes automatizados e seleções rápidas.
 */
export function populateDefaultOfferings(parity = ENROLL_STATE.parity) {
    ENROLL_STATE.parity = parity;
    ENROLL_STATE.offered.clear();
    const passed = passedSet();

    if (parity === "odd") {
        S.startHalf = 1;
    } else if (parity === "even") {
        S.startHalf = 2;
    }

    const sems = parity === "odd" ? [1, 3, 5, 7] : parity === "even" ? [2, 4, 6, 8] : [1, 2, 3, 4, 5, 6, 7, 8];
    populateDefaultSemesterOffers(sems);

    ORDER.forEach(id => {
        const c = C[id];
        if (passed.has(id)) return;

        if (parity === "all") {
            ENROLL_STATE.offered.add(id);
        } else if (parity === "odd") {
            if (c.kind === "ob" && c.sem % 2 !== 0) {
                ENROLL_STATE.offered.add(id);
            } else if (c.kind === "el" || c.kind === "op" || c.kind === "tcc" || c.kind === "es") {
                ENROLL_STATE.offered.add(id);
            }
        } else if (parity === "even") {
            if (c.kind === "ob" && c.sem % 2 === 0) {
                ENROLL_STATE.offered.add(id);
            } else if (c.kind === "el" || c.kind === "op" || c.kind === "tcc" || c.kind === "es") {
                ENROLL_STATE.offered.add(id);
            }
        }
    });
}

/**
 * Sincroniza os horários das matérias a partir da grade cadastrada em S.hor.cells.
 */
export function syncSlotsFromHor() {
    const H = S.hor.cells || {};
    const map = {};

    for (const [slotKey, cell] of Object.entries(H)) {
        if (cell && cell.id && hasCourse(cell.id)) {
            if (!map[cell.id]) map[cell.id] = [];
            map[cell.id].push(slotKey);
        }
    }

    let count = 0;
    for (const [cid, slots] of Object.entries(map)) {
        ENROLL_STATE.slots[cid] = [...new Set(slots)];
        count++;
    }

    return count;
}

/**
 * Aplica as matérias recomendadas diretamente à aba "Cursando agora" (S.current).
 */
export function applyEnrollmentToCurrent(recommendedList) {
    if (!Array.isArray(recommendedList) || recommendedList.length === 0) {
        return 0;
    }

    const cur = S.current || [];
    const curIds = new Set(cur.map(r => r.id));
    let added = 0;

    recommendedList.forEach(item => {
        if (!curIds.has(item.id)) {
            const defPrev = (C[item.id].aulas || 4) * 19;
            cur.push({
                id: item.id,
                nota: 0,
                pts: 10,
                prev: defPrev,
                cum: 0,
                falt: 0,
                prio: "Auto",
                fase: "Consumindo",
                autoGrade: true
            });
            curIds.add(item.id);
            added++;
        }
    });

    S.current = cur;
    return added;
}

/**
 * Preenche e organiza a grade semanal da aba "Horários" (S.hor.cells) com a recomendação da semana.
 */
export function applyEnrollmentToSchedule(weeklyGrid, cleanOld = true) {
    const keys = Object.keys(weeklyGrid || {});
    if (keys.length === 0) {
        return 0;
    }

    if (!S.hor) S.hor = { cells: {} };
    const oldCells = S.hor.cells || {};
    const newCells = cleanOld ? {} : { ...oldCells };

    keys.forEach(slotKey => {
        const cid = weeklyGrid[slotKey];
        if (cid && hasCourse(cid)) {
            newCells[slotKey] = {
                id: cid,
                sala: (oldCells[slotKey] && oldCells[slotKey].sala) || ""
            };
        }
    });

    S.hor.cells = newCells;
    return keys.length;
}

/**
 * Aplica a decisão completa em `S`: inscreve em "Cursando agora" e organiza os horários semanais.
 * Retorna `null` quando não há matéria recomendada.
 */
export function applyEnrollment(decision) {
    if (!decision || !decision.recommended || decision.recommended.length === 0) {
        return null;
    }

    const added = applyEnrollmentToCurrent(decision.recommended);
    const slots = applyEnrollmentToSchedule(decision.weeklyGrid, true);

    return { added, slots };
}

/**
 * Cadastra (ou libera, quando `cid` é vazio) a matéria de um horário em uma semana de oferta.
 */
export function setEnrollSlot(weekId, slotKey, cid) {
    if (!S.enrollOffers) S.enrollOffers = {};
    if (!S.enrollOffers[weekId]) S.enrollOffers[weekId] = {};

    if (cid) {
        S.enrollOffers[weekId][slotKey] = cid;
    } else {
        delete S.enrollOffers[weekId][slotKey];
    }
}

/**
 * Esvazia todas as semanas de oferta e descarta a análise em andamento.
 */
export function clearEnrollOffers() {
    const weeks = getEnrollWeeks();
    if (!S.enrollOffers) S.enrollOffers = {};
    weeks.forEach(w => { S.enrollOffers[w] = {}; });
    ENROLL_STATE.analysisRun = false;
}

/**
 * Garante ao menos uma semana de oferta, com sua grade, e retira dos horários as matérias que
 * deixaram de ser elegíveis (já concluídas ou com pré-requisito pendente).
 */
export function normalizeEnrollOffers() {
    S.enrollWeeks = getEnrollWeeks();
    if (!S.enrollOffers) S.enrollOffers = {};
    const passed = passedSet();

    S.enrollWeeks.forEach(w => {
        const offers = S.enrollOffers[w] || (S.enrollOffers[w] = {});
        for (const [slotKey, cid] of Object.entries(offers)) {
            if (!hasCourse(cid) || passed.has(cid) || !(C[cid].pre || []).every(p => passed.has(p))) {
                delete offers[slotKey];
            }
        }
    });
}
