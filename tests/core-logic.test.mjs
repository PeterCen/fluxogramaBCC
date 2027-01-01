#!/usr/bin/env node
/**
 * Suíte de Testes Unitários da Lógica Pura de Domínio:
 * - Grafo Curricular e Caminho Crítico (depth, anc, desc)
 * - Cálculo de Risco de Reprovação (risk, riskMap, effPrio, syncSubjectGrades)
 * - Planejador Guloso de Semestres (simulate, electivesPlanned, toPlan, tccOpen, gateH, gateNeed)
 * - Simulação Monte Carlo (monte, seed)
 * - Planejador Guloso de Tarefas/Estudo e Atividades Complementares (planTasks, importance, urgency, prioOf, acCalc)
 */

import test from "node:test";
import assert from "node:assert/strict";

// Mock mínimo de DOM/Browser para importar o módulo script.js em Node.js
function createMockElement(tag = "div") {
    const el = {
        tagName: tag.toUpperCase(),
        id: "",
        className: "",
        value: "",
        checked: false,
        disabled: false,
        textContent: "",
        _innerHTML: "",
        style: {},
        dataset: {},
        attributes: {},
        children: [],
        classList: {
            _set: new Set(),
            add(...cls) { cls.forEach(c => this._set.add(c)); },
            remove(...cls) { cls.forEach(c => this._set.delete(c)); },
            toggle(c, force) {
                const on = force !== undefined ? !!force : !this._set.has(c);
                if (on) this._set.add(c); else this._set.delete(c);
                return on;
            },
            contains(c) { return this._set.has(c); }
        },
        appendChild(child) { this.children.push(child); return child; },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k]; },
        hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
        querySelector() { return createMockElement(); },
        querySelectorAll() { return []; },
        scrollIntoView() {},
        focus() {},
        click() {},
        reset() {}
    };
    Object.defineProperty(el, "innerHTML", {
        get() { return this._innerHTML; },
        set(v) { this._innerHTML = String(v); }
    });
    return el;
}

const elementsById = new Map();
function getMockEl(id) {
    if (!elementsById.has(id)) {
        const el = createMockElement();
        el.id = id;
        elementsById.set(id, el);
    }
    return elementsById.get(id);
}

const storageMap = new Map();
globalThis.localStorage = {
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(k, String(v)); },
    removeItem(k) { storageMap.delete(k); },
    clear() { storageMap.clear(); }
};
globalThis.window = globalThis;
globalThis.location = { reload() {} };
globalThis.alert = () => {};
globalThis.confirm = () => true;
globalThis.document = {
    title: "",
    body: createMockElement("body"),
    getElementById(id) { return getMockEl(id); },
    createElement(tag) { return createMockElement(tag); },
    createElementNS(_ns, tag) { return createMockElement(tag); },
    querySelector() { return createMockElement(); },
    querySelectorAll() { return []; }
};

const script = await import("../assets/js/script.js");
const {
    CURS,
    validateCourseConfig,
    C,
    ORDER,
    OBR,
    depth,
    anc,
    desc,
    defaultState,
    sanitizeState,
    validateStateSchema,
    switchCourse,
    setState,
    getState,
    fixCur,
    syncSubjectGrades,
    half,
    label,
    electivesPlanned,
    risk,
    tccOpen,
    passedSet,
    simulate,
    monte,
    effPrio,
    acCalc,
    importance,
    urgency,
    prioOf,
    prioLbl,
    planTasks,
    EQUIVALENCE_DATA,
    migratePassedDisciplines,
    filterEquivalence,
    calcEquivalenceStats,
    renderCourseOptions
} = await import("../assets/js/script.js");

const {
    getDefaultCourseSlots,
    calcGraduationImpact,
    calcCourseDecisionScore,
    analyzeConflicts,
    buildOptimalSchedule,
    findMaxCoursesSchedule,
    populateDefaultOfferings,
    getOfferedSemesters,
    getAllEnrollmentSemesters,
    getEnrollWeeks,
    addEnrollWeek,
    deleteEnrollWeek,
    ELECTIVES_SEM,
    populateDefaultSemesterOffers,
    applyEnrollment,
    ENROLL_STATE
} = await import("../assets/js/enrollment-core.js");

const actions = await import("../assets/js/actions.js");

function resetState(overrides = {}) {
    return setState({
        ...defaultState("nova"),
        startYear: 2026,
        startHalf: 1,
        maxLoad: 9,
        failRate: 20,
        respectParity: true,
        acDone: false,
        expect: 70,
        ...overrides
    });
}

// ============================================================================
// 1. GRAFO CURRICULAR E CAMINHO CRÍTICO (anc, desc, depth)
// ============================================================================
test("Grafo curricular: ascendentes (anc), descendentes (desc) e profundidade de cadeia (depth)", () => {
    // ALP1 -> ALP2 -> EDA1 -> EDA2 -> IART -> APRM (cadeia de 6 níveis)
    const ancEda2 = anc("EDA2");
    assert.ok(ancEda2.has("EDA1"));
    assert.ok(ancEda2.has("ALP2"));
    assert.ok(ancEda2.has("ALP1"));
    assert.equal(ancEda2.size, 3);

    const descAlp1 = desc("ALP1");
    for (const id of ["ALP2", "POOB", "EDA1", "SOP1", "SOP2", "EDA2", "IART", "APRM"]) {
        assert.ok(descAlp1.has(id), `ALP1 deve ter ${id} como descendente`);
    }

    // Disciplina folha (sem dependentes) tem depth === 1
    assert.equal(depth["APRM"], 1);
    assert.equal(depth["TCC2"], 1);
    assert.equal(depth["TCC1"], 2);
    // ALP1 libera uma cadeia mais longa que disciplinas folha do 1º semestre (ex: COEX)
    assert.ok(depth["ALP1"] > depth["COEX"]);
    assert.equal(depth["COEX"], 1);
});

// ============================================================================
// 2. CÁLCULO DE RISCO DE REPROVAÇÃO (risk, effPrio, syncSubjectGrades)
// ============================================================================
test("Cálculo de risco (risk): reprovação imediata quando faltas ultrapassam 25% das aulas previstas", () => {
    resetState({ expect: 70 });
    // 76 aulas previstas => limite de 25% = 19 faltas
    const okFaltas = risk({ id: "ALP1", nota: 7, pts: 0, prev: 76, cum: 40, falt: 19 });
    assert.equal(okFaltas.limit, 19);
    assert.equal(okFaltas.folga, 0);
    assert.ok(okFaltas.pF < 1);

    // 20 faltas => folga = -1 => pF = 1 e risco total p = 1 (100%)
    const estourado = risk({ id: "ALP1", nota: 10, pts: 0, prev: 76, cum: 40, falt: 20 });
    assert.equal(estourado.folga, -1);
    assert.equal(estourado.pF, 1);
    assert.equal(estourado.p, 1);
});

test("Cálculo de risco (risk): meta de nota atingida (>= 6) vs. impossível atingir 6 sem pontos restantes", () => {
    resetState({ expect: 70 });
    // Nota >= 6 e sem faltas => pN = 0.02 e risco baixo
    const aprovadoNota = risk({ id: "ALP1", nota: 6.5, pts: 3, prev: 76, cum: 38, falt: 0 });
    assert.equal(aprovadoNota.pN, 0.02);
    assert.ok(aprovadoNota.p < 0.05);

    // Nota < 6 (mas >= 4) e pts = 0 => depende exclusivamente da IFA (pN = 1 * 0.75 = 0.75)
    const emNafSemPontos = risk({ id: "ALP1", nota: 5.5, pts: 0, prev: 76, cum: 76, falt: 0 });
    assert.equal(emNafSemPontos.pN, 0.75);

    // Nota < 4 e pts = 0 => nem atinge mínimo de 4.0 para IFA => pN = 1 e risco total p = 1
    const reprovadoNota = risk({ id: "ALP1", nota: 3.5, pts: 0, prev: 76, cum: 76, falt: 0 });
    assert.equal(reprovadoNota.pN, 1);
    assert.equal(reprovadoNota.p, 1);
});

test("Cálculo de risco (risk): redução de 25% pela IFA quando nota máxima possível >= 4 e sensibilidade a expect", () => {
    resetState({ expect: 70 });
    // Caso 1: nota = 2.0, pts = 2.5 => soma = 4.5 >= 4.0 (elegível à IFA, aplica * 0.75)
    // need = 4.0, need/pts = 1.6
    // Caso 2: nota = 1.0, pts = 1.875 => soma = 2.875 < 4.0 (inelegível à IFA), mesmo need/pts = 5.0 / 3.125 = 1.6
    const comNaf = risk({ id: "ALP1", nota: 2.0, pts: 2.5, prev: 76, cum: 38, falt: 0 });
    const semNaf = risk({ id: "ALP1", nota: 0.8, pts: 3.0, prev: 76, cum: 38, falt: 0 }); // soma = 3.8 < 4, need/pts = 5.2/3 = 1.73
    assert.ok(comNaf.pN <= 0.75, "Quando nota + pts >= 4, a IFA limita pN em no máximo 0.75");
    assert.ok(semNaf.pN > 0.75, "Quando nota + pts < 4, não há desconto de IFA");

    // Aumentar a expectativa de aproveitamento do aluno reduz o risco por nota
    resetState({ expect: 40 });
    const rBaixaExp = risk({ id: "ALP1", nota: 3.0, pts: 5.0, prev: 76, cum: 38, falt: 0 });
    resetState({ expect: 90 });
    const rAltaExp = risk({ id: "ALP1", nota: 3.0, pts: 5.0, prev: 76, cum: 38, falt: 0 });
    assert.ok(rAltaExp.pN < rBaixaExp.pN, "Maior expectativa de aproveitamento deve resultar em menor risco por nota");
});

test("Prioridade efetiva (effPrio) e sincronização de notas de avaliações (syncSubjectGrades)", () => {
    resetState({
        expect: 70,
        current: [
            fixCur({ id: "ALP1", nota: 7, pts: 3, prev: 76, cum: 38, falt: 0, prio: "Auto" }), // seguro (< 15%) -> Baixa
            fixCur({ id: "CLC1", nota: 2.5, pts: 5, prev: 76, cum: 38, falt: 6, prio: "Auto" }), // intermediário (15%..75%) -> Alta
            fixCur({ id: "BDD1", nota: 1, pts: 0, prev: 76, cum: 76, falt: 0, prio: "Auto" }) // perdido (100%) -> Baixa
        ]
    });
    const cur = getState().current;
    assert.equal(effPrio(cur[0]), "Baixa");
    assert.equal(effPrio(cur[1]), "Alta");
    assert.equal(effPrio(cur[2]), "Baixa");

    // Teste de syncSubjectGrades: só atividades 'avaliada' entram em r.nota; 'avaliando' e 'pendente' ficam em r.pts
    resetState({
        current: [fixCur({ id: "ALP1", nota: 0, pts: 10, autoGrade: true })],
        tasks: [
            { id: "t1", subj: "ALP1", type: "Prova", status: "avaliada", title: "P1", due: "2026-04-10", pts: 4, got: 3.2, eff: 4, done: true },
            { id: "t2", subj: "ALP1", type: "Trabalho", status: "avaliando", title: "T1", due: "2026-05-10", pts: 3, got: null, eff: 3, done: true },
            { id: "t3", subj: "ALP1", type: "Prova", status: "pendente", title: "P2", due: "2026-06-10", pts: 3, got: null, eff: 5, done: false }
        ]
    });
    syncSubjectGrades();
    const alp1 = getState().current[0];
    assert.equal(alp1.nota, 3.2);
    assert.equal(alp1.pts, 6.0); // 3 pts avaliando + 3 pts pendente
});

// ============================================================================
// 3. PLANEJADOR GULOSO DE SEMESTRES (simulate, electivesPlanned, tccOpen)
// ============================================================================
test("Planejador guloso (simulate): curso do zero respeita pré-requisitos, paridade par/ímpar, maxLoad e regra do TCC", () => {
    resetState({
        startYear: 2026,
        startHalf: 1,
        maxLoad: 8,
        respectParity: true,
        passed: [],
        electivePlan: ["TPRO", "INFR"]
    });

    const res = simulate(0, 0);
    assert.ok(Number.isFinite(res.n) && res.n >= 8, `Curso completo deve levar ao menos 8 semestres (calculado: ${res.n})`);

    const seenPassed = new Set();
    let tcc1Term = null;
    let tcc2Term = null;

    res.terms.forEach((term, idx) => {
        const semParity = half(term.k); // 1 (ímpar) ou 2 (par)
        assert.ok(term.taken.length <= 8, `Semestre ${idx} excedeu maxLoad=8 (${term.taken.length})`);

        // Verifica que todas as matérias agendadas neste período já tinham seus pré-requisitos concluídos ANTES deste período
        for (const id of term.taken) {
            const c = C[id];
            for (const pre of c.pre) {
                assert.ok(
                    seenPassed.has(pre),
                    `Disciplina ${id} foi alocada no período ${idx + 1} (${label(term.k)}) antes de seu pré-requisito ${pre}`
                );
            }
            if (c.kind === "ob" || c.kind === "tcc") {
                const expectedParity = (c.sem % 2) ? 1 : 2;
                assert.equal(
                    semParity,
                    expectedParity,
                    `Disciplina ${id} (sem ${c.sem}) foi alocada em semestre com paridade incorreta (${semParity})`
                );
            }
            if (id === "TCC1") tcc1Term = idx;
            if (id === "TCC2") tcc2Term = idx;
        }

        // Após o término do semestre, registra aprovações
        term.taken.forEach(id => seenPassed.add(id));
    });

    assert.ok(tcc1Term !== null && tcc2Term !== null, "TCC1 e TCC2 devem ser alocados no plano");
    assert.ok(tcc2Term > tcc1Term, "TCC2 só pode ser cursado após a conclusão do TCC1");
});

test("Planejador guloso: escolha de eletivas (electivesPlanned) e liberação de TCC (tccOpen)", () => {
    resetState({ electivePlan: ["TCOM"] });
    // Nenhuma eletiva aprovada: usa TCOM (escolhida) + 1ª eletiva padrão (TPRO)
    const plan0 = electivesPlanned(new Set());
    assert.deepEqual(plan0, ["TCOM", "TPRO"]);

    // 1 eletiva já aprovada (TPRO): precisa de apenas mais 1 (TCOM)
    const plan1 = electivesPlanned(new Set(["TPRO"]));
    assert.deepEqual(plan1, ["TCOM"]);

    // 2 eletivas já aprovadas: não planeja mais nenhuma
    const plan2 = electivesPlanned(new Set(["TPRO", "INFR"]));
    assert.deepEqual(plan2, []);

    // Regra dos 75% do TCC: com 0 matérias aprovadas, TCC está bloqueado
    assert.equal(tccOpen(new Set()), false);
    // Com todas as obrigatórias aprovadas, gateH >= gateNeed (75%) => TCC liberado
    assert.equal(tccOpen(new Set(OBR)), true);
});

test("Planejador guloso: diferença entre mode=0 (otimista) e mode=1 (reprova risco >= 50%) para matérias em curso", () => {
    // Quase formando: falta apenas APRM (8º sem, ímpar=0 -> par) e TCC2, e APRM está sendo cursada agora
    const allExceptAprmAndTcc2 = ORDER.filter(id => id !== "APRM" && id !== "TCC2" && C[id].kind !== "op");
    resetState({
        startYear: 2026,
        startHalf: 2, // próximo semestre é 2026/2 (par, onde APRM e TCC2 são ofertados)
        passed: allExceptAprmAndTcc2,
        acDone: true,
        current: [
            // APRM em curso, mas com 25 faltas (estourou limite => risco = 100% >= 50%)
            fixCur({ id: "APRM", nota: 8, pts: 2, prev: 76, cum: 50, falt: 25 })
        ]
    });

    // No mode 0, assume que passa em APRM agora => no próximo semestre (2026/2) só falta TCC2
    const simMode0 = simulate(0, 0);
    assert.deepEqual(simMode0.terms[0].taken, ["TCC2"]);

    // No mode 1, como APRM tem risco >= 50%, considera que reprova em APRM => precisa refazer APRM junto com TCC2
    const simMode1 = simulate(0, 1);
    assert.ok(simMode1.terms[0].taken.includes("APRM"), "No mode 1, matéria em curso com risco >= 50% deve voltar ao plano");
    assert.ok(simMode1.terms[0].taken.includes("TCC2"));
});

test("A busca da melhor grade é exata e rápida (#89)", () => {
    let x = 9;
    const rnd = n => { x = (x * 48271) % 2147483647; return x % n; };
    // Comparação com todas as combinações possíveis, em casos sorteados
    for (let caso = 0; caso < 300; caso++) {
        const ids = Array.from({ length: 3 + rnd(8) }, (_, i) => `X${i}`);
        const limite = 2 + rnd(5);
        const slots = {};
        const pontos = {};
        ids.forEach(id => {
            slots[id] = [...new Set(Array.from({ length: 1 + rnd(3) }, () => `s${rnd(10)}`))];
            pontos[id] = rnd(300);
        });
        const avalia = grade => {
            const usados = grade.flatMap(id => slots[id]);
            return new Set(usados).size < usados.length ? [0, 0] : [grade.length, grade.reduce((s, id) => s + pontos[id], 0)];
        };
        let melhor = [0, 0];
        for (let m = 0; m < 2 ** ids.length; m++) {
            const grade = ids.filter((_, i) => m >> i & 1);
            if (grade.length > limite) continue;
            const [n, p] = avalia(grade);
            if (n > melhor[0] || (n === melhor[0] && p > melhor[1])) melhor = [n, p];
        }
        assert.deepEqual(avalia(findMaxCoursesSchedule(ids, slots, limite, pontos)), melhor, `caso ${caso}`);
    }

    // 54 matérias de 2 horários em 3 turmas: levava segundos. O limite é folgado, para máquinas ocupadas
    const ids = Array.from({ length: 54 }, (_, i) => `M${i}`);
    const slots = Object.fromEntries(ids.map((id, i) => [id, [(2 * i) % 25, (2 * i + 1) % 25].map(k => `${k % 5}-${Math.floor(k / 5)}`)]));
    const inicio = performance.now();
    assert.equal(findMaxCoursesSchedule(ids, slots, 12, Object.fromEntries(ids.map((id, i) => [id, 100 + (i * 37) % 200]))).length, 12);
    assert.ok(performance.now() - inicio < 1000, `levou ${Math.round(performance.now() - inicio)} ms`);
});

test("A Inscrição só recomenda TCC e estágio já liberados, e explica o motivo (#88)", () => {
    const decide = (id, outra) => {
        const r = buildOptimalSchedule([id, outra], { [id]: ["0-0"], [outra]: ["0-1"] });
        const item = calcCourseDecisionScore(id);
        return { rec: r.recommended.map(x => x.id), elegivel: item.isEligible, motivo: item.reasons[0] };
    };
    const fechado = (d, outra, texto) => {
        assert.deepEqual([d.rec, d.elegivel], [[outra], false]);
        assert.ok(d.motivo.includes(texto), d.motivo);
    };

    // PPC 2022: 75% da carga das obrigatórias. Até o 4º semestre são 100 das 196 aulas (51%)
    resetState();
    fechado(decide("TCC1", "ALP1"), "ALP1", "75% (você tem 0%) da carga das disciplinas obrigatórias");
    const ate = n => OBR.filter(i => C[i].sem <= n);
    const aulas = ids => ids.reduce((s, i) => s + C[i].aulas, 0);
    resetState({ passed: ate(4) });
    fechado(decide("TCC1", "TPRO"), "TPRO", `você tem ${Math.floor(aulas(ate(4)) / 196 * 100)}%`);
    resetState({ passed: ate(7) });
    assert.ok(aulas(ate(7)) >= 147);
    assert.deepEqual(decide("TCC1", "TPRO").rec.sort(), ["TCC1", "TPRO"]);
    // A 2ª etapa só depende da 1ª
    resetState({ passed: ["TCC1"] });
    assert.equal(calcCourseDecisionScore("TCC2").isEligible, true);

    try {
        switchCourse("antiga");
        setState({ ...defaultState("antiga"), startHalf: 1 });
        fechado(decide("TCC1", "AP1C1"), "AP1C1", "dois próximos semestres");

        switchCourse("pedagogia");
        setState({ ...defaultState("pedagogia"), startHalf: 1 });
        fechado(decide("ES5", "HED1"), "HED1", "35% (você tem 0%) da carga total");
        setState({ ...defaultState("pedagogia"), startHalf: 1, passed: ate(4) });
        assert.ok(decide("ES5", "PRA1").rec.includes("ES5"), "35% já cumpridos");
    } finally {
        switchCourse("nova");
    }
});

test("A previsão é finita nas configurações mais extremas (#86)", () => {
    try {
        for (const curso of Object.keys(CURS)) {
            switchCourse(curso);
            for (const startHalf of [1, 2]) {
                setState({ ...defaultState(curso), startYear: 2026, startHalf, maxLoad: 3, failRate: 60 });
                const { med, p90 } = monte(0.6);
                assert.ok(Number.isFinite(p90) && p90 >= med && med >= simulate(0, 0).n, `${curso}: ${med} e ${p90}`);
            }
        }
    } finally {
        switchCourse("nova");
    }
});

test("O plano mínimo considera a oferta par/ímpar e a carga que libera o TCC (#85)", () => {
    // Situação em que a regra anterior dava 9 semestres, embora houvesse um plano de 8
    resetState({
        startHalf: 2, maxLoad: 6,
        passed: ["AROC", "LMON", "EXT2", "ALGL", "TECO", "QSOF", "ALP1", "COEX", "ICCO", "MDIS", "ALP2", "GEPN",
            "INGL", "EDA1", "LPRO", "ACAL", "SOP1", "GEPR"]
    });
    assert.equal(simulate(0, 0).n, 8);

    // O plano respeita as regras: pré-requisitos, oferta e limite por semestre
    const P = new Set(getState().passed);
    for (const { k, taken } of simulate(0, 0).terms) {
        assert.ok(taken.length <= 6);
        for (const id of taken) {
            assert.ok(C[id].pre.every(p => P.has(p)), `pré-requisitos de ${id}`);
            if (C[id].kind !== "el") assert.equal(C[id].sem % 2 ? 1 : 2, half(k), `oferta de ${id}`);
        }
        taken.forEach(id => P.add(id));
    }
    assert.equal(script.toPlan(P).length, 0);
});

test("Matéria finalizada não conta aulas nem pontos futuros no risco (#84)", () => {
    const p = dados => risk({ id: "ALP1", prev: 76, cum: 76, falt: 0, pts: 0, fase: "Finalizada", ...dados }).p;
    resetState();
    assert.equal(p({ nota: 5, pts: 5 }), 0.75, "em IFA, com pontos que sobraram no campo");
    assert.equal(p({ nota: 5 }), 0.75, "em IFA, sem pontos");
    assert.equal(p({ nota: 5, cum: 40, falt: 5 }), 0.75, "aulas previstas que não foram dadas não contam");
    assert.equal(p({ nota: 3, pts: 7 }), 1, "abaixo de 4,0");
    assert.equal(p({ nota: 8, cum: 40, falt: 11 }), 1, "frequência de 72,5%");
    assert.ok(p({ nota: 5, pts: 5, fase: "Consumindo" }) < 0.01, "em andamento não muda");

    // A previsão com "reprovo com risco >= 50%" passa a considerar a matéria em IFA
    resetState({ failRate: 0, current: [fixCur({ id: "ALP1", nota: 5, cum: 76, fase: "Finalizada" })] });
    assert.equal(getState().current[0].pts, 5);
    assert.ok(simulate(0, 1).terms[0].taken.includes("ALP1"));
    assert.ok(!simulate(0, 0).terms.some(t => t.taken.includes("ALP1")), "o cenário mínimo supõe a aprovação");
});

test("Matéria finalizada como reprovada volta ao plano em todos os cenários", () => {
    // Falta só APRM (8º semestre, par), finalizada com nota 1; os 9 pontos restantes não contam mais
    const cenario = fase => resetState({
        startHalf: 2,
        failRate: 0,
        acDone: true,
        passed: ORDER.filter(id => id !== "APRM" && C[id].kind !== "op"),
        current: [{ id: "APRM", nota: 1, pts: 9, fase }]
    });

    cenario("Finalizada");
    assert.equal(script.riskMap().APRM, 1, "a reprovação já aconteceu");
    for (const mode of [0, 1, 2]) {
        assert.deepEqual(simulate(0, mode).terms.map(t => t.taken), [["APRM"]], `mode ${mode}`);
    }
    assert.deepEqual(monte(0), { med: 1, p90: 1 });

    // Ainda em andamento, o cenário otimista continua supondo a aprovação
    cenario("Consumindo");
    assert.equal(simulate(0, 0).n, 0);
    assert.ok(script.riskMap().APRM < 0.5);
});

test("Planejador guloso: curso 100% concluído retorna 0 semestres restantes", () => {
    const allRequired = [...OBR, "TPRO", "INFR", "TCC1", "TCC2"];
    resetState({ passed: allRequired, acDone: true });
    const sim = simulate(0, 0);
    assert.equal(sim.n, 0);
    assert.equal(sim.terms.length, 0);
});

// ============================================================================
// 4. SIMULAÇÃO MONTE CARLO (monte, seed)
// ============================================================================
test("Monte Carlo (monte): determinismo do PRNG (seed) e monotonicidade com a taxa de falha", () => {
    resetState({
        startYear: 2026,
        startHalf: 1,
        maxLoad: 8,
        respectParity: true,
        passed: ["ALP1", "COEX", "EDG1", "FADM", "FMAT", "ICCO", "MDIS"]
    });

    // Determinismo: duas execuções seguidas com a mesma taxa devem retornar valores idênticos
    const mc1 = monte(0.2);
    const mc2 = monte(0.2);
    assert.deepEqual(mc1, mc2, "Monte Carlo deve ser 100% determinístico para o mesmo estado");

    // Com taxa de falha 0% e sem matérias em curso com risco, med e p90 coincidem com o plano mínimo
    const minPlan = simulate(0, 0).n;
    const mcZero = monte(0);
    assert.equal(mcZero.med, minPlan);
    assert.equal(mcZero.p90, minPlan);

    // Monotonicidade: 0% <= 20% <= 45% de falha, e sempre p90 >= med >= minPlan
    const mcHigh = monte(0.45);
    assert.ok(mc1.med >= minPlan, `Mediana (${mc1.med}) deve ser >= mínimo (${minPlan})`);
    assert.ok(mc1.p90 >= mc1.med, `P90 (${mc1.p90}) deve ser >= mediana (${mc1.med})`);
    assert.ok(mcHigh.med >= mc1.med, `Mediana com 45% de falha (${mcHigh.med}) deve ser >= mediana com 20% (${mc1.med})`);
    assert.ok(mcHigh.p90 >= mc1.p90, `P90 com 45% de falha (${mcHigh.p90}) deve ser >= P90 com 20% (${mc1.p90})`);
});

// ============================================================================
// 5. PLANEJADOR DE ESTUDO / TAREFAS E ATIVIDADES COMPLEMENTARES
// ============================================================================
test("Planejador de tarefas (importance, urgency, prioOf, planTasks) e Atividades Complementares (acCalc)", () => {
    resetState({
        cap: 3,
        weekend: false,
        current: [fixCur({ id: "ALP1", nota: 4, pts: 6, prev: 76, cum: 38, falt: 2 })],
        tasks: [
            { id: "t_urg", subj: "ALP1", type: "Prova", status: "pendente", title: "Prova Urgente", due: "2099-12-10", pts: 5, got: null, eff: 6, done: false },
            { id: "t_leve", subj: "ALP1", type: "Trabalho", status: "pendente", title: "Lista Leve", due: "2099-12-20", pts: 1, got: null, eff: 2, done: false }
        ]
    });

    const [tUrg, tLeve] = getState().tasks;
    const refDate = new Date(2099, 11, 8); // 2 dias antes de t_urg
    assert.ok(importance(tUrg) > importance(tLeve), "Tarefa valendo 5 pts deve ter maior importância que tarefa de 1 pt");
    assert.ok(urgency(tUrg, refDate, tUrg.eff) > urgency(tLeve, refDate, tLeve.eff), "Tarefa com prazo mais próximo e maior esforço deve ser mais urgente");
    assert.ok(prioOf(tUrg, refDate, tUrg.eff) > prioOf(tLeve, refDate, tLeve.eff));
    assert.deepEqual(prioLbl(75), ["Crítica", "r"]);
    assert.deepEqual(prioLbl(55), ["Alta", "y"]);
    assert.deepEqual(prioLbl(35), ["Média", "b"]);
    assert.deepEqual(prioLbl(15), ["Baixa", "g"]);

    // Verifica que planTasks aloca todas as horas das tarefas pendentes respeitando cap=3h/dia e sem finais de semana (weekend=false)
    const plan = planTasks();
    assert.ok(plan.t_urg && plan.t_leve);
    for (const p of [plan.t_urg, plan.t_leve]) {
        let sumH = 0;
        for (const [ymdStr, h] of Object.entries(p.plan)) {
            assert.ok(h <= 3, `Horas no dia ${ymdStr} (${h}) não podem exceder cap=3`);
            const [y, m, d] = ymdStr.split("-").map(Number);
            const dow = new Date(y, m - 1, d).getDay();
            assert.ok(dow !== 0 && dow !== 6, `Com weekend=false, não deve alocar estudo em fim de semana (${ymdStr})`);
            sumH += h;
        }
        assert.equal(sumH, p.t.eff, `Todas as ${p.t.eff}h da tarefa ${p.t.id} devem ser alocadas`);
    }

    // Verifica cálculo de Atividades Complementares (Anexo III): Grupo A compartilha teto de 40h
    resetState({
        ac: {
            0: 1, // Artigo internacional: 40h (Grupo A)
            1: 1, // Artigo nacional: 30h (Grupo A) -> somaria 70h no Grupo A, mas teto do grupo é 40h!
            5: 2  // Iniciação científica: 2 * 25h = 50h (fora do Grupo A, teto próprio de 50h)
        }
    });
    const acRes = acCalc();
    assert.equal(acRes.g.A.ob, 70);
    assert.equal(acRes.g.A.ct, 40, "Grupo A deve limitar as horas contabilizadas em 40h");
    assert.equal(acRes.tot, 90, "Total contabilizado deve ser 40h (Grupo A) + 50h (IC) = 90h");
});

// ============================================================================
// 6. ARQUITETURA ORIENTADA A DADOS (1 JSON POR CURSO: BCC NOVA, ANTIGA, PEDAGOGIA)
// ============================================================================
test("Catálogo de cursos orientado a dados (CURS, validateCourseConfig e sanitizeState multi-curso)", () => {
    assert.ok(CURS.nova && CURS.antiga && CURS.pedagogia, "Catálogo deve carregar os JSONs de nova, antiga e pedagogia");
    assert.equal(CURS.nova.unit, "aulas");
    assert.equal(CURS.pedagogia.unit, "horas");
    assert.equal(CURS.pedagogia.totalH, 3200.3);
    assert.equal(CURS.pedagogia.estMinPct, 0.35);

    // Sanitização de estado para o curso de Pedagogia (usando disciplinas do JSON de Pedagogia)
    const pedState = sanitizeState({
        curriculo: "pedagogia",
        passed: ["HED1", "LIB1", "DISCIPLINA_INEXISTENTE"],
        electivePlan: ["REIE", "INVALIDA"],
        current: [{ id: "LIB2", nota: 7.5 }]
    }, "pedagogia");
    assert.equal(pedState.curriculo, "pedagogia");
    assert.deepEqual(pedState.passed, ["HED1", "LIB1"]);
    assert.deepEqual(pedState.electivePlan, ["REIE"]);
    assert.equal(pedState.current.length, 1);
    assert.equal(pedState.current[0].id, "LIB2");
    assert.equal(pedState.current[0].prev, 38); // LIB2 = 33.3h -> 2 aulas/sem * 19 sem = 38 aulas

    // Validação de schema para adição de novos cursos via JSON
    const novoCurso = validateCourseConfig({
        id: "ads-2026",
        title: "Tecnologia em Análise e Desenvolvimento de Sistemas",
        totalH: 2000,
        unit: "horas",
        raw: [
            ["ALG1", "Algoritmos", 1, 66.7, 0, []],
            ["WEB1", "Desenvolvimento Web", 2, 66.7, 0, ["ALG1"]]
        ]
    });
    assert.equal(novoCurso.id, "ads-2026");
    assert.equal(novoCurso.raw.length, 2);
    assert.throws(() => validateCourseConfig({ id: "invalido sem raw", raw: [] }));
});

test("Validação de esquema de estado JSON (validateStateSchema)", () => {
    // 1. JSON válido padrão
    const validState = {
        version: 1,
        curriculo: "nova",
        passed: ["ALP1", "CAL1"],
        current: [{ id: "ED1", nota: 7 }],
        tasks: [{ id: "t1", subj: "ED1", title: "Lista 1" }]
    };
    const resValid = validateStateSchema(validState);
    assert.equal(resValid.valid, true);
    assert.equal(resValid.errors.length, 0);
    assert.equal(resValid.targetCur, "nova");

    // 2. Não-objeto ou array
    assert.equal(validateStateSchema(null).valid, false);
    assert.equal(validateStateSchema("string").valid, false);
    assert.equal(validateStateSchema([1, 2, 3]).valid, false);

    // 3. Currículo desconhecido
    const resBadCur = validateStateSchema({ curriculo: "eng-aeroespacial", passed: [] });
    assert.equal(resBadCur.valid, false);
    assert.ok(resBadCur.errors.some(e => e.includes("Currículo 'eng-aeroespacial' desconhecido")));

    // 4. Versão inválida
    const resBadVer = validateStateSchema({ curriculo: "nova", version: -5 });
    assert.equal(resBadVer.valid, false);
    assert.ok(resBadVer.errors.some(e => e.includes("Campo 'version' inválido")));

    // 5. JSON aleatório sem relação com a aplicação
    const resRandom = validateStateSchema({ foo: "bar", baz: 123 });
    assert.equal(resRandom.valid, false);
    assert.ok(resRandom.errors.some(e => e.includes("campos essenciais não encontrados")));

    // 6. Coleções com tipos incorretos
    const resBadTypes = validateStateSchema({
        curriculo: "nova",
        passed: "ALP1",
        current: "ED1",
        tasks: { id: "t1" },
        electivePlan: 42
    });
    assert.equal(resBadTypes.valid, false);
    assert.equal(resBadTypes.errors.length, 4);

    // 7. Elementos internos malformados
    const resBadItems = validateStateSchema({
        curriculo: "nova",
        current: ["ALP1", { nota: 8 }],
        tasks: [{ title: "Sem matéria" }]
    });
    assert.equal(resBadItems.valid, false);
    assert.ok(resBadItems.errors.some(e => e.includes("current[0]")));
    assert.ok(resBadItems.errors.some(e => e.includes("current[1]")));
    assert.ok(resBadItems.errors.some(e => e.includes("tasks[0]")));
});

test("Alternância reativa de curso em tempo de execução sem reload (switchCourse)", () => {
    // Alterna para Pedagogia dinamicamente
    const pedState = switchCourse("pedagogia");
    assert.equal(pedState.curriculo, "pedagogia");
    assert.equal(script.KEY, "pedagogia");
    assert.equal(script.CUR.id, "pedagogia");
    assert.equal(C.HED1.name, "História da Educação 1");
    assert.equal(ORDER.includes("HED1"), true);
    assert.equal(ORDER.includes("ALP1"), false);
    assert.equal(script.HAS_TCC, false); // Pedagogia não tem TCC no grafo

    // Alterna de volta para Ciência da Computação (nova)
    const novaState = switchCourse("nova");
    assert.equal(novaState.curriculo, "nova");
    assert.equal(script.KEY, "nova");
    assert.equal(script.CUR.id, "nova");
    assert.equal(C.ALP1.name, "Algoritmos e Programação 1");
    assert.equal(ORDER.includes("ALP1"), true);
    assert.equal(ORDER.includes("HED1"), false);
    assert.equal(script.HAS_TCC, true);

    // Lança erro caso receba curso inexistente
    assert.throws(() => switchCourse("curso-inexistente"), /Curso desconhecido/);
});

test("Paridade entre matrizes de extração (scripts/raw_*.js) e JSON puro (assets/data/courses/*.json)", async () => {
    const { RAW_NOVA } = await import("../scripts/raw_new.js");
    const { RAW_ANTIGA } = await import("../scripts/raw_old.js");

    // BCC 2022
    assert.equal(RAW_NOVA.length, CURS.nova.raw.length);
    RAW_NOVA.forEach((expected, idx) => {
        const actual = CURS.nova.raw[idx];
        assert.deepEqual(actual, expected, `Disciplina ${expected[0]} deve ser idêntica no JSON puro`);
    });

    // BCC 2018
    assert.equal(RAW_ANTIGA.length, CURS.antiga.raw.length);
    RAW_ANTIGA.forEach((expected, idx) => {
        const actual = CURS.antiga.raw[idx];
        assert.deepEqual(actual, expected, `Disciplina ${expected[0]} deve ser idêntica no JSON puro`);
    });
});

// ============================================================================
// 10. MATRIZ OFICIAL DE EQUIVALÊNCIA E MIGRAÇÃO DE DISCIPLINAS
// ============================================================================
test("Integridade e consistência da matriz oficial de equivalência (bcc-equivalence.json)", () => {
    // 1. Metadados oficiais
    assert.equal(EQUIVALENCE_DATA.metadata.suapCode, "1787471");
    assert.equal(EQUIVALENCE_DATA.metadata.authCode, "406de5f92c");
    assert.ok(EQUIVALENCE_DATA.metadata.coordinator.includes("André Luis Olivete"));

    // 2. Contagens de disciplinas
    const { antigaParaNova, novaParaAntiga } = EQUIVALENCE_DATA;
    assert.equal(antigaParaNova.length, 65, "PPC 2018 deve conter 65 disciplinas mapeadas");
    assert.equal(novaParaAntiga.length, 63, "PPC 2022/2023 deve conter 63 disciplinas mapeadas");

    // 3. Disciplinas equivalentes vs sem correspondência
    const equivAntiga = antigaParaNova.filter(x => x.equivalente);
    const noEquivAntiga = antigaParaNova.filter(x => !x.equivalente);
    assert.equal(equivAntiga.length, 55, "55 disciplinas do PPC 2018 devem ter equivalência no PPC 2023");
    assert.equal(noEquivAntiga.length, 10, "10 disciplinas do PPC 2018 não têm correspondência");

    const expectedNoEquivAntiga = [
        "EL1C1", "LACC1", "LOGC1", "FDSC2", "FNCC4", "TBDC5", "CEMC6", "TESC0", "TEPC0", "TPWC0"
    ];
    assert.deepEqual(noEquivAntiga.map(x => x.origem.id), expectedNoEquivAntiga);

    const equivNova = novaParaAntiga.filter(x => x.equivalente);
    const noEquivNova = novaParaAntiga.filter(x => !x.equivalente);
    assert.equal(equivNova.length, 55, "55 disciplinas do PPC 2023 devem ter equivalência no PPC 2018");
    assert.equal(noEquivNova.length, 8, "8 disciplinas do PPC 2023 não têm correspondência");

    const expectedNoEquivNova = [
        "EDG1", "EXT1", "EXT2", "ACAL", "EXT3", "EXT4", "TCOM", "SMIC"
    ];
    assert.deepEqual(noEquivNova.map(x => x.origem.id), expectedNoEquivNova);

    // 4. Paridade com os catálogos dos cursos (todos os IDs devem existir em raw)
    const antigaIds = new Set(CURS.antiga.raw.map(r => r[0]));
    const novaIds = new Set(CURS.nova.raw.map(r => r[0]));

    antigaParaNova.forEach(item => {
        assert.ok(antigaIds.has(item.origem.id), `ID origem ${item.origem.id} deve existir em CURS.antiga`);
        if (item.equivalente) {
            assert.ok(item.destino, `Item com equivalência deve conter objeto destino: ${item.origem.id}`);
            assert.ok(novaIds.has(item.destino.id), `ID destino ${item.destino.id} deve existir em CURS.nova`);
        }
    });

    novaParaAntiga.forEach(item => {
        assert.ok(novaIds.has(item.origem.id), `ID origem ${item.origem.id} deve existir em CURS.nova`);
        if (item.equivalente) {
            assert.ok(item.destino, `Item com equivalência deve conter objeto destino: ${item.origem.id}`);
            assert.ok(antigaIds.has(item.destino.id), `ID destino ${item.destino.id} deve existir em CURS.antiga`);
        }
    });
});

test("Simulação e migração de disciplinas aprovadas entre PPCs (migratePassedDisciplines)", () => {
    // 1. Migração Antiga -> Nova
    const antigaPassed = ["AP1C1", "CL1C2", "EL1C1", "TCC1", "TCC2"];
    const novaMigrated = migratePassedDisciplines(antigaPassed, "antiga", "nova");

    // AP1C1 -> ALP1, CL1C2 -> CLC1, EL1C1 (sem correspondência) e o TCC (fora da matriz oficial) são descartados
    assert.ok(novaMigrated.includes("ALP1"), "AP1C1 deve migrar para ALP1");
    assert.ok(novaMigrated.includes("CLC1"), "CL1C2 deve migrar para CLC1");
    assert.equal(novaMigrated.includes("EL1C1"), false, "EL1C1 não deve migrar pois não tem correspondência");
    assert.equal(novaMigrated.length, 2);

    // 2. Migração Nova -> Antiga
    const novaPassed = ["ALP1", "CLC1", "EDG1", "TCC1", "TCC2"];
    const antigaMigrated = migratePassedDisciplines(novaPassed, "nova", "antiga");

    assert.ok(antigaMigrated.includes("AP1C1"), "ALP1 deve migrar para AP1C1");
    assert.ok(antigaMigrated.includes("CL1C2"), "CLC1 deve migrar para CL1C2");
    assert.equal(antigaMigrated.includes("EDG1"), false, "EDG1 não deve migrar pois não tem correspondência");
    assert.equal(antigaMigrated.length, 2);

    // 3. Idempotência quando mesma grade
    assert.deepEqual(migratePassedDisciplines(["ALP1", "ED1"], "nova", "nova"), ["ALP1", "ED1"]);

    // 4. Resiliência com valores nulos/vazios
    assert.deepEqual(migratePassedDisciplines([], "antiga", "nova"), []);
    assert.deepEqual(migratePassedDisciplines(null, "antiga", "nova"), []);
});

test("Filtros de busca, semestre e status na matriz de equivalência (filterEquivalence)", () => {
    const list = EQUIVALENCE_DATA.antigaParaNova;

    // 1. Busca textual por sigla
    const resSigla = filterEquivalence(list, { search: "CL1C2" });
    assert.equal(resSigla.length, 1);
    assert.equal(resSigla[0].origem.id, "CL1C2");

    // 2. Busca textual por nome
    const resNome = filterEquivalence(list, { search: "estruturas de dados" });
    assert.ok(resNome.some(x => x.origem.id === "ED1C3"));

    // 3. Filtro por semestre
    const sem1 = filterEquivalence(list, { sem: 1 });
    assert.ok(sem1.length >= 6);
    assert.ok(sem1.every(x => x.origem.sem === 1));

    // 4. Filtro por status
    const onlyEquiv = filterEquivalence(list, { status: "equiv" });
    assert.equal(onlyEquiv.length, 55);

    const onlyNoEquiv = filterEquivalence(list, { status: "no_equiv" });
    assert.equal(onlyNoEquiv.length, 10);

    // 5. Filtro por disciplinas concluídas
    const passed = new Set(["CL1C2", "AP1C1", "EL1C1"]);
    const onlyPassed = filterEquivalence(list, { status: "passed", passed });
    assert.equal(onlyPassed.length, 3);
});

test("Estatísticas e KPIs de aproveitamento (calcEquivalenceStats)", () => {
    const list = EQUIVALENCE_DATA.antigaParaNova;

    // Sem disciplinas feitas
    const s0 = calcEquivalenceStats(list, new Set());
    assert.equal(s0.total, 65);
    assert.equal(s0.equivalentes, 55);
    assert.equal(s0.semCorrespondencia, 10);
    assert.equal(s0.aproveitadasCount, 0);
    assert.equal(s0.aproveitadasHoras, 0);
    assert.equal(s0.perdidasCount, 0);
    assert.equal(s0.perdidasHoras, 0);

    // Com 1 equivalente (AP1C1 = 63.3h) e 1 sem correspondência (EL1C1 = 63.3h)
    const passed = new Set(["AP1C1", "EL1C1"]);
    const s1 = calcEquivalenceStats(list, passed);
    assert.equal(s1.aproveitadasCount, 1);
    assert.equal(s1.aproveitadasHoras, 63.3);
    assert.equal(s1.perdidasCount, 1);
    assert.equal(s1.perdidasHoras, 63.3);
});

// ============================================================================
// TESTES DO MÓDULO DE TOMADA DE DECISÃO E INSCRIÇÃO (enrollment-core.js)
// ============================================================================

test("Identificação e filtragem de ofertas por paridade semestral (populateDefaultOfferings)", () => {
    resetState({ passed: ["ALP1", "EDG1"] });

    // 1. Semestre Ímpar: deve conter matérias ímpares pendentes e inibir as aprovadas
    populateDefaultOfferings("odd");
    assert.ok(ENROLL_STATE.offered.has("BDD1"), "BDD1 (3º sem, ímpar) deve estar ofertada");
    assert.ok(ENROLL_STATE.offered.has("FMAT"), "FMAT (1º sem, ímpar) pendente deve estar ofertada");
    assert.equal(ENROLL_STATE.offered.has("ALP1"), false, "ALP1 já concluída DEVE ser inibida");
    assert.equal(ENROLL_STATE.offered.has("EDG1"), false, "EDG1 já concluída DEVE ser inibida");
    assert.equal(ENROLL_STATE.offered.has("ALP2"), false, "ALP2 (2º sem, par) não deve estar na oferta ímpar");

    // 2. Semestre Par: deve conter matérias pares pendentes
    populateDefaultOfferings("even");
    assert.ok(ENROLL_STATE.offered.has("ALP2"), "ALP2 (2º sem, par) deve estar ofertada no par");
    assert.equal(ENROLL_STATE.offered.has("BDD1"), false, "BDD1 (3º sem, ímpar) não deve estar no par");

    // 3. Todos os Semestres: contém ambas, mas inibe as aprovadas
    populateDefaultOfferings("all");
    assert.ok(ENROLL_STATE.offered.has("ALP2"));
    assert.ok(ENROLL_STATE.offered.has("BDD1"));
    assert.equal(ENROLL_STATE.offered.has("ALP1"), false, "Matéria aprovada segue inibida em 'all'");
});

test("Avaliação de scores de decisão, impacto na formatura e pré-requisitos (calcCourseDecisionScore)", () => {
    // Cenário: aluno novo (sem aprovações)
    const passedEmpty = new Set();

    // 1. Matéria com pré-requisito pendente deve ser bloqueada
    const scoreAlp2 = calcCourseDecisionScore("ALP2", passedEmpty);
    assert.equal(scoreAlp2.isEligible, false, "ALP2 deve estar bloqueada sem ALP1");
    assert.deepEqual(scoreAlp2.missingPre, ["ALP1"]);
    assert.equal(scoreAlp2.score, 0);

    // 2. Matéria já concluída deve ter pontuação zerada e status aprovado
    const scorePassed = calcCourseDecisionScore("ALP1", new Set(["ALP1"]));
    assert.equal(scorePassed.isPassed, true);
    assert.equal(scorePassed.isEligible, false);
    assert.equal(scorePassed.score, 0);

    // 3. Matéria elegível crítica (ALP1) vs folha sem dependentes (COEX)
    const scoreAlp1 = calcCourseDecisionScore("ALP1", passedEmpty);
    const scoreCoex = calcCourseDecisionScore("COEX", passedEmpty);

    assert.equal(scoreAlp1.isEligible, true);
    assert.equal(scoreCoex.isEligible, true);
    assert.ok(scoreAlp1.score > scoreCoex.score, "ALP1 deve ter score superior a COEX");
    assert.ok(scoreAlp1.depthVal > scoreCoex.depthVal, "ALP1 possui profundidade maior no caminho crítico");
    assert.ok(scoreAlp1.directUnlocks.includes("ALP2"), "ALP1 destrava ALP2 diretamente");
});

test("Detecção e resolução inteligente de choques de horário (analyzeConflicts)", () => {
    const passed = new Set();
    const candAlp1 = calcCourseDecisionScore("ALP1", passed);
    const candCoex = calcCourseDecisionScore("COEX", passed);

    // Força choque no slot '0-0' (Segunda 07:10)
    const mockSlots = {
        ALP1: ["0-0", "0-2"],
        COEX: ["0-0"]
    };

    const { conflicts } = analyzeConflicts([candAlp1, candCoex], mockSlots);
    assert.equal(conflicts.length, 1, "Deve identificar exatamente 1 choque de horário");

    const conf = conflicts[0];
    assert.equal(conf.slotKey, "0-0");
    assert.equal(conf.winner.id, "ALP1", "ALP1 deve vencer o conflito contra COEX");
    assert.equal(conf.loser.id, "COEX", "COEX deve ser a preterida no conflito");
    assert.ok(conf.reason.length > 0, "Deve fornecer justificativa explicativa");
});

test("Construção de grade semanal ótima sem choques e dentro do limite maxLoad (buildOptimalSchedule)", () => {
    resetState({ passed: [] });

    // Pool de matérias ofertadas do 1º semestre
    const candidates = ["ALP1", "COEX", "EDG1", "FADM", "FMAT", "ICCO", "MDIS"];

    // 1. Grade regular sem conflitos manuais forçados
    const plan = buildOptimalSchedule(candidates, {}, 9);
    assert.ok(plan.recommended.length >= 6, "Deve recomendar as matérias elegíveis do semestre");

    // Verifica que na grade gerada NÃO há choques
    const usedSlots = new Set();
    plan.recommended.forEach(item => {
        const sls = getDefaultCourseSlots(item.id);
        sls.forEach(s => {
            assert.equal(usedSlots.has(s), false, `Slot ${s} não pode ter sobreposição na grade ótima`);
            usedSlots.add(s);
        });
    });

    // 2. Respeita rigorosamente o limite de carga (maxLoad = 3)
    const restrictedPlan = buildOptimalSchedule(candidates, {}, 3);
    assert.equal(restrictedPlan.recommended.length, 3, "Não deve ultrapassar maxLoad = 3");
    assert.equal(restrictedPlan.deferred.length, candidates.length - 3);
    assert.ok(restrictedPlan.deferred.some(d => d.deferReason.includes("Limite máximo")));
});

test("Estrutura das 4 semanas de oferta, inibição de cursadas e maximização de matérias", () => {
    // 1. Semestre configurado como Ímpar (startHalf = 1) -> 1º, 3º, 5º e 7º semestres
    resetState({ startHalf: 1, passed: ["ALP1", "COEX", "EDG1"] });
    const semsOdd = getOfferedSemesters(1);
    assert.deepEqual(semsOdd, [1, 3, 5, 7]);

    // Semestre configurado como Par (startHalf = 2) -> 2º, 4º, 6º e 8º semestres
    const semsEven = getOfferedSemesters(2);
    assert.deepEqual(semsEven, [2, 4, 6, 8]);

    // Semanas completas de inscrição (inclui semana dedicada a Eletivas/Optativas - semestre 9)
    assert.deepEqual(getAllEnrollmentSemesters(1), [1, 3, 5, 7, ELECTIVES_SEM]);
    assert.deepEqual(getAllEnrollmentSemesters(2), [2, 4, 6, 8, ELECTIVES_SEM]);

    // 2. Preenchimento e cadastro nas 4 semanas de oferta (sem inibição prévia durante a montagem das turmas)
    populateDefaultSemesterOffers(semsOdd);
    const state = getState();
    assert.ok(state.enrollOffers[1] && Object.keys(state.enrollOffers[1]).length > 0, "1º semestre deve ter aulas cadastradas");
    assert.ok(state.enrollOffers[3] && Object.keys(state.enrollOffers[3]).length > 0, "3º semestre deve ter aulas cadastradas");
    assert.ok(state.enrollOffers[5] && Object.keys(state.enrollOffers[5]).length > 0, "5º semestre deve ter aulas cadastradas");
    assert.ok(state.enrollOffers[7] && Object.keys(state.enrollOffers[7]).length > 0, "7º semestre deve ter aulas cadastradas");

    // 3. Simula colisão manual entre matéria de 1º semestre e matéria de 3º semestre
    // FMAT (1º sem, pendente) colocada no slot 0-0
    // BDD1 (3º sem, pendente e pré-requisito ALP1 já cumprido) colocada também no slot 0-0
    state.enrollOffers[1]["0-0"] = "FMAT";
    state.enrollOffers[3]["0-0"] = "BDD1";

    const decision = buildOptimalSchedule(null, {}, 9);

    // 4. Validação da análise:
    // a) Disciplinas já aprovadas (ALP1, COEX, EDG1) devem ser desconsideradas da recomendação
    const recIds = decision.recommended.map(r => r.id);
    assert.equal(recIds.includes("ALP1"), false, "ALP1 já concluída NÃO deve ser recomendada");
    assert.equal(recIds.includes("COEX"), false, "COEX já concluída NÃO deve ser recomendada");
    assert.equal(recIds.includes("EDG1"), false, "EDG1 já concluída NÃO deve ser recomendada");

    // b) Conflito entre FMAT e BDD1 no slot 0-0 deve ser detectado e apenas UMA deve ser recomendada
    assert.ok(decision.conflicts.some(c => c.slotKey === "0-0"), "Deve detectar choque de horário em 0-0");
    const hasFmat = recIds.includes("FMAT");
    const hasBdd1 = recIds.includes("BDD1");
    assert.ok((hasFmat || hasBdd1) && !(hasFmat && hasBdd1), "Apenas uma das conflitantes em 0-0 pode ser escolhida");

    // c) Maximização: algoritmo deve escolher a maior quantidade possível de matérias elegíveis sem choques
    assert.ok(decision.recommended.length >= 4, "Deve recomendar o máximo de matérias possíveis sem choques");

    // d) Disciplinas na semana de Eletivas (semestre 9) são consideradas e avaliadas
    state.enrollOffers[ELECTIVES_SEM] = { "1-1": "TPRO" };
    const decisionWithElet = buildOptimalSchedule(null, {}, 9);
    assert.ok(decisionWithElet.effectiveSlotsMap["TPRO"], "TPRO cadastrada na semana de eletivas deve ser mapeada");

    // e) Gerenciamento dinâmico de semanas (adicionar e excluir semanas)
    resetState();
    const initialWeeksCount = getEnrollWeeks().length;
    assert.equal(initialWeeksCount, 1, "Inicializa com 1 semana por padrão");
    addEnrollWeek();
    assert.equal(getEnrollWeeks().length, initialWeeksCount + 1, "Adiciona uma nova semana");
    const lastAddedWeekId = getEnrollWeeks()[getEnrollWeeks().length - 1];
    deleteEnrollWeek(lastAddedWeekId);
    assert.equal(getEnrollWeeks().length, initialWeeksCount, "Exclui a semana especificada");

    // f) Priorização de semestre anterior mais básico e desempates
    const passedTie = new Set(["ALP2", "IART"]);
    const scoreSOP2 = calcCourseDecisionScore("SOP2", passedTie);
    const scoreAPRM = calcCourseDecisionScore("APRM", passedTie);
    assert.ok(scoreSOP2.score > scoreAPRM.score, "SOP2 (4º sem) deve pontuar mais que APRM (8º sem) por ser anterior/básica");
    const confTie = analyzeConflicts([scoreSOP2, scoreAPRM], { SOP2: ["2-0"], APRM: ["2-0"] });
    assert.equal(confTie.conflicts[0].winner.id, "SOP2", "SOP2 deve vencer conflito direto com APRM");
    assert.ok(confTie.conflicts[0].reason.includes("semestre anterior") || confTie.conflicts[0].diffPts > 0);

    // g) Avaliação de trocas multi-matérias (1 vs N) na maximização da grade
    // Simula: SDIS ocupa slots 3-0 e 3-1; FPR1 ocupa 3-0; APRS ocupa 3-1
    resetState({ passed: ["POOB", "BDD1", "RCO2"] }); // Pré-requisitos para FPR1 e SDIS
    const customSlots = {
        SDIS: ["3-0", "3-1"],
        FPR1: ["3-0"],
        APRS: ["3-1"]
    };
    const multiDecision = buildOptimalSchedule(["SDIS", "FPR1", "APRS"], customSlots, 9);
    assert.ok(multiDecision.recommended.some(r => r.id === "FPR1"), "FPR1 deve ser recomendada");
    assert.ok(multiDecision.recommended.some(r => r.id === "APRS"), "APRS deve ser recomendada");
    assert.ok(multiDecision.deferred.some(d => d.id === "SDIS"), "SDIS deve ser preterida em favor de 2 matérias");
    assert.ok(multiDecision.tradeoffs.length >= 1, "Deve identificar a troca multi-matérias (1 vs 2)");
    assert.equal(multiDecision.tradeoffs[0].deferredId, "SDIS");
    assert.equal(multiDecision.tradeoffs[0].gainCount, 1);

    // h) Aplicação unificada da decisão: adiciona a Cursando agora e organiza Horários
    applyEnrollment(multiDecision);
    const updatedState = getState();
    assert.ok(updatedState.current.some(c => c.id === "FPR1"), "FPR1 deve estar em Cursando agora");
    assert.ok(updatedState.current.some(c => c.id === "APRS"), "APRS deve estar em Cursando agora");
    assert.ok(!updatedState.current.some(c => c.id === "SDIS"), "SDIS não deve estar em Cursando agora");
    assert.equal(updatedState.hor.cells["3-0"]?.id, "FPR1", "Slot 3-0 deve estar ocupado por FPR1");
    assert.equal(updatedState.hor.cells["3-1"]?.id, "APRS", "Slot 3-1 deve estar ocupado por APRS");
});




test("Seletor de cursos (#curSw) é montado a partir do catálogo, sem opções fixas no HTML (#55)", async () => {
    const { readFile } = await import("node:fs/promises");
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, /<select id="curSw">\s*<\/select>/, "index.html não deve ter opções fixas em #curSw");

    const sel = document.getElementById("curSw");
    CURS.falso = { ...CURS.nova, id: "falso", label: "Curso Falso <teste>" };
    try {
        renderCourseOptions();
        assert.match(sel.innerHTML, /<option value="falso">Curso Falso &lt;teste&gt;<\/option>/);
        assert.equal(sel.innerHTML.match(/<option /g).length, Object.keys(CURS).length);
    } finally {
        delete CURS.falso;
        renderCourseOptions();
    }
});

// ============================================================================
// AÇÕES SOBRE O ESTADO (actions.js)
// ============================================================================
test("actions.js não depende da interface (#58)", async () => {
    const { readFile } = await import("node:fs/promises");
    const src = await readFile(new URL("../assets/js/actions.js", import.meta.url), "utf8");
    assert.doesNotMatch(src, /from "\.\/(ui\.js|ui\/|enrollment-ui\.js)/);
    assert.doesNotMatch(src, /\bdocument\b|\bwindow\b/);
});

test("Ações de aprovadas e eletivas", () => {
    resetState();
    actions.approve("ALP2");
    assert.deepEqual([...getState().passed].sort(), ["ALP1", "ALP2"], "aprova com os pré-requisitos");
    actions.unapprove("ALP1");
    assert.deepEqual(getState().passed, [], "desmarca também as dependentes");

    actions.approveUpToSemester(1);
    assert.ok(getState().passed.includes("ALP1"));
    assert.ok(!getState().passed.includes("ALP2"));

    actions.toggleElective("TPRO");
    assert.deepEqual(getState().electivePlan, ["TPRO"]);
    actions.toggleElective("TPRO");
    assert.deepEqual(getState().electivePlan, []);

    actions.toggleElective("TPRO");
    actions.clearProgress();
    assert.deepEqual([getState().passed, getState().electivePlan], [[], []]);
});

test("Ações de Cursando agora", () => {
    resetState();
    actions.addCurrent({ id: "ALP2", nota: 8, falt: 0, cum: 40, prev: 76 });
    assert.equal(getState().current[0].nota, 8);
    assert.equal(actions.updateCurrent("ALP2", { falt: 3 }).falt, 3);
    assert.equal(actions.updateCurrent("COEX", { falt: 1 }), undefined);

    assert.equal(actions.toggleGradeLink("ALP2").autoGrade, false);
    assert.equal(actions.toggleGradeLink("ALP2").autoGrade, true);

    actions.updateCurrent("ALP2", { fase: "Finalizada" });
    const { item, fin } = actions.removeCurrent("ALP2");
    assert.equal(item.id, "ALP2");
    assert.equal(fin.status, "pass");
    assert.deepEqual(getState().current, []);
    assert.ok(getState().passed.includes("ALP1"), "aprovada entra no histórico com os pré-requisitos");

    resetState();
    actions.addCurrent({ id: "COEX", nota: 2, fase: "Finalizada" });
    assert.equal(actions.removeCurrent("COEX").fin.status, "fail");
    assert.deepEqual(getState().passed, [], "reprovada não entra no histórico");
});

test("Matéria aprovada sai de \"Cursando agora\" (#73)", () => {
    const emCurso = () => getState().current.map(r => r.id);

    // Aprovação direta: só a matéria aprovada sai
    resetState({ current: [{ id: "ALP1", nota: 5 }, { id: "COEX" }] });
    assert.deepEqual(actions.approve("ALP1"), ["ALP1"], "retorna as que saíram de Cursando agora");
    assert.deepEqual(emCurso(), ["COEX"]);
    assert.deepEqual(actions.approve("ALP1"), [], "aprovar de novo não tira mais nada");

    // Em cascata: os pré-requisitos em curso saem junto
    resetState({ current: [{ id: "ALP1" }, { id: "ALP2" }, { id: "COEX" }] });
    assert.deepEqual(actions.approve("ALP2").sort(), ["ALP1", "ALP2"]);
    assert.deepEqual(emCurso(), ["COEX"]);

    // Checkpoint rápido
    resetState({ current: [{ id: "ALP1" }, { id: "ALP2" }] });
    assert.deepEqual(actions.approveUpToSemester(1), ["ALP1"]);
    assert.deepEqual(emCurso(), ["ALP2"]);

    // Estado salvo com a matéria nas duas listas é corrigido ao carregar
    const salvo = sanitizeState({ passed: ["ALP1"], current: [{ id: "ALP1" }, { id: "ALP2" }] }, "nova");
    assert.deepEqual(salvo.passed, ["ALP1"]);
    assert.deepEqual(salvo.current.map(r => r.id), ["ALP2"]);
});

test("Matéria que sai de \"Cursando agora\" libera Horários, o filtro e o plano de estudo", () => {
    const amanha = script.ymd(script.addDays(new Date(), 5));
    const preparar = () => resetState({
        weekend: true,
        current: [{ id: "ALP1" }, { id: "COEX" }],
        trFilterSubj: "ALP1",
        hor: { cells: { "0-0": { id: "ALP1", sala: "B1" }, "0-1": { id: "ALP1" }, "0-2": { id: "COEX", sala: "B2" } } },
        tasks: ["ALP1", "COEX"].map(subj => (
            { id: `t_${subj}`, subj, type: "prova", status: "pendente", title: "P1", due: amanha, pts: 5, eff: 2 }
        ))
    });
    const saidas = {
        aprovar: () => actions.approve("ALP1"),
        atalho: () => actions.approveUpToSemester(1),
        remover: () => actions.removeCurrent("ALP1")
    };
    for (const [nome, sair] of Object.entries(saidas)) {
        preparar();
        assert.deepEqual(Object.keys(planTasks()).sort(), ["t_ALP1", "t_COEX"]);
        sair();
        const S = getState();
        assert.equal(S.hor.cells["0-0"].id, "", `${nome}: o horário é liberado`);
        assert.equal(S.hor.cells["0-0"].sala, "B1", `${nome}: a sala anotada é mantida`);
        assert.equal(S.hor.cells["0-1"], undefined);
        assert.equal(S.trFilterSubj, "", `${nome}: Prazos deixa de filtrar por ela`);
        assert.equal(S.tasks.length, 2, `${nome}: as atividades são mantidas`);
        assert.equal(planTasks().t_ALP1, undefined, `${nome}: sem horas de estudo`);
        if (nome !== "atalho") {
            assert.equal(S.hor.cells["0-2"].id, "COEX", `${nome}: as outras matérias não mudam`);
            assert.ok(planTasks().t_COEX);
        }
    }

    // Estado salvo com matéria aprovada na grade é corrigido ao carregar
    const salvo = sanitizeState({
        passed: ["ALP1"],
        hor: { cells: { "0-0": { id: "ALP1", sala: "B1" }, "0-1": { id: "ALP1" }, "0-2": { id: "COEX" } } }
    }, "nova");
    assert.deepEqual(salvo.hor.cells, { "0-0": { id: "", sala: "B1" }, "0-2": { id: "COEX", sala: "" } });
});

test("Frequência não fica negativa com mais faltas do que aulas dadas", () => {
    const r = { id: "ALP1", nota: 8, pts: 0, prev: 76, cum: 3, falt: 6 };
    assert.equal(risk(r).freq, 0);
    assert.equal(script.getFinStatus(r).status, "fail");
});

test("Matéria nova começa igual por todos os caminhos, com 0 aulas dadas (#69)", () => {
    const inicial = { id: "COEX", nota: 0, pts: 10, prev: C.COEX.aulas * 19, cum: 0, falt: 0, prio: "Auto", fase: "Consumindo", autoGrade: true };
    const caminhos = {
        "fluxograma e Cursando agora": () => actions.addCurrent({ id: "COEX" }),
        "Horários": () => actions.setScheduleCell("0-0", "id", "COEX"),
        "Inscrição": () => applyEnrollment({ recommended: [{ id: "COEX" }], weeklyGrid: { "0-0": "COEX" } })
    };
    for (const [nome, adicionar] of Object.entries(caminhos)) {
        resetState();
        adicionar();
        assert.deepEqual(getState().current, [inicial], nome);
        const k = risk(getState().current[0]);
        assert.deepEqual([k.freq, k.folga], [100, k.limit], `${nome}: frequência e folga`);
    }

    // Valor informado é respeitado, e estados salvos não mudam
    resetState();
    actions.addCurrent({ id: "COEX", cum: 10 });
    assert.equal(getState().current[0].cum, 10);
    assert.equal(sanitizeState({ current: [{ id: "COEX", cum: 30 }] }, "nova").current[0].cum, 30);
    assert.equal(sanitizeState({ current: [{ id: "COEX" }] }, "nova").current[0].cum, inicial.prev);
});

test("Horários padrão da Inscrição usam aulas por semana, também em cursos com carga em horas", () => {
    const blocos = id => getDefaultCourseSlots(id).length;
    try {
        switchCourse("pedagogia");
        assert.deepEqual([blocos("HED1"), blocos("INFB")], [2, 1], "66,7 h = 4 aulas; 33,3 h = 2 aulas");
        switchCourse("nova");
        assert.deepEqual([blocos("ALP1"), blocos("COEX")], [2, 1]);
    } finally {
        switchCourse("nova");
    }
});

test("Card de matéria em Prazos mostra a carga em horas, e não o número de aulas", () => {
    resetState({ current: [{ id: "ALP1" }] });
    actions.commit();
    assert.match(getMockEl("trSubjectsCards").innerHTML, /ALP1 · 63,33h totais/);
});

test("Aviso de IFA obrigatório quando nem a nota máxima chega a 6 (#50)", () => {
    resetState();
    const situacao = (nota, pts, extra = {}) =>
        script.gradeOutlook({ id: "ALP1", nota, pts, prev: 76, cum: 40, falt: 0, fase: "Consumindo", ...extra });

    assert.deepEqual(situacao(6, 0), { kind: "ok", max: 6, need: 0 });
    assert.deepEqual(situacao(3, 3), { kind: "aberta", max: 6, need: 3 }, "6,0 exato ainda é possível");
    assert.deepEqual(situacao(3, 2.95), { kind: "ifa", max: 5.95, need: 3 }, "5,95 não é arredondado para 6");
    assert.equal(situacao(1, 3).kind, "ifa", "4,0 exato ainda dá direito ao IFA");
    assert.equal(situacao(1, 2.9).kind, "sem-ifa");
    assert.equal(situacao(3, 2, { falt: 19 }).kind, "ifa", "no limite de faltas");
    assert.equal(situacao(3, 2, { falt: 20 }).kind, "faltas", "acima do limite de faltas");
    assert.equal(situacao(5, 5, { fase: "Finalizada" }).kind, "ifa", "finalizada não recebe mais pontos");
    assert.equal(situacao(5, 8).max, 10);
});

test("Nota lançada à mão e pontos a receber somam no máximo 10 (#50)", () => {
    resetState({ current: [{ id: "ALP1" }] });
    const valores = () => { const r = getState().current[0]; return [r.nota, r.pts, r.autoGrade]; };
    assert.deepEqual(valores(), [0, 10, true]);
    actions.setManualGrade("ALP1", "nota", 3.3);
    assert.deepEqual(valores(), [3.3, 6.7, false]);
    actions.setManualGrade("ALP1", "pts", 2);
    assert.deepEqual(valores(), [3.3, 2, false], "menos pontos em aberto é permitido");
    actions.setManualGrade("ALP1", "pts", 9);
    assert.deepEqual(valores(), [3.3, 6.7, false]);
    actions.setManualGrade("ALP1", "nota", 12);
    assert.deepEqual(valores(), [10, 0, false]);

    // Estado salvo antes dessa regra é corrigido ao carregar
    assert.equal(fixCur({ id: "ALP1", nota: 3, pts: 10, autoGrade: false }).pts, 7);
});

test("Todas as prioridades manuais sobrevivem ao recarregar", () => {
    for (const prio of script.PRIO) {
        assert.equal(sanitizeState({ current: [{ id: "ALP1", prio }] }, "nova").current[0].prio, prio);
    }
    assert.equal(fixCur({ id: "ALP1", prio: "inválida" }).prio, "Auto");
});

test("Ações de atividades (Prazos)", () => {
    resetState({ current: [{ id: "ALP2" }] });
    const base = { subj: "ALP2", type: "prova", title: "P1", due: "2026-12-10", pts: 4, eff: 3 };
    const task = () => getState().tasks[0];

    actions.saveTask({ ...base, status: "avaliada", got: null });
    assert.equal(task().status, "avaliando", "sem nota não fica 'avaliada'");
    assert.equal(task().done, true);

    actions.saveTask({ ...base, status: "pendente", got: 3, title: "P1b" }, task().id);
    assert.equal(getState().tasks.length, 1, "edição não duplica");
    assert.deepEqual([task().title, task().status, task().got], ["P1b", "avaliada", 3]);

    actions.setTaskStatus(task().id, "pendente");
    assert.deepEqual([task().got, task().done], [null, false]);

    actions.setTaskGrade(task().id, "2.5");
    assert.deepEqual([task().got, task().status, task().done], [2.5, "avaliada", true]);
    actions.setTaskGrade(task().id, "");
    assert.deepEqual([task().got, task().status], [null, "avaliando"]);

    assert.equal(actions.setTaskStatus(task().id, "avaliada").status, "avaliando", "sem nota não fica 'avaliada'");
    assert.equal(sanitizeState(getState(), "nova").tasks[0].status, task().status, "o status não muda ao recarregar");

    actions.setTaskPoints(task().id, 5);
    actions.setTaskEffort(task().id, 2);
    assert.deepEqual([task().pts, task().eff], [5, 2]);

    actions.removeTask(task().id);
    assert.deepEqual(getState().tasks, []);
});

test("Nota vinculada acompanha a exclusão e a troca de matéria das avaliações", () => {
    const nota = id => {
        syncSubjectGrades();
        const { nota: n, pts } = getState().current.find(r => r.id === id);
        return [n, pts];
    };
    const prova = { type: "prova", status: "avaliada", title: "P1", due: "2026-12-20", pts: 5, got: 4, eff: 1 };

    resetState({ current: [{ id: "ALP1" }, { id: "COEX" }] });
    actions.saveTask({ ...prova, subj: "ALP1" });
    const { id } = getState().tasks[0];
    assert.deepEqual(nota("ALP1"), [4, 5]);
    actions.saveTask({ ...prova, subj: "COEX" }, id);
    assert.deepEqual([nota("ALP1"), nota("COEX")], [[0, 10], [4, 5]]);
    actions.removeTask(id);
    assert.deepEqual(nota("COEX"), [0, 10]);

    // Nota manual (desvinculada) não é apagada
    actions.saveTask({ ...prova, subj: "ALP1" });
    actions.updateCurrent("ALP1", { autoGrade: false, nota: 7, pts: 3 });
    actions.removeTask(getState().tasks[0].id);
    assert.deepEqual(nota("ALP1"), [7, 3]);
});

test("Notas de avaliações ficam entre 0 e 10", () => {
    resetState({ current: [{ id: "ALP1" }] });
    actions.saveTask({ subj: "ALP1", type: "prova", status: "pendente", title: "P1", due: "", pts: 10, got: 12, eff: 1 });
    const [t] = getState().tasks;
    assert.equal(t.got, 10);
    actions.setTaskGrade(t.id, "55");
    assert.equal(t.got, 10);
    actions.saveTask({ subj: "ALP1", type: "prova", status: "avaliada", title: "Extra", due: "", pts: 1, got: 1, eff: 1 });
    syncSubjectGrades();
    assert.equal(getState().current[0].nota, 10, "a soma das notas não passa de 10");
});

test("Linhas da lista de Prazos têm as tags fechadas", () => {
    resetState({
        current: [{ id: "ALP1" }],
        trFilterStatus: "all",
        tasks: ["pendente", "avaliando", "avaliada"].map(status => (
            { subj: "ALP1", title: status, status, got: status === "avaliada" ? 2 : null, due: "2026-12-20" }
        ))
    });
    actions.commit();
    const html = getMockEl("trListBody").innerHTML;
    for (const tag of ["tr", "td", "select", "option", "div", "span", "button"]) {
        const abre = html.match(new RegExp(`<${tag}[ >]`, "g")).length;
        assert.equal(html.split(`</${tag}>`).length - 1, abre, `<${tag}>`);
    }
    assert.equal(html.match(/<td[ >]/g).length, 3 * 8, "8 colunas por linha, como no cabeçalho");
});

test("Ações de Horários e Atividades Complementares", () => {
    resetState({ passed: ["ALP1"] });
    actions.setScheduleCell("0-0", "id", "ALP2");
    actions.setScheduleCell("0-0", "sala", "B1");
    assert.deepEqual(getState().hor.cells["0-0"], { id: "ALP2", sala: "B1" });
    assert.deepEqual(getState().current.map(r => r.id), ["ALP2"], "matéria escolhida entra em Cursando");

    actions.setScheduleCell("0-1", "id", "ALP1");
    assert.equal(getState().current.length, 1, "matéria aprovada não entra em Cursando");

    actions.clearSchedule();
    assert.deepEqual(getState().hor.cells, {});

    actions.setAcHours(12);
    actions.setAcUnits("0", 2);
    assert.equal(getState().acHoras, 12);
    assert.equal(getState().ac["0"], 2);
});

test("setPref altera preferências e recusa outros campos", () => {
    resetState();
    actions.setPref("maxLoad", 5);
    actions.setPref("trView", "cal");
    assert.deepEqual([getState().maxLoad, getState().trView], [5, "cal"]);
    assert.throws(() => actions.setPref("passed", []), /Preferência desconhecida/);
    assert.throws(() => actions.setPref("__proto__", {}), /Preferência desconhecida/);
});

test("Desenhar a tela não altera S; commit() ajusta os valores derivados (#58)", async () => {
    const { update } = await import("../assets/js/script.js");
    resetState({
        passed: ["ALP1"],
        current: [{ id: "ALP2" }],
        tasks: [{ subj: "ALP2", title: "P1", pts: 4, got: 3 }],
        enrollWeeks: [1, 2],
        enrollOffers: { 1: { "0-0": "ALP1", "0-1": "COEX" } }
    });
    const before = JSON.stringify(getState());
    update();
    assert.equal(JSON.stringify(getState()), before, "update() deve apenas desenhar");

    actions.commit();
    assert.equal(getState().current[0].nota, 3, "nota sincronizada com as avaliações");
    assert.deepEqual(getState().enrollOffers[1], { "0-1": "COEX" }, "oferta já concluída é retirada");
    assert.deepEqual(getState().enrollOffers[2], {});
});

test("Leitor de PPC chama o pdf.js sem eval (mitigação da CVE-2024-4367)", async () => {
    const { extractLines, PDFJS_OPCOES } = await import("../tools/readPDF.js");
    let recebido = null;
    const pdfjsLib = {
        getDocument(params) {
            recebido = params;
            return {
                promise: Promise.resolve({
                    numPages: 1,
                    getPage: async () => ({
                        getTextContent: async () => ({
                            items: [{ str: "ALP1", transform: [1, 0, 0, 1, 10, 100], width: 20, height: 10 }]
                        })
                    })
                })
            };
        }
    };
    const buffer = new ArrayBuffer(8);
    const linhas = await extractLines(pdfjsLib, buffer);

    assert.equal(PDFJS_OPCOES.isEvalSupported, false);
    assert.equal(recebido.isEvalSupported, false, "getDocument deve receber isEvalSupported: false");
    assert.equal(recebido.data, buffer, "o conteúdo do PDF continua sendo repassado");
    assert.equal(linhas.length, 1);
});

test("Impacto na formatura usa o planejador e respeita o semestre inicial (#64)", () => {
    const impacto = (id, half, opcoes) => {
        resetState({ passed: [], startHalf: half, respectParity: true });
        return calcGraduationImpact(id, passedSet(), opcoes);
    };

    // ALP1 (1º semestre, ímpar) só é ofertada no primeiro período quando o início é no 1º semestre
    const noPrimeiro = impacto("ALP1", 1);
    const noSegundo = impacto("ALP1", 2);
    assert.equal(noPrimeiro.deltaTerms, 2, "adiar ALP1 atrasa a formatura quando ela é ofertada agora");
    assert.equal(noPrimeiro.deferredTerms - noPrimeiro.normalTerms, noPrimeiro.deltaTerms);
    assert.equal(noSegundo.deltaTerms, 0, "adiar ALP1 não muda nada quando ela nem é ofertada agora");

    // Sem respeitar a paridade, o semestre inicial não influencia o resultado
    assert.deepEqual(impacto("ALP1", 1, { respectParity: false }), impacto("ALP1", 2, { respectParity: false }));

    // O cenário sem adiamento é o mesmo da previsão de conclusão (planner.js)
    for (const half of [1, 2]) {
        resetState({ passed: [], startHalf: half, respectParity: true });
        assert.equal(calcGraduationImpact("ALP1", passedSet()).normalTerms, simulate(0, 0).n,
            `início no ${half}º semestre`);
    }

    // Matéria que não está no plano (já aprovada) não tem impacto
    resetState({ passed: ["ALP1"] });
    assert.equal(calcGraduationImpact("ALP1", passedSet()).deltaTerms, 0);
});

test("clearProgress apaga todo o progresso da grade e mantém as configurações (#70)", () => {
    resetState({
        passed: ["ALP1"],
        electivePlan: ["TPRO"],
        current: [{ id: "ALP2" }],
        tasks: [{ subj: "ALP2", title: "P1", pts: 4 }],
        hor: { cells: { "0-0": { id: "ALP2", sala: "B1" } } },
        enrollOffers: { 1: { "0-0": "ALP2" }, 2: {} },
        enrollWeeks: [1, 2],
        ac: { 0: 2 },
        acHoras: 30,
        acDone: true,
        trFilterSubj: "ALP2",
        // configurações que devem sobreviver
        startYear: 2028, startHalf: 2, maxLoad: 5, failRate: 35, respectParity: false,
        expect: 55, scen: 1, tccBase: "obr", curSort: "nome", cap: 6, weekend: false,
        trView: "cal", trSort: "due", trFilterType: "prova", trFilterStatus: "all"
    });
    const antes = getState();
    const configuracoes = {};
    for (const campo of ["startYear", "startHalf", "maxLoad", "failRate", "respectParity", "expect", "scen",
        "tccBase", "curSort", "cap", "weekend", "trView", "trSort", "trFilterType", "trFilterStatus", "curriculo"]) {
        configuracoes[campo] = antes[campo];
    }
    ENROLL_STATE.analysisRun = true;

    actions.clearProgress();

    const depois = getState();
    const vazio = defaultState("nova");
    for (const campo of ["passed", "electivePlan", "current", "tasks", "hor", "enrollOffers", "enrollWeeks",
        "ac", "acHoras", "acDone", "trFilterSubj"]) {
        assert.deepEqual(depois[campo], vazio[campo], `${campo} deve voltar ao valor inicial`);
    }
    for (const [campo, valor] of Object.entries(configuracoes)) {
        assert.deepEqual(depois[campo], valor, `${campo} deve ser mantido`);
    }
    assert.equal(ENROLL_STATE.analysisRun, false, "a análise da inscrição é descartada");
});

test("Arquivo vinculado recebe a última mudança, mesmo feita durante uma gravação", async () => {
    resetState();
    const gravados = [];
    const pausa = () => new Promise(resolve => { setTimeout(resolve, 5); });
    script.setFileHandle({
        name: "estado.json",
        createWritable: async () => ({
            async write(txt) { await pausa(); gravados.push(JSON.parse(txt).maxLoad); },
            async close() { }
        })
    });
    try {
        for (const maxLoad of [5, 6, 7]) {
            actions.setPref("maxLoad", maxLoad);
            script.persist();
            await Promise.resolve().then(() => { }).then(() => { });
        }
        // Espera a última gravação, com limite folgado para máquinas ocupadas
        for (let i = 0; i < 400 && gravados.at(-1) !== 7; i++) await pausa();
    } finally {
        script.setFileHandle(null);
    }
    assert.equal(gravados.at(-1), 7);
    assert.ok(gravados.length <= 2, "mudanças seguidas são reunidas em uma única gravação");
});

// ============================================================================
// AUDITORIA DE FÓRMULAS (#71)
// Valores esperados calculados por fora do app (ver docs/FORMULAS.md).
// ============================================================================
const perto = (real, esperado, mensagem, eps = 1e-4) =>
    assert.ok(Math.abs(real - esperado) <= eps, `${mensagem}: esperado ${esperado}, obtido ${real}`);

test("Auditoria: risco de reprovar, com valores calculados à mão (#71)", () => {
    resetState({ expect: 70 });

    // Limite de faltas = piso de 25% das aulas previstas
    for (const [prev, limite] of [[3, 0], [4, 1], [38, 9], [75, 18], [76, 19]]) {
        assert.equal(risk({ id: "ALP1", nota: 0, pts: 10, prev, cum: prev, falt: 0 }).limit, limite, `prev=${prev}`);
    }
    // Frequência = (dadas - faltas) / dadas
    assert.equal(risk({ id: "ALP1", nota: 0, pts: 10, prev: 76, cum: 40, falt: 10 }).freq, 75);

    // Sem aulas dadas, a frequência é 100%
    assert.equal(risk({ id: "ALP1", nota: 0, pts: 10, prev: 76, cum: 0, falt: 0 }).freq, 100);

    // nota 3, 7 pontos a receber: pN = 0,75 * sig((3/7 - 0,70) / 0,1) = 0,046602
    const a = risk({ id: "ALP1", nota: 3, pts: 7, prev: 76, cum: 40, falt: 0 });
    perto(a.pN, 0.046602, "pN do caso A");
    assert.ok(a.pF < 1e-6, "sem faltas, o risco por faltas é desprezível");

    // Necessário = esperado (4 + 2,5 pontos, expect 80%): sig(0) = 0,5, com o desconto de 25% = 0,375
    resetState({ expect: 80 });
    perto(risk({ id: "ALP1", nota: 4, pts: 2.5, prev: 76, cum: 40, falt: 0 }).pN, 0.375, "pN no ponto de equilíbrio");
    resetState({ expect: 70 });

    // No limite de faltas com aulas restantes: faltas esperadas = (19/38) * 38 * 0,6 = 11,4 => pF = 0,997956
    const c = risk({ id: "ALP1", nota: 3, pts: 7, prev: 76, cum: 38, falt: 19 });
    assert.equal(c.folga, 0);
    perto(c.pF, 0.997956, "pF no limite de faltas");
    perto(c.p, 0.998051, "risco combinado: 1 - (1 - pF)(1 - pN)");

    // Limite da regra de elegibilidade ao IFA: nota máxima possível (nota + pontos) >= 4,0
    perto(risk({ id: "ALP1", nota: 4, pts: 0, prev: 76, cum: 76, falt: 0 }).pN, 0.75, "4,0 ainda é elegível");
    assert.equal(risk({ id: "ALP1", nota: 3.9, pts: 0, prev: 76, cum: 76, falt: 0 }).pN, 1, "3,9 não é elegível");
});

test("Auditoria: situação final segue os critérios do PPC (nota 6,0, IFA a partir de 4,0 e 75% de frequência)", () => {
    const final = (nota, falt, cum = 40) => script.getFinStatus({ id: "ALP1", nota, pts: 0, prev: 76, cum, falt }).status;

    assert.equal(final(6, 10), "pass", "6,0 com exatamente 75% de frequência");
    assert.equal(final(5.9, 0), "ifa", "5,9 com frequência suficiente fica sujeita ao IFA");
    assert.equal(final(4, 0), "ifa", "4,0 é o menor valor sujeito ao IFA");
    assert.equal(final(3.9, 0), "fail", "abaixo de 4,0 é retenção");
    assert.equal(final(10, 11), "fail", "frequência de 72,5% reprova independentemente da nota");
    assert.equal(final(8, 0, 0), "pass", "sem aulas dadas a frequência é 100%");
});

test("Auditoria: carga horária e totais dos cursos (#71)", () => {
    // Aulas por semana viram horas: aulas * 19 semanas * 50 min / 60
    perto(script.HRS(4), 63.3333, "4 aulas");
    perto(script.HRS(2), 31.6667, "2 aulas");

    // A soma dos componentes confere com a carga mínima oficial (diferença só de arredondamento)
    for (const curso of Object.values(CURS)) {
        const horas = linha => (linha[0].startsWith("TCC") ? curso.tccH : curso.unit === "horas" ? linha[3] : script.HRS(linha[3]));
        const soma = tipo => curso.raw.filter(linha => tipo(linha)).reduce((total, linha) => total + horas(linha), 0);
        const obrigatorias = soma(l => l[2] <= 8 && !l[0].startsWith("TCC"));
        const tcc = soma(l => l[0].startsWith("TCC"));
        const eletivas = curso.raw.filter(l => l[2] === 9).map(horas).sort((x, y) => x - y)
            .slice(0, curso.eletNeed).reduce((x, y) => x + y, 0);
        const total = obrigatorias + tcc + eletivas + curso.acReq;
        assert.ok(Math.abs(total - curso.totalH) < 1, `${curso.id}: soma ${total.toFixed(1)}h x oficial ${curso.totalH}h`);
    }

    // Horas de cada disciplina conferem com a matriz oficial de equivalência
    for (const [lista, grade] of [[EQUIVALENCE_DATA.antigaParaNova, "antiga"], [EQUIVALENCE_DATA.novaParaAntiga, "nova"]]) {
        for (const item of lista) {
            const linha = CURS[grade].raw.find(l => l[0] === item.origem.id);
            if (!linha) continue;
            perto(script.HRS(linha[3]), item.origem.h, `${grade}/${item.origem.id}`, 0.06);
        }
    }
});

test("Auditoria: base da liberação do TCC e do estágio (#71)", () => {
    resetState({ tccBase: "total" });
    perto(script.gateNeed(), 2515.65, "75% da carga total do PPC 2022 (3354,2 h)");
    resetState({ tccBase: "obr" });
    perto(script.gateNeed(), 2327.5, "75% das obrigatórias do PPC 2022 (196 aulas = 3103,33 h)");

    switchCourse("pedagogia");
    try {
        perto(CURS.pedagogia.estMinPct * CURS.pedagogia.totalH, 1120.105, "35% da carga mínima de Pedagogia");
    } finally {
        switchCourse("nova");
    }
});

test("Auditoria: rótulos dos semestres planejados", () => {
    resetState({ startYear: 2026, startHalf: 2 });
    assert.deepEqual([0, 1, 2, 3].map(label), ["2026/2", "2027/1", "2027/2", "2028/1"]);
    resetState({ startYear: 2026, startHalf: 1 });
    assert.deepEqual([0, 1, 2].map(label), ["2026/1", "2026/2", "2027/1"]);
});

test("Auditoria: importância, urgência e prioridade dos prazos, com valores calculados à mão (#71)", () => {
    const tarefa = { id: "t1", subj: "ALP1", type: "prova", title: "P1", due: "2026-12-10", pts: 4, eff: 3 };
    resetState({ cap: 3, tasks: [tarefa] });
    const t = getState().tasks[0];
    const hoje = script.pd("2026-12-05");

    // peso = 4/10 (mínimo de 10 pontos por matéria); importância = peso * 100 * 1,6 = 64
    perto(importance(t), 64, "importância sem risco");
    // Total da matéria acima de 10 pontos usa a soma real
    resetState({ tasks: [{ ...tarefa, pts: 12 }] });
    assert.equal(script.subjTotals("ALP1").total, 12);
    assert.equal(script.subjTotals("ALP1").ts.length, 1);

    // Com risco 100% a importância sobe 50%: 40 * 1,5 * 1,6 = 96
    resetState({ cap: 3, tasks: [tarefa], current: [{ id: "ALP1", nota: 0, pts: 10, prev: 76, cum: 40, falt: 20 }] });
    perto(importance(getState().tasks[0]), 96, "importância com risco 1");

    // Urgência: folga = dias até o prazo - horas / (horas por dia)
    resetState({ cap: 3, tasks: [tarefa] });
    perto(urgency(t, hoje, 3), 42.857143, "5 dias, 3 h: folga 4");
    perto(urgency(t, script.pd("2026-12-08"), 3), 75, "2 dias, 3 h: folga 1");
    perto(urgency(t, script.pd("2026-12-09"), 3), 100, "1 dia, 3 h: folga 0");
    perto(urgency(t, script.pd("2026-12-10"), 3), 100, "no dia do prazo: folga negativa");

    // Prioridade = 55% da importância + 45% da urgência = 35,2 + 19,2857
    perto(prioOf(t, hoje, 3), 54.485714, "prioridade");
    assert.deepEqual(
        [69.99, 70, 50, 49.99, 30, 29.99].map(p => prioLbl(p)[0]),
        ["Alta", "Crítica", "Alta", "Média", "Média", "Baixa"]
    );
});

test("Auditoria: atividades complementares respeitam limites por item, por grupo e o total exigido (#71)", () => {
    resetState({ ac: { 5: 5 } });
    assert.equal(acCalc().tot, 50, "iniciação científica: 25 h por unidade, no máximo 2 unidades");

    resetState({ ac: { 5: 2, 6: 2 } }); // iniciação científica (50 h) + projeto de extensão (50 h)
    assert.equal(acCalc().tot, 100);
    assert.equal(script.acH(), 65, "o progresso conta no máximo as 65 h exigidas");

    resetState({ acDone: true });
    assert.equal(script.acH(), 65, "marcar como concluídas conta as 65 h exigidas");
});

test("Auditoria: Monte Carlo reproduz a distribuição esperada para uma única matéria pendente (#71)", () => {
    // Com uma só matéria pendente e sem paridade, o número de semestres é geométrico:
    // P(n <= k) = 1 - f^k, então a mediana e o P90 são os menores k com P >= 0,5 e P >= 0,9.
    const pendente = "COEX";
    const quantil = (f, q) => { let k = 1; while (1 - f ** k < q) k++; return k; };
    const concluidoMenosUma = () => ORDER.filter(id => id !== pendente);

    for (const f of [0.2, 0.4]) {
        resetState({ passed: concluidoMenosUma(), respectParity: false, acDone: true, maxLoad: 9 });
        const { med, p90 } = monte(f);
        assert.equal(med, quantil(f, 0.5), `mediana com f=${f}`);
        assert.equal(p90, quantil(f, 0.9), `P90 com f=${f}`);
    }

    // A média empírica converge para 1 / (1 - f)
    resetState({ passed: concluidoMenosUma(), respectParity: false, acDone: true, maxLoad: 9 });
    script.seed();
    let soma = 0;
    const rodadas = 20000;
    for (let i = 0; i < rodadas; i++) soma += simulate(0.4, 2).n;
    perto(soma / rodadas, 1 / 0.6, "média de semestres com f=0,4", 0.05);
});

test("Auditoria: o plano mínimo do curso do zero tem 8 semestres, como no PPC, e o TCC respeita a paridade (#71)", () => {
    for (const carga of [9, 12]) {
        resetState({ startHalf: 1, maxLoad: carga, respectParity: true, passed: [] });
        const plano = simulate(0, 0);
        assert.equal(plano.n, 8, `${carga} disciplinas por semestre`);
        const termoDe = id => plano.terms.findIndex(t => t.taken.includes(id));
        assert.equal(termoDe("TCC1") % 2, 0, "TCC 1 cai num semestre ímpar do ano (1º semestre)");
        assert.equal(termoDe("TCC2") % 2, 1, "TCC 2 cai num semestre par do ano (2º semestre)");
        assert.ok(termoDe("TCC2") > termoDe("TCC1"), "TCC 2 exige o TCC 1");
    }

    // Começar no 2º semestre custa um semestre a mais, pois só as matérias pares podem ser cursadas primeiro
    resetState({ startHalf: 2, maxLoad: 9, respectParity: true, passed: [] });
    assert.equal(simulate(0, 0).n, 9);
});

// ---- Achados da auditoria corrigidos (ver "Achados" em docs/FORMULAS.md) ----

test("Risco por faltas é 0 quando não dá mais para passar do limite (#79)", () => {
    resetState({ expect: 70 });
    const pF = (cum, falt) => risk({ id: "ALP1", nota: 7, pts: 0, prev: 76, cum, falt }).pF; // limite: 19 faltas

    assert.equal(risk({ id: "ALP1", nota: 7, pts: 0, prev: 76, cum: 76, falt: 19 }).freq, 75);
    assert.equal(pF(76, 19), 0, "aulas encerradas, exatamente 75% de frequência");
    assert.equal(pF(76, 18), 0, "aulas encerradas, com folga");
    assert.equal(pF(76, 20), 1, "passou do limite");
    assert.equal(pF(74, 17), 0, "restam 2 aulas e 2 de folga: nem faltando às duas passa");
    // Restam 3 aulas e 2 de folga: esp = 17/73 * 3 * 0,6 = 0,419178; sig((0,419178 - 2,5) / 1,2) = 0,150083
    perto(pF(73, 17), 0.150083, "ainda dá para passar do limite");
});

test("A liberação do TCC segue o PPC 2022: 75% das disciplinas obrigatórias (#78)", () => {
    assert.equal(defaultState("nova").tccBase, "obr");
    resetState();
    // 196 aulas obrigatórias: são precisas 147 (75%). Eletivas e complementares não contam
    const ate = alvo => {
        const P = new Set();
        let aulas = 0;
        for (const id of OBR) {
            if (aulas + C[id].aulas <= alvo) { P.add(id); aulas += C[id].aulas; }
        }
        return [P, aulas];
    };
    const [abaixo, aulasAbaixo] = ate(146);
    const [exato, aulasExato] = ate(148);
    assert.deepEqual([aulasAbaixo, aulasExato], [146, 148]);
    abaixo.add("TPRO").add("INFR");
    getState().acDone = true;
    assert.equal(tccOpen(abaixo), false, "146 de 147 aulas, mesmo com eletivas e complementares");
    getState().acDone = false;
    assert.equal(tccOpen(exato), true, "148 aulas");
    getState().tccBase = "total";
    assert.equal(tccOpen(exato), false, "a base total, opcional, é mais exigente");
});

test("Estado antigo com atividades culturais em horas é convertido uma única vez (#81)", () => {
    const antigo = sanitizeState({ version: 1, ac: { 14: 2, 15: 6 } }, "nova");
    assert.deepEqual(antigo.ac, { 14: 2, 15: 3 }, "6 h de atividades culturais viram 3 participações de 2 h");
    assert.deepEqual(sanitizeState(antigo, "nova").ac, antigo.ac, "ler de novo não converte outra vez");
    assert.deepEqual(sanitizeState({ version: 1, ac: { 15: 6 } }, "antiga").ac, { 15: 6 }, "só no PPC 2022");
});

test("Estado antigo passa a usar a base do TCC do PPC, e a escolha do aluno é mantida (#78)", () => {
    const antigo = sanitizeState({ version: 1, tccBase: "total" }, "nova");
    assert.deepEqual([antigo.version, antigo.tccBase], [2, "obr"], "\"total\" era o padrão antigo");
    assert.equal(sanitizeState({ ...antigo, tccBase: "total" }, "nova").tccBase, "total", "a escolha do aluno é mantida");
});

test("Atividades complementares têm os itens e valores do Quadro 5 do PPC 2022 (#81)", () => {
    // [carga unitária, carga máxima], na ordem do Quadro 5
    const quadro5 = {
        "Certificação tecnológica": [20, 20], "Aplicação desenvolvida": [10, 10], "ENADE – preparação": [20, 20],
        "ENADE – realização": [10, 10], "Maratona SBC – classificação": [40, 40], "Maratona SBC – fase regional": [5, 10],
        "Maratona IFSP": [5, 10], "Ministrante": [5, 10], "Atividades culturais": [2, 10], "Trabalho voluntário": [5, 10],
        "Responsabilidade ambiental": [5, 10], "Diretórios": [5, 10], "Curso ou palestra": [1, 10],
        "Iniciação científica": [25, 50], "Projeto de ensino": [25, 50], "Projeto de extensão": [25, 50],
        "Treinamento de maratona": [10, 10], "Artigo completo em revista internacional": [40, 40],
        "Artigo completo em revista nacional": [30, 40], "Artigo completo em anais de evento internacional": [40, 40],
        "Artigo completo em anais de evento nacional": [30, 40], "Resumo em anais": [5, 40], "Proficiência": [20, 20],
        "POSCOMP": [5, 5], "Semana de Computação – participação": [5, 20], "Semana de Computação – organização": [5, 20],
        "Semana Nac. de Ciência e Tecnologia – participação": [5, 20],
        "Semana Nac. de Ciência e Tecnologia – organização": [5, 20], "Visitas técnicas": [2, 6]
    };
    const itens = CURS.nova.acItems;
    assert.equal(itens.length, Object.keys(quadro5).length);
    for (const [nome, valores] of Object.entries(quadro5)) {
        const item = itens.filter(i => i[1].startsWith(nome));
        assert.equal(item.length, 1, nome);
        assert.deepEqual([item[0][2], item[0][4]], valores, nome);
        if (!item[0][6]) assert.equal(item[0][5] * item[0][2], item[0][4], `${nome}: unidades até o máximo`);
    }

    resetState({ ac: { 15: 9, 26: 3, 27: 1, 28: 2 } });
    assert.equal(acCalc().tot, 10 + 10 + 5 + 10);
});

test("A matriz de equivalência tem só as linhas do documento oficial, sem o TCC (#80)", () => {
    const linhas = [...EQUIVALENCE_DATA.antigaParaNova, ...EQUIVALENCE_DATA.novaParaAntiga];
    const ids = linhas.flatMap(i => [i.origem?.id, i.destino?.id]).filter(Boolean);
    assert.deepEqual(ids.filter(id => id.startsWith("TCC")), []);
    const { totalAntiga, totalNova, antigaEquivalentes, novaEquivalentes } = EQUIVALENCE_DATA.metadata;
    assert.deepEqual([totalAntiga, totalNova, antigaEquivalentes, novaEquivalentes], [65, 63, 55, 55]);
});

test("TCC do PPC 2018 libera só quando tudo o que falta cabe em dois semestres (#82)", () => {
    switchCourse("antiga");
    try {
        const estado = extra => setState({ ...defaultState("antiga"), startHalf: 1, maxLoad: 9, respectParity: true, ...extra });
        const exceto = (...faltam) => new Set(ORDER.filter(id => !faltam.includes(id) && C[id].kind !== "tcc"));
        estado();

        assert.equal(tccOpen(new Set()), false);
        assert.equal(tccOpen(exceto()), true, "falta só o TCC");
        assert.equal(tccOpen(exceto("AP1C1", "AP2C2")), true, "ímpar e depois par, com pré-requisito");

        // AP1C1 -> AP2C2 -> (3º semestre): a cadeia de três não cabe, embora sejam só 3 disciplinas
        const neto = ORDER.find(id => C[id].kind === "ob" && C[id].pre.includes("AP2C2"));
        assert.ok(neto);
        assert.equal(tccOpen(exceto("AP1C1", "AP2C2", neto)), false, "cadeia de três semestres");
        // CL1C2 (par) antes de CL2C3 (ímpar): começando no 1º semestre do ano, a oferta não permite
        assert.deepEqual(C.CL2C3.pre, ["CL1C2"]);
        assert.equal(tccOpen(exceto("CL1C2", "CL2C3")), false, "oferta par/ímpar");
        assert.equal(tccOpen(exceto("CL1C2", "CL2C3"), { respectParity: false }), true, "sem par/ímpar cabe");
        // 3 disciplinas do 1º semestre + TCC 1 num único semestre
        const tres = exceto("ADMC1", "INGC1", "ICCC1");
        assert.equal(tccOpen(tres, { maxLoad: 4 }), true, "limite de 4: cabem com o TCC 1");
        assert.equal(tccOpen(tres, { maxLoad: 3 }), false, "limite de 3: não cabem");

        // Curso do zero: 8 semestres, com o TCC nos dois últimos
        estado({ passed: [] });
        const plano = simulate(0, 0);
        const termo = id => plano.terms.findIndex(x => x.taken.includes(id));
        assert.deepEqual([plano.n, termo("TCC1"), termo("TCC2")], [8, 6, 7]);
    } finally {
        switchCourse("nova");
    }
});

test("fitsInTwoTerms confere com a busca exaustiva em casos sorteados (#82)", () => {
    switchCourse("antiga");
    try {
        setState({ ...defaultState("antiga"), startHalf: 1 });
        let x = 7;
        const rnd = n => { x = (x * 48271) % 2147483647; return x % n; };
        const contagem = { true: 0, false: 0 };
        for (let caso = 0; caso < 400; caso++) {
            // Tira de 1 a 6 disciplinas próximas na grade, para que haja cadeias
            const ini = rnd(ORDER.length - 12);
            const faltam = new Set(Array.from({ length: 1 + rnd(6) }, () => ORDER[ini + rnd(12)]));
            const P = new Set(ORDER.filter(id => !faltam.has(id) && C[id].kind !== "tcc"));
            const opts = { par: 1 + rnd(2), maxLoad: 2 + rnd(4), respectParity: rnd(3) > 0 };
            const pend = script.toPlan(P);
            const oferta = (id, par) => !opts.respectParity || C[id].kind === "el" || (C[id].sem % 2 ? 1 : 2) === par;
            let cabe = false;
            for (let m = 0; m < 2 ** pend.length && !cabe; m++) {
                const no2 = new Set(pend.filter((_, i) => m >> i & 1));
                cabe = no2.size <= opts.maxLoad && pend.length - no2.size <= opts.maxLoad && pend.every(id =>
                    oferta(id, no2.has(id) ? 3 - opts.par : opts.par) &&
                    C[id].pre.every(p => P.has(p) || (no2.has(id) && pend.includes(p) && !no2.has(p))));
            }
            assert.equal(script.fitsInTwoTerms(P, opts), cabe, JSON.stringify({ pend, opts }));
            contagem[cabe]++;
        }
        assert.ok(contagem.true > 40 && contagem.false > 40, JSON.stringify(contagem));
    } finally {
        switchCourse("nova");
    }
});

test("Estágio de Pedagogia conta toda a carga cumprida do curso (#82)", () => {
    switchCourse("pedagogia");
    try {
        // Só obrigatórias dos semestres 1 a 4, até perto dos 1120,1 h (35% de 3200,3 h)
        const P = new Set();
        let h = 0;
        for (const id of OBR) {
            if (h + C[id].h <= 1120) { P.add(id); h += C[id].h; }
        }
        assert.ok(h > 1050 && h < 1120.1, String(h));
        const abre = extra => {
            const passed = [...P, ...(extra.eletivas || [])];
            setState({ ...defaultState("pedagogia"), startHalf: 1, maxLoad: 12, passed, acHoras: extra.atpa || 0 });
            return simulate(0, 0).terms[0].taken.includes("ES5");
        };
        const falta = 1120.105 - h;
        assert.equal(abre({}), false, "só as obrigatórias não chegam a 35%");
        assert.equal(abre({ atpa: falta - 1 }), false);
        assert.equal(abre({ atpa: falta + 1 }), true, "as ATPA contam");
        perto(script.doneH(new Set([...P, "REIE", "DAPI", "PEFD"])), h + 66.6 + falta + 1, "até 2 eletivas contam", 0.01);
    } finally {
        switchCourse("nova");
    }
});
