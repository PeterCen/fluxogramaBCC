# Fórmulas, previsões e cálculos

Auditoria das fórmulas do app (issue #71). Cada item diz **de onde vem a regra**:

- **PPC**: regra oficial, conferida no texto dos PDFs de `docs/ppc/`.
- **App**: escolha do app, sem base no PPC. É uma estimativa, e os pesos são ajustáveis.
- **Modelo**: simplificação matemática de um fenômeno real.

Os valores esperados dos testes foram calculados **fora do app**, a partir destas fórmulas, e estão em
`tests/core-logic.test.mjs` (seção "Auditoria de fórmulas"). As divergências encontradas estão em
[Achados](#achados), cada uma com a issue que a resolveu.

## Aprovação e situação final (`risk.js`, `getFinStatus`)

| Regra | Origem |
|---|---|
| Aprovado: nota final ≥ 6,0 **e** frequência ≥ 75% das aulas dadas | PPC (2018, 2022 e 2023) |
| Sujeito ao IFA: nota final de 4,0 a 5,9 e frequência ≥ 75% | PPC |
| Retido: frequência < 75%, ou nota final < 4,0 | PPC |
| No IFA, aprova com 6,0 nele, e a nota registrada é a maior entre o semestre e o IFA | PPC |
| Frequência = (aulas dadas − faltas) / aulas dadas; sem aulas dadas, 100%; com mais faltas do que aulas, 0% | PPC (aulas *dadas*) |

`getFinStatus` aplica exatamente estes critérios, e o teste "situação final" cobre as fronteiras
(6,0; 5,9; 4,0; 3,9; 75% e 72,5%).

Antes do fim do semestre, `gradeOutlook` aplica as mesmas faixas à **nota máxima possível** (nota atual +
pontos a receber, até 10): abaixo de 6,0 o IFA é obrigatório; abaixo de 4,0, ou com faltas acima do limite,
nem o IFA é possível.

## Risco de reprovar (`risk()`)

Com `prev` = aulas previstas (aulas por semana × 19) e `cum` = aulas dadas (matéria nova começa em 0 e o aluno atualiza):

| Passo | Fórmula | Origem |
|---|---|---|
| Limite de faltas | `⌊prev × 0,25⌋` | PPC (75% de frequência) |
| Folga | `limite − faltas` | derivado |
| Faltas esperadas nas aulas restantes | `(faltas / cum) × (prev − cum) × 0,6` | Modelo (60% do ritmo atual) |
| Risco por faltas `pF` | `1` se folga < 0; `0` se as aulas restantes não passam da folga; senão `sig((esp − folga − 0,5) / max(1,2; 0,5·√(esp + 1)))` | Modelo |
| Risco por nota `pN` | `0,02` se nota ≥ 6; `1` se faltam 0 pontos; senão `sig((r − expect) / 0,1)`, com `r = (6 − nota) / pontos restantes` | Modelo |
| Desconto do IFA | `pN × 0,75` se `nota + pontos restantes ≥ 4,0` | App |
| Risco combinado | `1 − (1 − pF)(1 − pN)` | Modelo (assume independência) |
| Matéria "Finalizada" | sem aulas nem pontos futuros: `pF` é 0 ou 1, e os pontos restantes valem 0. Em IFA, o risco fica em 0,75 | derivado |

`sig(x) = 1 / (1 + e^−x)`, e `expect` é o aproveitamento esperado nas avaliações que faltam (padrão 70%).

**O que é regra e o que é estimativa.** O limite de 25% e as faixas do IFA (a partir de 4,0) são do PPC. O
desconto de 25%, os 60% do ritmo de faltas, a inclinação 0,1 e o ponto 0,5 da curva são escolhas do app, não
calibradas com dados reais. Por isso o risco é um **índice de prioridade**, e não uma probabilidade medida.

Prioridade automática: Alta quando o risco está entre 15% e 75%, senão Baixa (**App**).

## Previsão de conclusão (`planner.js`)

| Elemento | Regra | Origem |
|---|---|---|
| Horas de uma disciplina | `aulas × 19 semanas × 50 min / 60` | PPC (confere com a matriz oficial, ver abaixo) |
| Limite da simulação | 200 semestres (`MAX_TERMS`), só para interromper um plano impossível | App |
| Prazo máximo | 16 semestres (o dobro dos 8 previstos) | PPC (Organização Didática, art. 199) |
| Oferta | 1º semestre do ano oferece os semestres ímpares, e o 2º os pares; eletivas todo semestre | App |
| Escolha das matérias | caminho crítico: maior cadeia em semestres (`chainTerms`; com par/ímpar, duas seguidas da mesma paridade custam 2), depois obrigatórias antes de eletivas e maior carga; até `maxLoad` por semestre | App |
| Matérias em curso | assumidas aprovadas (cenário mínimo), ou reprovadas se risco ≥ 50% | App |
| Matéria finalizada como reprovada | volta ao plano em todos os cenários, inclusive no Monte Carlo | derivado da situação final |
| TCC 1, PPC 2022 | libera com 75% das horas das disciplinas obrigatórias (opção: carga total do curso, mais exigente) | PPC ("75% das disciplinas obrigatórias", medidas em horas) |
| TCC, PPC 2018 | começa se tudo o que falta, inclusive o TCC, cabe em 2 semestres, com pré-requisitos, oferta e `maxLoad` (`fitsInTwoTerms`) | PPC ("possibilidade de concluir o curso nos dois próximos semestres"); supõe que as complementares são feitas em paralelo |
| TCC 2 | exige o TCC 1 | Matriz do curso (pré-requisito) |
| Estágio (Pedagogia) | libera com 35% da carga total mínima (1120,1 h), somando obrigatórias, estágios, até 2 eletivas e ATPA | PPC |

Referências conferidas: o plano mínimo do curso do zero tem **8 semestres** (o mesmo do PPC), e começar no 2º
semestre custa 1 a mais, pois só as matérias pares podem ser cursadas primeiro. O TCC 1 cai em semestre
ímpar, e o TCC 2, em par.

**O mínimo é mesmo o mínimo?** A escolha gulosa não garante o plano mais curto. Em situações sorteadas, o plano foi
comparado com pelo menos 60 planos alternativos cada. No PPC 2022, a regra anterior (maior `depth`, depois menor
semestre) dava 1 semestre a mais em 4% dos casos (209 de 4 837); a atual, em 1. No PPC 2018 e em Pedagogia,
nenhum plano mais curto foi encontrado.

### Carga horária

| Curso | Obrigatórias | Estágio | TCC | Eletivas | Complementares | Soma | Oficial |
|---|---|---|---|---|---|---|---|
| BCC 2022 | 3103,3 | 0 | 60 | 126,7 | 65 | 3355,0 | 3354,2 |
| BCC 2018 | 2945,0 | 0 | 100 | 126,7 | 80 | 3251,7 | 3251,0 |
| Pedagogia 2023 | 2533,7 | 400 | 0 | 66,6 | 200 | 3200,3 | 3200,3 |

As diferenças (0,8 h e 0,7 h) vêm de o app somar `aulas × 15,83` sem arredondar, enquanto o PPC arredonda cada
disciplina (63,3 h em vez de 63,33 h). Não há erro de dados: as horas de todas as disciplinas conferem com a
matriz oficial de equivalência.

## Monte Carlo (`monte()`)

1000 simulações com `simulate(fail, mode 2)`:

- cada matéria futura planejada **falha** com probabilidade `failRate` por semestre e volta a ser ofertada
  quando a paridade permitir (**Modelo**: falhas independentes);
- as matérias em curso são aprovadas com probabilidade `1 − risco` (o risco de cima);
- **Provável** = mediana (índice 500 da lista ordenada) e **Pessimista** = percentil 90 (índice 899, que é o
  900º valor: método do posto mais próximo).

**Verificação.** Com uma única matéria pendente e sem paridade, o número de semestres é geométrico. O
Monte Carlo reproduz a mediana e o P90 teóricos (*f* = 0,2: 1 e 2; *f* = 0,4: 1 e 3), e a média empírica em
20 000 rodadas é 1,666 contra 1,667 teórico.

**Estabilidade.** A semente é fixa (12345), então o resultado é reproduzível. Em 200 lotes independentes de
1000 simulações, a mediana e o P90 mudaram em no máximo 1 lote em 100, nos três cenários medidos. O ruído de
amostragem não é um problema.

**Limitações.**

- **A taxa padrão de falha (20% por matéria e por semestre) é uma escolha do app.** Com ela, um aluno do zero
  tem mediana de **12 semestres** e P90 de 16, contra os 8 do PPC, porque cada reprovação custa dois semestres
  sob a regra de paridade. Quem usa a previsão deve ajustar a taxa à sua realidade.
- A mediana usa o índice 500 (mediana superior), o que desempata para cima quando a probabilidade acumulada é
  exatamente 0,5.
- A taxa vale igual para todas as matérias, inclusive TCC e eletivas, e ignora que reprovar em uma pode indicar
  maior risco nas seguintes.

## Prazos e estudo (`calendar.js`)

| Fórmula | Origem |
|---|---|
| Peso = pontos da atividade / total da matéria (mínimo de 10 pontos) | App |
| Importância = `min(100, peso × 100 × (1 + 0,5·risco) × 1,6)` | App |
| Folga = dias até o prazo − horas restantes / horas por dia | App |
| Urgência = 100 se folga ≤ 0, senão `100 / (1 + folga/3)` | App |
| Prioridade = `0,55 × importância + 0,45 × urgência`; Crítica ≥ 70, Alta ≥ 50, Média ≥ 30 | App |
| Distribuição diária: ordem de prioridade, até o limite de horas por dia, terminando na véspera do prazo, só para matérias em "Cursando agora" | App |

A urgência é contínua na fronteira (folga 0 dá 100 pelos dois lados), e os exemplos calculados à mão estão
nos testes (importância 64 e 96, urgência 42,857 e 75, prioridade 54,486).

## Inscrição (`enrollment-core.js`)

A pontuação de cada matéria é a soma de critérios do **App**: atraso na formatura × 160, profundidade × 20,
destrava direta × 35, dependentes × 8, obrigatória +40, TCC/estágio +60, eletiva +15 e (10 − semestre) × 3. O
impacto na formatura usa o mesmo planejador da previsão. Só entram matérias com os pré-requisitos cumpridos e, no caso
do TCC e dos estágios, já liberadas pelas regras da previsão (`isReleased`). A grade ótima maximiza a **quantidade** de matérias
sem choque de horário e desempata pela pontuação. Os pesos são arbitrários, e só a ordem de importância entre
eles faz diferença.

## Atividades complementares (`acCalc()`)

`unidades = min(informadas, máximo de unidades)`, `horas = unidades × horas por unidade`, e cada grupo é
limitado ao seu teto (grupo A, "produção acadêmica", 40 h). O total contado no progresso é no máximo o exigido
(65 h no PPC 2022). Os itens e valores são os do Quadro 5 do PPC 2022, que não é exaustivo: outras atividades
dependem do Regulamento de Atividades Complementares.

## Progresso (`ui.js`)

`% = min(100, (obrigatórias + estágios + até 2 eletivas + TCC + complementares) / carga total)`, com a carga
total do PPC.

## Achados

| # | Achado | Gravidade | Situação |
|---|---|---|---|
| 1 | **Base do TCC.** O PPC 2022 libera o TCC após "75% das disciplinas obrigatórias" (2327,5 h). O padrão do app era 75% da **carga total** (2515,6 h, contando eletivas e complementares), 188 h mais exigente. Além disso, na opção `obr` o numerador incluía estágios e o denominador não. | Média | Corrigido (#78) |
| 2 | **IFA e NAF.** Os três PPCs usam IFA (Instrumento Final de Avaliação), e o app dizia NAF. O desconto de 25% no risco é escolha do app. | Baixa | Corrigido nos textos |
| 3 | **Risco por faltas sem aulas restantes.** Quando `cum = prev`, a curva dava `pF = 0,40` em exatamente 25% de faltas e `0,22` com folga 1, embora o aluno já estivesse aprovado por frequência. O risco agora é 0 sempre que faltar a todas as aulas restantes não passaria do limite. | Média | Corrigido (#79) |
| 4 | **Equivalência.** As linhas TCC1 e TCC2 da matriz "oficial" não constavam do PDF da portaria e tinham 31,7 h, mas o TCC vale 30 h (PPC 2022) e 50 h (PPC 2018). Foram removidas: a migração não leva o TCC e avisa o aluno. | Média | Corrigido (#80) |
| 5 | **Atividades complementares x Quadro 5.** Faltavam três itens (voluntariado, responsabilidade ambiental e diretórios/centros acadêmicos, 5 h, máximo 10 h), e "Atividades culturais e esportivas" valia 1 h em vez de 2 h por participação. A primeira versão desta auditoria dizia que visitas técnicas, Semana de Computação, Semana Nacional de C&T e POSCOMP não estavam no Quadro 5; elas estão, com os valores do app. | Média | Corrigido (#81) |
| 6 | **Regras aproximadas.** O TCC do PPC 2018 usava `restantes ≤ 2 × maxLoad`, sem considerar a cadeia de pré-requisitos nem a paridade. O estágio de Pedagogia ("35% da carga total mínima") contava só obrigatórias e estágio, sem eletivas nem ATPA. | Baixa | Corrigido (#82) |
| 7 | **Oferta do TCC.** A documentação dizia que o TCC é ofertado todo semestre, mas o código (corretamente, para o PPC) o prende à paridade do semestre. | Baixa | Corrigido na documentação |
| 8 | **Arredondamento.** O app soma horas sem arredondar (diferença de até 0,8 h do total oficial), e o progresso pode chegar a 100% com cerca de 0,8 h a menos. Pesos e constantes dos modelos (seções Risco e Inscrição) e a taxa padrão de falha (20%) não têm calibração. | Baixa | Documentado |

## Como reproduzir

```bash
node --test tests/core-logic.test.mjs        # inclui a seção "Auditoria de fórmulas"
pdftotext -layout docs/ppc/<arquivo>.pdf -   # texto dos PPCs, para conferir as regras citadas
```

Trechos do PPC 2022 usados: aprovação, IFA e retenção (Organização Didática, no capítulo de avaliação),
liberação do TCC (seção do TCC e do perfil de formação), carga horária mínima (quadro-resumo da matriz) e
Quadro 5 (atividades complementares).
