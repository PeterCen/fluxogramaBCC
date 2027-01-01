# Arquitetura

Detalhes técnicos do Fluxograma. Para rodar e contribuir, veja o [README](../README.md). A origem e a verificação de cada fórmula estão em [FORMULAS.md](FORMULAS.md).

## Visão geral

Aplicação estática em HTML, CSS e ES Modules, sem dependências nem etapa de build. Os cursos são
arquivos JSON carregados com `fetch`, e o progresso fica no `localStorage` do navegador.

O `package.json` existe só para as ferramentas de desenvolvimento (ESLint e Playwright); o site não importa nenhum pacote.

## Fluxo do estado

1. Um evento da interface chama uma ou mais **ações** (`assets/js/actions.js`, ou
   `enrollment-core.js` para a inscrição). As ações só alteram o estado global `S`.
2. O tratador chama **`commit()`**, que ajusta os valores derivados (notas sincronizadas com as
   avaliações e ofertas de inscrição válidas), redesenha e salva.
3. O redesenho é `update()` (`assets/js/ui.js`), registrado em `commit()` pelo `script.js`.
   `update()` apenas desenha: não altera `S`.

Regras para mudanças:

- A interface não escreve em `S` diretamente; crie ou use uma ação, com teste.
- Campo novo em `S` precisa entrar em `defaultState()` e `sanitizeState()`, senão se perde ao recarregar.
- Casos que só precisam salvar, sem redesenhar a tela inteira, chamam `persist()`.

## Funcionalidades e algoritmos

- **Aplicativo Único Orientado a Dados (1 JSON por Curso)**: o seletor no topo (`#curSw`) e o parâmetro de URL `?curso=<id>` alternam dinamicamente entre qualquer curso cadastrado em `assets/data/courses/index.json` — atualmente **Ciência da Computação — PPC 2022** (`bcc-2022.json`), **Ciência da Computação — PPC 2018** (`bcc-2018.json`) e **Licenciatura em Pedagogia — PPC 2023** (`pedagogia-2023.json`). Todos os cursos compartilham o mesmo motor completo (fluxograma, cursando agora, trabalhos e provas, horários, plano estimado, atividades complementares e feedback), eliminando cópias de código por pasta. Cada curso salva seu progresso separadamente em sua própria chave do `localStorage`, e o JSON exportado guarda o campo `curriculo` para trocar automaticamente de curso ao ser importado.
  - **Como adicionar um novo curso**: veja [NOVO-CURSO.md](NOVO-CURSO.md).
  - Grade antiga BCC (PPC 2018): 55 obrigatórias, 9 eletivas (mínimo 2 = 126,6 h), Libras optativa, TCC de 100 h (2×50 h), 80 h de atividades complementares, total 3251 h.
  - Licenciatura em Pedagogia (PPC 2023): 47 obrigatórias, 4 estágios supervisionados (`ES5` a `ES8`, total 400 h, liberados após 35% da carga horária mínima), 4 eletivas (escolher 2 = 66,6 h) e 200 h de Atividades Teórico-Práticas de Aprofundamento, total 3200,3 h. O endereço `/pedagogia/` redireciona automaticamente para `/?curso=pedagogia`.

- **Desacoplamento de Dados e Lógica (Scripts em `scripts/` vs. JSON Puro em `assets/data/courses/`)**: as matrizes curriculares foram completamente desacopladas do código JavaScript de execução e transformadas em arquivos JSON puros (`assets/data/courses/*.json`). Os scripts e matrizes históricas de extração dos PDFs (`raw_new.js`, `raw_old.js`) foram movidos para a pasta [`scripts/`](../scripts/), acompanhados de documentação detalhada ([`scripts/README.md`](../scripts/README.md)) e de um script utilitário de auditoria e paridade (`scripts/convert_raw_to_json.mjs`).

- **Abas Acessíveis (WAI-ARIA & Teclado)**: a página é dividida em Fluxograma, Plano estimado, Cursando agora, Trabalhos e Provas, Horários, Inscrição, Atividades Compl., Equivalência, Configurações, Como funciona e Feedback, utilizando `role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-selected`, `aria-controls` e *roving tabindex* (`0`/`-1`), com navegação completa por teclado (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Space`). O resumo (KPIs e barra de progresso) fica sempre visível no topo; a última aba usada é lembrada.

- **Avaliação e Decisão de Inscrição no Semestre (`🎯 Inscrição`)**:
  - **Estrutura Dinâmica de Semanas Abertas e Empilhadas**: a interface inicia com 1 semana de turmas por padrão (`Semana 1`) e permite adicionar novas semanas dinamicamente (`➕ Adicionar Semana`) ou excluí-las (`🗑️ Excluir Semana`), exibindo todas as grades abertas e empilhadas verticalmente para visualização simultânea sem abas escondidas.
  - **Seleção Direta nas Células com Filtragem Inteligente de Requisitos**: o usuário cadastra as turmas e horários ofertados pela instituição diretamente nos seletores de cada célula da grade (`Horas` × `Seg-Sex`). Os dropdowns filtram em tempo real apenas as disciplinas **não concluídas** e cujos **pré-requisitos foram 100% cumpridos** no histórico escolar, organizadas por semestre letivo e seção dedicada a eletivas/optativas.
  - **Algoritmo de Tomada de Decisão e Maximização de Disciplinas**:
    - **Maximização Estrita de Quantidade (|M|)**: o algoritmo exato prioriza colocar a maior quantidade possível de matérias na semana sem choque de horários (respeitando `S.maxLoad`).
    - **Priorização de Semestres Anteriores / Básicos**: em caso de matérias igualmente importantes no caminho crítico, o algoritmo prioriza a disciplina de semestre curricular anterior (mais básica), quitando pendências antes de avançar para períodos finais.
    - **Avaliação de Trocas Multi-Matérias (1 vs N)**: detecta e destaca explicitamente quando cancelar/não cursar 1 matéria viabiliza alocar 2 ou mais disciplinas na grade semanal (`🔄 Otimização de Quantidade de Matérias (Trocas 1 vs N)`), detalhando o ganho líquido de disciplinas.
    - **Caminho Crítico e Impacto na Formatura**: avalia o impacto no tempo de conclusão ($\Delta T$ semestres adiados via simulação determinística), profundidade no grafo (`depth`) e desbloqueio imediato de pré-requisitos para o próximo semestre.
  - **Aplicação Unificada em 1 Clique (`🚀 Aplicar`)**:
    - Inscreve as disciplinas recomendadas diretamente na aba **"Cursando agora"** (`S.current`) com carga horária e parâmetros de acompanhamento.
    - Preenche e organiza automaticamente a grade semanal da aba **"Horários"** (`S.hor.cells`), eliminando choques e limpando slots obsoletos, preservando anotações de salas existentes.

- **Aba de Equivalência Curricular Bidirecional (PPC 2018 ↔ PPC 2022/2023)**:
  - **Matriz Oficial Certificada**: baseada integralmente no documento formal assinado digitalmente pela Coordenação de Curso (`equivalencia-materias.pdf`, SUAP nº 1787471 · Código de Autenticação 406de5f92c · Portaria CBCC-PEP · Coordenador Prof. André Luis Olivete).
  - **Suporte Bidirecional Completo**:
    - **Grade Antiga (PPC 2018) ➔ Grade Nova (PPC 2022/2023)**: mapeia as 65 disciplinas do documento (55 equivalentes diretas e 10 sem correspondência: `EL1C1`, `LACC1`, `LOGC1`, `FDSC2`, `FNCC4`, `TBDC5`, `CEMC6`, `TESC0`, `TEPC0`, `TPWC0`).
    - **Grade Nova (PPC 2022/2023) ➔ Grade Antiga (PPC 2018)**: mapeia as 63 disciplinas do documento (55 equivalentes diretas e 8 sem correspondência: `EDG1`, `EXT1`, `EXT2`, `ACAL`, `EXT3`, `EXT4`, `TCOM`, `SMIC`).
  - **Cruzamento em Tempo Real com o Progresso do Aluno**: a tabela detecta automaticamente as disciplinas concluídas (`S.passed`) e calcula instantaneamente no topo os KPIs de horas e disciplinas aproveitadas vs. perdidas.
  - **Simulação e Migração Automática (`⚡ Simular Migração de Matérias`)**: permite migrar o plano de estudos de um PPC para o outro com 1 clique, alternando a grade ativa sem recarregar a página e preservando apenas as disciplinas formalmente aproveitadas. O TCC não consta do documento oficial, então não é levado, e o aluno é avisado.
  - **Equivalências Intercursos**: exibe equivalências com outros cursos do IFSP Câmpus Presidente Epitácio (BEE — Bacharelado em Engenharia Elétrica, TPG — Processos Gerenciais, CLP — Licenciatura em Pedagogia).
  - **Filtros e Busca**: busca em tempo real por sigla ou nome (origem e destino), filtro por semestre (1º ao 8º e Eletivas/Optativas) e filtro por status (todas, com equivalência, sem correspondência ou aprovadas pelo aluno).

- **Fluxograma (Desktop, Mobile/Touch, Teclado e Fallback em Lista)**:
  - **Grafo Visual**: disciplinas em colunas por semestre (1º ao 8º), eletivas/optativas e TCC, ligadas por setas de pré-requisito.
  - **Suporte Mobile / Touch (sem depender de hover ou duplo clique)**: barra de modo de toque (`✓ Aprovar`, `📚 Cursando`, `🔍 Pré-requisitos`), botões diretos de 1 toque (`📚` e `🔍`) em cada card e painel interativo de inspeção (`#flowInspect`) com chips dos pré-requisitos e matérias liberadas.
  - **Navegação por Teclado nos Cards**: cada card possui `tabindex="0"`, `role="button"`, `aria-pressed`, navegação espacial entre colunas/linhas com as setas direcionais e atalhos (`Enter`/`Espaço` para ação principal, `C` para cursando, `I` para inspecionar pré-requisitos, `S` para eletiva, `Esc` para fechar inspeção).
  - **Fallback em Lista Responsiva por Semestre (`#flowFallback`) e `<noscript>`**: visão alternativa em lista por semestre (ativada automaticamente em telas pequenas `<= 700px` ou alternável a qualquer momento na barra do fluxograma) com pré-requisitos e dependentes explícitos em texto e botões de 1 toque, além de fallback `<noscript>` com links diretos para os PDFs dos PPCs.
  - Cores: aprovada (verde), disponível (azul), bloqueada (cinza); disciplinas de extensão com faixa rosa.
- **Checkpoint de aprovação**: clicar numa disciplina marca/desmarca "aprovada"; desmarcar remove as dependentes. Matéria aprovada (e pré-requisito aprovado em cascata) sai de "Cursando agora". Duplo clique marca como "cursando agora". Há atalho "marcar tudo até o semestre N".
- **Estimativa de tempo para concluir**:
  - Oferta par/ímpar: 1º semestre do ano oferece semestres 1, 3, 5 e 7; o 2º oferece 2, 4, 6 e 8 (pode ser desligado).
  - Planejador guloso que prioriza disciplinas que liberam a maior cadeia em semestres (caminho crítico, contando a oferta par/ímpar) e, no empate, as de maior carga, com limite de disciplinas por semestre.
  - Três cenários: **mínimo** (sem imprevistos), **provável** (mediana) e **pessimista** (percentil 90) de uma simulação Monte Carlo (1000 rodadas) com chance configurável de falha (não oferta, choque, reprovação).
  - Cada disciplina pendente mostra o semestre previsto; há uma linha do tempo com o plano.
- **Cursando agora**: por matéria, nota atual, pontos a receber, faltas e aulas; calcula o risco de reprovar (faltas + nota), prioridade automática e fase.
- **Trabalhos e Provas**: junta as avaliações por matéria (data, pontos que vale, pontos obtidos, esforço em horas).
  - **Importância** = peso na matéria (pontos ÷ total da matéria, mín. 10) ajustado pelo risco de reprovar; **urgência** = folga entre o prazo e o esforço necessário (horas/dia configurável); **prioridade** = 55% importância + 45% urgência.
  - Ranking com a ordem sugerida de execução e calendário mensal que mostra entregas/provas e as horas planejadas de cada dia (o plano é recalculado dia a dia; avisa quando uma atividade não cabe).
- **Horários**: grade semanal de aulas e salas, integrada ao "Cursando agora": a matéria que sai de lá libera os seus horários, e a sala anotada é mantida.
- **Atividades complementares**: tabela do Anexo III (grade nova) com limites por atividade/grupo, ou total de horas manual (grade antiga).
- **Configurações**: próximo semestre letivo a cursar, máximo de disciplinas por semestre, chance de não cursar uma disciplina (usada no cenário provável/pessimista), aproveitamento esperado nas avaliações que faltam, base dos 75% que liberam o TCC 1 (padrão: disciplinas obrigatórias), oferta par/ímpar e atividades complementares concluídas. Também ficam aqui salvar/carregar JSON, checkpoint rápido e limpar progresso.
- **Risco de reprovar (por matéria)**: combina faltas e nota. Faltas: limite de 25% das aulas previstas, projetando 60% do ritmo atual nas aulas restantes (risco 0 quando não dá mais para passar do limite). Nota: compara o % dos pontos a receber necessário para chegar a 6 com o aproveitamento esperado; se a nota máxima possível for ≥ 4, a IFA reduz esse risco em 25%. É uma estimativa, não uma previsão. A prioridade "Auto" é Alta quando o risco está entre 15% e 75%, e Baixa fora disso.
- **Como funciona**: aba dentro da página com as regras e simplificações do modelo.
- **Salvamento e Importação em JSON com Validação de Esquema**:
  - Autosave no `localStorage` do navegador e troca reativa em tempo de execução (`switchCourse()`) sem recarregar a página (`location.reload()`), reconstruindo o grafo curricular e a interface instantaneamente.
  - Validação estrita de esquema (`validateStateSchema()`): antes de carregar qualquer arquivo JSON, o sistema valida a integridade estrutural, a compatibilidade de currículo e a presença dos campos essenciais, rejeitando arquivos corrompidos ou incompatíveis com mensagens detalhadas de erro.
  - Botões Salvar/Carregar JSON; no Chrome/Edge o arquivo fica vinculado e é atualizado a cada mudança (File System Access API). Nos demais navegadores, baixa o arquivo.
  - Os campos salvos são os de `defaultState()` em `assets/js/sanitize.js`: dados acadêmicos (`passed`, `electivePlan`, `current`, `tasks`, `hor`, `ac`, `acHoras`, `enrollOffers`, `enrollWeeks`), preferências, filtros e `savedAt`.

## Estrutura do projeto

- `index.html` — aplicação única orientada a dados (abas, controles, tabelas e Content Security Policy).
- `assets/data/courses/index.json` — catálogo manifesto dos cursos disponíveis no sistema.
- `assets/data/courses/bcc-2022.json`, `bcc-2018.json`, `pedagogia-2023.json` — arquivos JSON independentes por curso (metadados, regras de TCC/estágio, atividades complementares e matriz curricular).
- `assets/data/equivalence/bcc-equivalence.json` — matriz estruturada em JSON puro com as 65 disciplinas de 2018 e 63 de 2022/2023 (sem o TCC), mapeamento bidirecional e metadados de autenticidade (SUAP nº 1787471).
- `assets/js/actions.js` — ações que alteram o estado `S` e `commit()`, que salva e redesenha. A interface não escreve em `S` diretamente.
- `assets/js/courses.js` — carregador e validador de schema (`validateCourseConfig()`) dos arquivos JSON de cursos.
- `assets/js/state.js` — estado global (`S`), persistência (`persist()`), alternância de curso sem reload (`switchCourse()`) e reexportação da API dos módulos abaixo, então quem importa de `state.js` não depende da divisão.
- `assets/js/curriculum.js` — curso ativo (`KEY`, `CUR`), grafo curricular (`C`, `ORDER`, `anc`, `desc`, `depth`, `rebuildCourseGraph()`) e `setActiveCourse()`.
- `assets/js/sanitize.js` — escape de HTML (`esc()`), estado padrão (`defaultState()`), sanitização (`sanitizeState()`) e validação formal de JSON (`validateStateSchema()`).
- `assets/js/constants.js` — prioridades, fases, tipos de avaliação, dias e horários.
- `assets/js/risk.js` — cálculo de risco de reprovação (`risk()`, `riskMap()`), prioridade automática (`effPrio()`), sincronização de notas de avaliações (`syncSubjectGrades()`) e calculadora do Anexo III (`acCalc()`).
- `assets/js/planner.js` — planejador guloso de semestres por caminho crítico (`simulate()`), seleção de eletivas (`electivesPlanned()`), regras de TCC/estágio (`tccOpen()`) e simulação Monte Carlo (`monte()`, `seed()`).
- `assets/js/calendar.js` — utilitários de datas, fórmulas de importância/urgência/prioridade (`importance()`, `urgency()`, `prioOf()`) e planejador diário de estudo no calendário (`planTasks()`).
- `assets/js/equivalence.js` — matriz de equivalência bidirecional (`migratePassedDisciplines()`, `filterEquivalence()`, `calcEquivalenceStats()`, `renderEquivalence()`).
- `assets/js/enrollment-core.js` — algoritmos e estado da inscrição, sem DOM: semanas de oferta, pré-requisitos e liberação do TCC e dos estágios (`blockReason()`, com as regras de `planner.js`), maximização de matérias (cardinalidade), desempates por semestre básico, trocas multi-matérias (1 vs N) e aplicação em Cursando e Horários.
- `assets/js/enrollment-ui.js` — renderização e eventos da aba Inscrição.
- `assets/js/ui.js` — ponto de entrada da interface: reexporta a API pública e orquestra `update()` e `initEvents()`.
- `assets/js/ui/` — um módulo por área: `tabs.js`, `flow.js` e `flow-panels.js` (fluxograma), `current.js`, `tasks.js` e `task-views.js` (prazos), `schedule.js`, `ac.js`, `settings.js`, `io.js` (salvar e carregar JSON) e `common.js`.
- `assets/js/script.js` — ponto de entrada principal que inicializa e reexporta os módulos da aplicação.
- `assets/js/feedback.js` e `assets/js/config.js` — chamada para envio de feedback via Formspree.
- `assets/css/styles.css` e `assets/img/` — estilos e ícone.
- `pedagogia/index.html` e `assets/js/redirect-pedagogia.js` — redirecionamento compatível de `/pedagogia/` para `/?curso=pedagogia`.
- `scripts/` — scripts e matrizes históricas de extração dos PDFs (`raw_new.js`, `raw_old.js`), auditoria de equivalência (`extract_equivalence.mjs`), conversão (`convert_raw_to_json.mjs`), automação de cache busting (`cache_bust.mjs`) e documentação do pipeline (`scripts/README.md`).
- `tests/security-check.mjs` — suíte automatizada de análise estática (`innerHTML` vs `esc()`), validação dos JSONs de cursos, testes de acessibilidade WAI-ARIA/fallbacks e fuzzing anti-XSS.
- `tests/core-logic.test.mjs` — testes unitários da lógica pura de domínio (grafo de pré-requisitos, cálculo de risco, planejador guloso de semestres, simulação Monte Carlo, planejador diário de tarefas, atividades complementares, catálogo multi-curso e equivalência).
- `.githooks/pre-commit` — hook de pré-commit que executa a verificação de segurança e os testes unitários antes de permitir novos commits.
- `.github/workflows/security.yml` — workflow de CI (GitHub Actions) que valida pushes e pull requests automaticamente.
- `docs/ppc/` — PPCs e documento formal de equivalência usados como fonte oficial dos dados (`equivalencia-materias.pdf`, Ciência da Computação nova e antiga, e Pedagogia).
- `tools/readPDF.html` e `tools/readPDF.js` — ferramenta que lê o PDF de um PPC no navegador e gera o bloco `raw` do JSON do curso (sirva a raiz do projeto e abra `tools/readPDF.html`).
- `docs/ARCHITECTURE.md` (este documento) e `docs/NOVO-CURSO.md` (como cadastrar um PPC).
- `.mailmap` — unifica os nomes de autores no `git log`.

## Segurança, acessibilidade e testes

Há três camadas: testes de lógica e segurança em Node (DOM simulado), lint e testes em navegador real em `tests/e2e/` (Playwright, que também reprovam qualquer erro de console ou 404).

Para garantir qualidade, acessibilidade e impedir regressões ou vulnerabilidades de Cross-Site Scripting (XSS), o projeto conta com defesa em profundidade e testes automatizados:

1. **Escape Sistemático de HTML (`esc()`)**: todas as interpolações dinâmicas nos templates atribuídos a `innerHTML` (nos módulos de `assets/js/`) passam por `esc()`, que escapa `&`, `<`, `>`, `"` e `'`.
2. **Sanitização Estrita de Estado e JSON (`sanitizeState()`)**: todo estado lido do `localStorage` ou importado via arquivo `.json` é validado por schema antes de uso — bloqueando *Prototype Pollution* (`Object.prototype.hasOwnProperty.call`), forçando conversão e limites (*clamping*) para campos numéricos (`nota`, `pts`, `got`, `falt`, `cum`, `prev`, `eff`, `failRate`, `startYear`, etc.) e validando campos enumerados contra *allowlists*.
3. **Content Security Policy (CSP)**: `index.html` define `script-src 'self'`, bloqueando execução de scripts inline, `eval()` e atributos de evento injetados (`onerror=`, `onload=`) diretamente no navegador.
4. **Testes Unitários da Lógica Pura (`tests/core-logic.test.mjs`)**:
   - **Ações, catálogo e inscrição**: valida as ações de `actions.js`, que desenhar a tela não altera o estado, o seletor de cursos e os algoritmos de `enrollment-core.js`.
   - **Grafo e Caminho Crítico**: valida fecho transitivo de pré-requisitos (`anc`), dependentes (`desc`) e profundidade da cadeia (`depth`).
   - **Cálculo de Risco (`risk`, `effPrio`, `syncSubjectGrades`)**: valida limite de 25% de faltas, projeção de 60% do ritmo, desconto de 25% da IFA quando `nota + pts >= 4`, prioridade automática na faixa `15%–75%` e sincronização automática de notas a partir das atividades avaliadas.
   - **Planejador Guloso (`simulate`, `electivesPlanned`, `tccOpen`)**: valida invariantes de pré-requisitos, oferta par/ímpar, limite `maxLoad`, seleção de eletivas, liberação do TCC (75% das obrigatórias no PPC 2022; `fitsInTwoTerms` no PPC 2018, conferida com busca exaustiva) e dos estágios, e diferença entre `mode = 0` e `mode = 1`.
   - **Simulação Monte Carlo (`monte`, `seed`)**: valida determinismo do PRNG (1000 rodadas), caso base sem falha (`failRate = 0`), invariante `p90 >= med >= min` e monotonicidade com a taxa de falha.
   - **Planejador de Estudo e Atividades Complementares (`planTasks`, `acCalc`)**: valida importância, urgência, distribuição diária de horas (`cap`, `weekend`) e teto compartilhado de 40h do Grupo A (Anexo III).

## Premissas e simplificações

- Eletivas: 2 disciplinas (126,6h); escolhidas com ★, o restante é sugerido automaticamente. Optativas (Libras, Sist. Microcontrolados) não contam.
- TCC: duas etapas (TCC 1 em semestre ímpar, TCC 2 em semestre par, exige o TCC 1). No PPC 2022, começa com 75% da carga das obrigatórias; no PPC 2018, quando tudo o que falta cabe em dois semestres. Os estágios de Pedagogia exigem 35% da carga total.
- Atividades complementares (65h na grade nova, 80h na antiga): contam no progresso, nos 35% que liberam os estágios de Pedagogia e, só na base "carga total", na liberação do TCC 1.
- Trabalhos e Provas: pesos 55/45 da prioridade e o mínimo de 10 pontos por matéria são escolhas do app, não do PPC.
- Eletivas são consideradas ofertadas todo semestre. Obrigatórias, TCC e estágios só são ofertados no semestre da sua paridade (ímpar no 1º semestre do ano, par no 2º), a menos que a oferta par/ímpar seja desligada.
- Disciplinas sem pré-requisito no PPC ficam soltas no fluxo.
- Prazo mínimo de 8 e máximo de 16 semestres, conforme o PPC.

## Possíveis melhorias

- Registrar o semestre em que cada disciplina foi cursada (histórico real) e usar isso na estimativa.
- Alerta explícito quando a estimativa passar de 16 semestres (hoje só o KPI muda de cor).
- Modelar carga horária máxima por semestre (aulas/semana) em vez de número de disciplinas.
- Contar horas de extensão e eletivas por categoria.
- Mostrar o caminho crítico no fluxo e permitir ajuste manual do plano (arrastar disciplinas entre semestres).
- Exportar o plano em PDF/imagem; modo claro.
- Trabalhos e Provas: arrastar atividades no calendário; dividir provas em blocos de estudo; lembretes de prazo.
- Regra das eletivas "a partir do 5º semestre" e outras restrições do PPC ainda não modeladas.
