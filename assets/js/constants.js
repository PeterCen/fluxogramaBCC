/**
 * Constantes de Domínio (constants.js)
 *
 * Listas e rótulos fixos usados pela lógica e pela interface: prioridades, fases, tipos de avaliação,
 * dias e horários de aula.
 */

export const PRIO = ["Auto", "Alta", "Média", "Baixa"];
export const STAT = ["Crítico", "Moderado", "Recuperável", "Bem viável"];
export const FASE = ["Consumindo", "Revisando", "Finalizada"];
export const TAGC = {
    "Auto": "b",
    "Alta": "r",
    "Média": "y",
    "Baixa": "g",
    "Crítico": "r",
    "Moderado": "y",
    "Recuperável": "g",
    "Bem viável": "b",
    "Consumindo": "b",
    "Revisando": "y",
    "Finalizada": "b"
};

export const VALID_TASK_TYPES = ["trabalho", "prova", "seminário", "outro"];
export const VALID_TASK_STATUS = ["pendente", "avaliando", "avaliada"];
export const VALID_SORTS_CUR = ["add", "nome", "prio", "risco"];
export const VALID_VIEWS_TR = ["list", "subjects", "cal"];
export const VALID_SORTS_TR = ["prio", "due", "subj", "pts"];
export const TYPE_ICON = {
    "trabalho": "📄",
    "prova": "📝",
    "seminário": "🎤",
    "outro": "📌"
};
export const TYPE_LABEL = {
    "trabalho" : "Trabalho",
    "prova" : "Prova",
    "seminário" : "Seminário",
    "outro" : "Outro"
};
export const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
export const HORAS = [
    "07:10/08:50",
    "09:05/10:45",
    "11:00/12:40",
    "14:00/15:40",
    "16:00/17:40"
];
