import fs from "node:fs";
import { test, expect, abrir, irParaAba } from "./fixtures.mjs";

const manifesto = JSON.parse(fs.readFileSync("assets/data/courses/index.json", "utf8"));
const cursos = manifesto.courses.map(c => ({
    id: c.id,
    ...JSON.parse(fs.readFileSync(`assets/data/courses/${c.file}`, "utf8"))
}));

const card = (page, id) => page.locator(`.card[data-id="${id}"]`);

for (const curso of cursos) {
    test(`carrega o curso ${curso.id} com todas as disciplinas`, async ({ page }) => {
        await abrir(page, curso.id);
        await expect(page).toHaveTitle(new RegExp(curso.shortTitle.replace(/[()]/g, "\\$&")));
        await expect(page.locator("#curSw")).toHaveValue(curso.id);
        await expect(page.locator(".card")).toHaveCount(curso.raw.length);
        await expect(page.locator("#kpis .kpi").first()).toBeVisible();
    });
}

test("o seletor lista os cursos do catálogo e troca de curso sem recarregar", async ({ page }) => {
    await abrir(page);
    await expect(page.locator("#curSw option")).toHaveCount(cursos.length);

    const outro = cursos.find(c => c.id === "pedagogia");
    await page.locator("#curSw").selectOption("pedagogia");
    await expect(page.locator(".card")).toHaveCount(outro.raw.length);
});

test("aprovar uma disciplina aprova os pré-requisitos e persiste ao recarregar", async ({ page }) => {
    await abrir(page);
    await card(page, "ALP2").click();
    await expect(card(page, "ALP2")).toHaveClass(/passed/);
    await expect(card(page, "ALP1")).toHaveClass(/passed/);

    await page.reload();
    await expect(card(page, "ALP2")).toHaveClass(/passed/);

    // Desmarcar um pré-requisito desmarca as disciplinas que dependem dele
    await card(page, "ALP1").click();
    await expect(card(page, "ALP1")).not.toHaveClass(/passed/);
    await expect(card(page, "ALP2")).not.toHaveClass(/passed/);
});

test("aprovar pelo fluxograma tira de \"Cursando agora\" a matéria e os pré-requisitos", async ({ page }) => {
    await abrir(page);
    for (const id of ["ALP1", "ALP2", "COEX"]) {
        await card(page, id).locator('[data-card-act="cur"]').click();
    }
    await expect(page.locator("#curBody tr")).toHaveCount(3);

    await card(page, "ALP2").click();
    await expect(page.locator("#toast")).toContainText("Cursando agora");
    await expect(page.locator("#curBody tr")).toHaveCount(1);
    await expect(page.locator('#curBody tr[data-id="COEX"]')).toHaveCount(1);

    await page.reload();
    await expect(card(page, "ALP2")).toHaveClass(/passed/);
    await expect(page.locator("#curBody tr")).toHaveCount(1);
});

test("cadastra uma matéria em curso e uma atividade, e mantém ao recarregar", async ({ page }) => {
    await abrir(page);
    await irParaAba(page, "t-cur");
    await page.locator("#btnToggleCurForm").click();
    await page.locator("#curSel").selectOption("ALP1");
    await page.locator("#curAdd").click();
    await expect(page.locator('#curBody tr[data-id="ALP1"]')).toBeVisible();

    await irParaAba(page, "t-tr");
    await page.locator("#btnToggleForm").click();
    await page.locator("#trSubj").selectOption("ALP1");
    await page.locator("#trTitle").fill("Prova 1");
    await page.locator("#trDue").fill("2026-12-20");
    await page.locator("#trPts").fill("4");
    await page.locator("#trAdd").click();
    await expect(page.locator("#trListBody")).toContainText("Prova 1");

    await page.reload();
    await irParaAba(page, "t-tr");
    await expect(page.locator("#trListBody")).toContainText("Prova 1");
});

test("a inscrição recomenda a matéria e aplica em Cursando agora e em Horários", async ({ page }) => {
    await abrir(page);
    await irParaAba(page, "t-enroll");
    await page.locator('.enroll-slot-select[data-week-id="1"][data-slot="0-0"]').selectOption("ALP1");
    await page.locator("#btnRunAnalysis").click();
    await expect(page.locator("#enrollResultsSection")).toBeVisible();

    // O botão pede confirmação com dois cliques
    await page.locator("#btnApplyEnroll").click();
    await page.locator("#btnApplyEnroll").click();

    await irParaAba(page, "t-cur");
    await expect(page.locator('#curBody tr[data-id="ALP1"]')).toBeVisible();
    await irParaAba(page, "t-hor");
    await expect(page.locator('#horBody select[data-c="0-0"]')).toHaveValue("ALP1");
});

test("a inscrição bloqueia o TCC ainda não liberado e mostra o motivo (#88)", async ({ page }) => {
    await abrir(page);
    await irParaAba(page, "t-enroll");
    await page.locator('.enroll-slot-select[data-slot="0-0"]').first().selectOption("TCC1");
    await page.locator('.enroll-slot-select[data-slot="0-1"]').first().selectOption("ALP1");
    await page.locator("#btnRunAnalysis").click();

    const linha = id => page.locator("#enrollResultsSection tr", { has: page.locator("b", { hasText: new RegExp(`^${id}$`) }) });
    await expect(linha("TCC1")).toContainText("Bloqueada");
    await expect(linha("TCC1")).toContainText("O TCC 1 exige 75%");
    await expect(linha("ALP1")).toContainText("Recomendada");
});

test("salva o progresso em JSON, limpa e carrega de volta", async ({ page }, testInfo) => {
    await abrir(page);
    await card(page, "ALP1").click();
    await expect(card(page, "ALP1")).toHaveClass(/passed/);

    await irParaAba(page, "t-cfg");
    const download = page.waitForEvent("download");
    await page.locator("#btnSave").click();
    const arquivo = testInfo.outputPath("backup.json");
    await (await download).saveAs(arquivo);
    const salvo = JSON.parse(fs.readFileSync(arquivo, "utf8"));
    expect(salvo.curriculo).toBe("nova");
    expect(salvo.passed).toContain("ALP1");

    await page.locator("#btnClear").click();
    await page.locator("#btnClear").click();
    await expect(card(page, "ALP1")).not.toHaveClass(/passed/);

    await page.locator("#fileIn").setInputFiles(arquivo);
    await expect(card(page, "ALP1")).toHaveClass(/passed/);
});

test("carregar um backup de outro curso troca o curso do app", async ({ page }) => {
    await abrir(page);
    const pedagogia = cursos.find(c => c.id === "pedagogia");
    const backup = { curriculo: "pedagogia", passed: [pedagogia.raw[0][0]] };

    await irParaAba(page, "t-cfg");
    await page.locator("#fileIn").setInputFiles({
        name: "pedagogia.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(backup))
    });
    await expect(page.locator("#curSw")).toHaveValue("pedagogia");
    await expect(page.locator(".card")).toHaveCount(pedagogia.raw.length);
    await expect(card(page, pedagogia.raw[0][0])).toHaveClass(/passed/);
});

test("aprovar libera o horário da matéria, e \"Avaliada\" pede a nota", async ({ page }) => {
    await abrir(page);
    await card(page, "COEX").locator('[data-card-act="cur"]').click();
    await irParaAba(page, "t-hor");
    const horario = page.locator('#horBody select[data-c="0-0"]');
    await horario.selectOption("COEX");
    await expect(horario).toHaveValue("COEX");

    await irParaAba(page, "t-tr");
    await page.locator("#btnToggleForm").click();
    await page.locator("#trSubj").selectOption("COEX");
    await page.locator("#trTitle").fill("Prova 1");
    await page.locator("#trAdd").click();
    const status = page.locator('#trListBody [data-act="set-status"]');
    await status.selectOption("avaliada");
    await expect(page.locator("#toast")).toContainText("Lance a nota");
    await expect(status).toHaveValue("avaliando");

    await irParaAba(page, "t-flow");
    await card(page, "COEX").click();
    await irParaAba(page, "t-hor");
    await expect(horario).toHaveValue("");
});

test("matéria nova começa com 0 aulas cumpridas pelo card e pelo formulário (#69)", async ({ page }) => {
    await abrir(page);
    await card(page, "COEX").locator('[data-card-act="cur"]').click();
    await irParaAba(page, "t-cur");
    await page.locator("#btnToggleCurForm").click();
    await page.locator("#curSel").selectOption("ALP1");
    await page.locator("#curFalt").fill("2");
    await page.locator("#curAdd").click();
    await expect(page.locator("#toast")).toContainText("aulas cumpridas");

    const linha = id => page.locator(`#curBody tr[data-id="${id}"]`);
    for (const id of ["COEX", "ALP1"]) {
        await expect(linha(id).locator('[data-k="cum"]')).toHaveValue("0");
    }
    await expect(linha("COEX")).toContainText("frequência 100%");
    await expect(linha("ALP1")).toContainText("confira as aulas cumpridas");
    await linha("ALP1").locator('[data-k="cum"]').fill("20");
    await linha("ALP1").locator('[data-k="cum"]').press("Tab");
    await expect(linha("ALP1")).toContainText("frequência 90%");
});

test("avisa que o IFA é obrigatório quando nem a nota máxima chega a 6 (#50)", async ({ page }) => {
    await abrir(page);
    await card(page, "COEX").locator('[data-card-act="cur"]').click();
    await irParaAba(page, "t-cur");
    const linha = page.locator('#curBody tr[data-id="COEX"]');
    const preencher = async (campo, valor) => {
        await linha.locator(`[data-k="${campo}"]`).fill(valor);
        await linha.locator(`[data-k="${campo}"]`).press("Tab");
    };
    const situacao = linha.locator("[data-goal]");

    await preencher("nota", "3");
    await expect(linha.locator('[data-k="pts"]')).toHaveValue("7");
    await expect(situacao).toContainText("precisa de 3 de 7");
    await preencher("pts", "2");
    await expect(situacao).toContainText("IFA obrigatório: máx. 5");
    await expect(page.locator("#toast")).toContainText("IFA obrigatório");
    await preencher("nota", "1");
    await expect(situacao).toContainText("abaixo do mínimo do IFA");

    await irParaAba(page, "t-tr");
    await page.locator('.tr-v-btn[data-v="subjects"]').click();
    await expect(page.locator("#subj-card-COEX")).toContainText("abaixo do mínimo do IFA");
});

test("a migração de grade avisa que o TCC não consta da matriz oficial e não o leva (#80)", async ({ page }) => {
    await abrir(page);
    await card(page, "ALP1").click();
    await card(page, "TCC1").click();
    await expect(card(page, "TCC1")).toHaveClass(/passed/);

    await irParaAba(page, "t-equiv");
    await expect(page.locator("#equivBody")).not.toContainText("TCC");
    let mensagem = "";
    page.once("dialog", d => { mensagem = d.message(); return d.accept(); });
    await page.locator("#btnApplyEquiv").click();

    await expect(page.locator("#curSw")).toHaveValue("antiga");
    expect(mensagem).toContain("O TCC não consta da matriz oficial");
    await expect(card(page, "AP1C1")).toHaveClass(/passed/);
    await expect(card(page, "TCC1")).not.toHaveClass(/passed/);
});

test("rejeita um arquivo JSON que não é um backup", async ({ page }) => {
    await abrir(page);
    await irParaAba(page, "t-cfg");
    const mensagem = new Promise(resolve => page.once("dialog", async dialog => {
        resolve(dialog.message());
        await dialog.accept();
    }));
    await page.locator("#fileIn").setInputFiles({
        name: "qualquer.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ foo: 1 }))
    });
    expect(await mensagem).toContain("Não foi possível carregar o arquivo JSON");
});

test("\"Limpar progresso\" apaga o progresso, mas mantém as configurações", async ({ page }) => {
    await abrir(page);
    await card(page, "ALP1").click();
    await expect(card(page, "ALP1")).toHaveClass(/passed/);
    await irParaAba(page, "t-cur");
    await page.locator("#btnToggleCurForm").click();
    await page.locator("#curSel").selectOption("ALP2");
    await page.locator("#curAdd").click();
    await expect(page.locator('#curBody tr[data-id="ALP2"]')).toBeVisible();

    await irParaAba(page, "t-cfg");
    await page.locator("#maxLoad").fill("5");
    await page.locator("#btnClear").click();
    await page.locator("#btnClear").click();

    await expect(page.locator("#curBody tr")).toHaveCount(0);
    await expect(page.locator("#maxLoad")).toHaveValue("5");
    await irParaAba(page, "t-flow");
    await expect(page.locator(".card.passed")).toHaveCount(0);

    await page.reload();
    await expect(page.locator(".card.passed")).toHaveCount(0);
    await irParaAba(page, "t-cfg");
    await expect(page.locator("#maxLoad")).toHaveValue("5");
});
