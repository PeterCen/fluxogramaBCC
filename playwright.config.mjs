import { defineConfig, devices } from "@playwright/test";

const PORTA = 4173;

export default defineConfig({
    testDir: "tests/e2e",
    retries: process.env.CI ? 1 : 0,
    reporter: "list",
    use: {
        baseURL: `http://localhost:${PORTA}`,
        trace: "retain-on-failure"
    },
    projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
    // O app precisa de HTTP (fetch dos JSONs e ES Modules); o mesmo servidor do README
    webServer: {
        command: `npx --no-install serve -l ${PORTA} .`,
        url: `http://localhost:${PORTA}`,
        reuseExistingServer: !process.env.CI
    }
});
