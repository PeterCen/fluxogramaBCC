import js from "@eslint/js";
import globals from "globals";

export default [
    { ignores: ["node_modules/", "docs/", "playwright-report/", "test-results/"] },
    js.configs.recommended,
    {
        rules: {
            // `catch (e) { }` é usado de propósito onde falhar (localStorage, por exemplo) não deve interromper o app
            "no-empty": ["error", { allowEmptyCatch: true }],
            "no-unused-vars": ["error", { caughtErrors: "none" }]
        }
    },
    {
        // Código do site e a ferramenta de leitura de PPC: executam no navegador
        files: ["assets/js/**/*.js", "tools/**/*.js"],
        languageOptions: { sourceType: "module", globals: globals.browser }
    },
    {
        // Testes e scripts: executam no Node (os testes também simulam o DOM)
        files: ["tests/**/*.{js,mjs}", "scripts/**/*.{js,mjs}", "*.mjs"],
        languageOptions: { sourceType: "module", globals: { ...globals.node, ...globals.browser } }
    }
];
