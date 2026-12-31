/**
 * Estado Global e Persistência (state.js)
 *
 * - Mantém o estado global (S) e a sua persistência no localStorage e na File System Access API.
 * - Alterna o curso ativo sem recarregar a página (switchCourse).
 * - Reexporta a API pública dos módulos que antes viviam aqui, então quem importa de state.js
 *   não precisa mudar: constants.js, curriculum.js (grafo curricular) e sanitize.js (escape,
 *   sanitização e validação).
 */

import { KEY, LS, setActiveCourse } from "./curriculum.js";
import { defaultState, sanitizeState } from "./sanitize.js";

export { CURS, DEFAULT_COURSE_KEY, validateCourseConfig } from "./courses.js";
export * from "./constants.js";
export * from "./curriculum.js";
export * from "./sanitize.js";

// ---------- INSTÂNCIA DE ESTADO GLOBAL E PERSISTÊNCIA ----------
export let S = defaultState();
try {
    const saved = localStorage.getItem(LS);
    if (saved) S = sanitizeState(JSON.parse(saved), KEY);
} catch (e) {
    S = defaultState();
}

export const getState = () => S;
export const setState = next => {
    S = sanitizeState(next, KEY);
    return S;
};

/**
 * Alterna dinamicamente o curso ativo em tempo de execução sem recarregar a página (sem location.reload).
 * Reconstrói o grafo curricular, carrega ou aplica o estado e sincroniza a persistência.
 *
 * @param {string} newKey - Identificador do curso (chave em CURS).
 * @param {Object} [stateToApply=null] - Estado opcional a ser aplicado (por exemplo, ao importar JSON).
 * @returns {Object} O estado S atualizado e sanitizado do novo curso.
 */
export function switchCourse(newKey, stateToApply = null) {
    setActiveCourse(newKey);

    if (stateToApply) {
        S = sanitizeState(stateToApply, KEY);
    } else {
        try {
            const saved = localStorage.getItem(LS);
            S = saved ? sanitizeState(JSON.parse(saved), KEY) : defaultState(KEY);
        } catch (e) {
            S = defaultState(KEY);
        }
    }

    try {
        localStorage.setItem("curriculo-ativo", KEY);
        localStorage.setItem(LS, JSON.stringify(S));
    } catch (e) { }

    return S;
}

let fileHandle = null;
export const getFileHandle = () => fileHandle;
export const setFileHandle = fh => { fileHandle = fh; };

let writing = false;
let writeAgain = false;

/** Grava `S` no arquivo vinculado. Mudanças feitas durante uma gravação são gravadas logo depois dela. */
function writeLinkedFile() {
    if (!fileHandle) return;
    if (writing) {
        writeAgain = true;
        return;
    }
    writing = true;
    fileHandle.createWritable()
        .then(w => w.write(JSON.stringify(S, null, 2)).then(() => w.close()))
        .catch(() => { })
        .finally(() => {
            writing = false;
            if (writeAgain) {
                writeAgain = false;
                writeLinkedFile();
            }
        });
}

/** Salva o estado atual no localStorage e sincroniza com o arquivo JSON vinculado (se houver). */
export function persist() {
    S.savedAt = new Date().toISOString();
    try {
        localStorage.setItem(LS, JSON.stringify(S));
    } catch (e) { }
    const infoEl = document.getElementById("saveInfo");
    if (infoEl) {
        const linked = fileHandle ? " · arquivo vinculado: " + fileHandle.name : "";
        infoEl.textContent = "Autosave no navegador: " + new Date().toLocaleTimeString() + linked;
    }
    writeLinkedFile();
}
