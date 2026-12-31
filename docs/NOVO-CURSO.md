# Como adicionar um novo PPC

Quando o IFSP publicar uma reformulação, retificação ou um novo PPC, siga estes passos. Não é
preciso alterar o código para o curso aparecer no seletor.

## 1. Guardar o PDF oficial

Salve em `docs/ppc/`, com nome sem acentos nem espaços (ex.: `AAAA.MM.DD-PPC-<CURSO>-PEP.pdf`).

Para extrair a matriz do PDF, rode `npx serve .` na raiz do projeto, abra `/tools/readPDF.html` e
arraste o arquivo. A ferramenta gera o bloco `"raw"`; **confira o resultado com o PDF**.

## 2. Criar o JSON do curso

Crie `assets/data/courses/<id>.json` (ex.: `bcc-2026.json`). Um bom ponto de partida é copiar o JSON
de um curso parecido.

| Campo | Conteúdo |
|---|---|
| `id` | Identificador: letras, números, `-` ou `_`, até 32 caracteres |
| `title`, `shortTitle`, `sub`, `icon` | Textos e ícone do topo da página |
| `label` | Texto do curso no seletor |
| `ls` | Chave do `localStorage`. **Use uma chave única**, senão dois cursos dividem o mesmo progresso |
| `unit` | `"aulas"` (aulas por semana, convertidas por `aulas * 19 * 50 / 60`) ou `"horas"` |
| `totalH` | Carga horária total do curso |
| `tccH` | Carga de cada etapa do TCC, em horas |
| `tccPct`, `tccRest` | Fração da carga das obrigatórias que libera o TCC, ou `tccRest: true` para liberar quando tudo o que falta cabe em dois semestres |
| `tccLbl` | Texto da regra exibido no card do TCC 1 |
| `estMinPct` | Fração mínima da carga total para liberar estágios (`0` se não houver) |
| `eletivas`, `eletDef`, `eletNeed`, `eletHeaderSub` | Siglas das eletivas, sugestão padrão, quantas são exigidas e subtítulo da coluna |
| `acReq`, `acName` | Horas exigidas e nome das atividades complementares |
| `acTable`, `acSections`, `acItems` | Se há tabela detalhada; seções e itens dela (veja `bcc-2022.json`) |
| `raw` | Matriz de disciplinas |

Cada disciplina em `raw` é `[sigla, nome, semestre, carga, extensao, prerequisitos]`:

- `semestre`: `1` a `8` para obrigatórias e estágios, `9` para eletivas, `10` para optativas,
  `11` e `12` para as etapas do TCC.
- O tipo também vem da **sigla**: as que começam com `TCC` são TCC e as que começam com `ES` são
  estágio (nos semestres `1` a `8`). Não use esses prefixos em outras disciplinas.
- `extensao`: `1` se tiver extensão curricular (faixa rosa no fluxograma), `0` caso contrário.
- `prerequisitos`: lista de siglas, como `["ALP1"]`. Todas precisam existir em `raw`.

## 3. Registrar no catálogo

Adicione em [`assets/data/courses/index.json`](../assets/data/courses/index.json). A ordem do arquivo
é a ordem do seletor, e o `id` deve ser igual ao do JSON do curso:

```json
{
  "id": "bcc-2026",
  "file": "bcc-2026.json",
  "label": "BCC — PPC 2026 (Integral)"
}
```

O seletor exibe o `label` do JSON do curso; mantenha os dois iguais.

## 4. Equivalência (se houver)

A aba Equivalência hoje cobre apenas as grades `antiga` e `nova` de Ciência da Computação, em
[`assets/data/equivalence/bcc-equivalence.json`](../assets/data/equivalence/bcc-equivalence.json).
Uma matriz envolvendo outro curso exige mudanças no código.

## 5. Validar

```bash
node tests/security-check.mjs
node --test tests/core-logic.test.mjs
```

Depois abra `/?curso=<id>` no navegador e confira o fluxograma, os pré-requisitos e a carga total.
