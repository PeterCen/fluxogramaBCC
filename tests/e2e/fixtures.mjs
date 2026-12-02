import { test as base, expect } from "@playwright/test";

/**
 * `test` com uma regra extra: qualquer erro no console, exceção na página, requisição que falhou
 * ou resposta de erro (404, por exemplo) reprova o teste, inclusive violações da CSP.
 */
export const test = base.extend({
    page: async ({ page }, use) => {
        const problemas = [];
        page.on("console", msg => {
            if (msg.type() === "error") problemas.push(`console: ${msg.text()}`);
        });
        page.on("pageerror", err => problemas.push(`exceção: ${err.message}`));
        page.on("requestfailed", req => problemas.push(`requisição falhou: ${req.url()}`));
        page.on("response", res => {
            if (res.status() >= 400) problemas.push(`HTTP ${res.status()}: ${res.url()}`);
        });
        // O Chromium tem showSaveFilePicker, que abriria uma janela; o app usa o download no lugar
        await page.addInitScript(() => { delete window.showSaveFilePicker; });

        await use(page);

        expect(problemas, "erros no navegador").toEqual([]);
    }
});

export { expect };

/** Abre o app (opcionalmente em outro curso) e espera o fluxograma ser desenhado. */
export async function abrir(page, curso) {
    await page.goto(curso ? `/?curso=${curso}` : "/");
    await expect(page.locator(".card").first()).toBeVisible();
}

/** Vai para uma aba pelo id do painel (t-cur, t-tr, t-hor, t-enroll, t-cfg...). */
export async function irParaAba(page, id) {
    await page.locator(`#tab-${id}`).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
}
