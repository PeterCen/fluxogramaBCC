/**
 * Salvar e carregar o progresso em JSON. (ui/io.js)
 */

import { KEY, S, setState, switchCourse, validateStateSchema, setFileHandle } from "../state.js";
import { toast, $ } from "./common.js";
import { inspectCard, build } from "./flow.js";
import { updateCourseInfo } from "./settings.js";
import { commit } from "../actions.js";

/** Liga os botões de salvar e carregar JSON. */
export function initIOEvents() {
    $("btnSave").onclick = async () => {
        const txt = JSON.stringify(S, null, 2);
        if (window.showSaveFilePicker) {
            try {
                const fh = await window.showSaveFilePicker({
                    suggestedName: "estado-curso.json",
                    types: [{ description: "JSON", accept: { "application/json": [".json"] } }]
                });
                setFileHandle(fh);
                const w = await fh.createWritable();
                await w.write(txt);
                await w.close();
                commit();
                return;
            } catch (e) {
                if (e.name === "AbortError") return;
            }
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
        a.download = "estado-curso.json";
        a.click();
    };

    $("btnLoad").onclick = () => $("fileIn").click();
    $("fileIn").onchange = async e => {
        const f = e.target.files[0];
        if (!f) return;
        try {
            const text = await f.text();
            let j;
            try {
                j = JSON.parse(text);
            } catch (parseErr) {
                throw new Error("Sintaxe JSON corrompida ou inválida: " + parseErr.message, { cause: parseErr });
            }
            const validation = validateStateSchema(j);
            if (!validation.valid) {
                throw new Error(validation.errors.join("\n• "));
            }
            const targetCur = validation.targetCur;
            if (targetCur !== KEY) {
                switchCourse(targetCur, j);
                if (typeof history !== "undefined" && typeof history.replaceState === "function" &&
                    typeof location !== "undefined" && location.search) {
                    const url = new URL(location.href);
                    url.searchParams.delete("curso");
                    history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
                }
                inspectCard(null);
                updateCourseInfo();
                build();
                commit();
                toast("Curso alternado e backup importado com sucesso!");
            } else {
                setState(j);
                commit();
                toast("Backup importado com sucesso!");
            }
        } catch (err) {
            alert("Não foi possível carregar o arquivo JSON:\n• " + err.message);
        }
        e.target.value = "";
    };
}
