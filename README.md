# Fluxograma do Curso — IFSP Presidente Epitácio

Planejador acadêmico interativo para Ciência da Computação (PPC 2022 e PPC 2018) e Licenciatura em
Pedagogia (PPC 2023): fluxograma com pré-requisitos, notas, faltas, prazos, horários, inscrição,
equivalência entre grades e previsão de conclusão. Feito em HTML, CSS e JavaScript, sem dependências.

> [!IMPORTANT]
> **Aviso de Estimativas Não Oficiais (Isenção de Responsabilidade):**
> Este simulador é uma ferramenta acadêmica independente desenvolvida de forma colaborativa por estudantes, sem vínculo institucional oficial com o IFSP. As estimativas de formatura, simulações Monte Carlo, projeções de risco de reprovação e sugestões de cronograma de estudos são modelos algorítmicos aproximados para fins de planejamento pessoal. Elas **não substituem** as informações oficiais registradas no SUAP nem as deliberações da Coordenadoria de Registros Acadêmicos (CRA), da Coordenação de Curso ou do Colegiado. Apenas os documentos oficiais assinados (como PPCs e Portarias de Equivalência) possuem validade jurídica institucional.

## Como rodar

O app carrega os cursos com `fetch` e usa ES Modules, então **precisa de um servidor HTTP**: abrir o
`index.html` direto do disco não funciona. Na raiz do projeto:

```bash
npx serve .
# ou
python3 -m http.server 8000
```

Depois abra o endereço exibido no terminal.

## Como testar

Requer **Node.js 20.19 ou mais recente**. O site e os testes não precisam de `npm install`; ele só é necessário para o lint.

```bash
node tests/security-check.mjs          # segurança, acessibilidade e cache-busting
node --test tests/core-logic.test.mjs  # lógica de domínio e ações
npm install && npm run lint            # lint (ESLint)
```

Testes em navegador real (Playwright), que carregam cada curso, aprovam disciplinas, cadastram atividades,
aplicam a inscrição e salvam e carregam o JSON. Falham se houver erro no console:

```bash
npm install
npx playwright install chromium   # uma vez só
npm run test:e2e
```

Os mesmos testes rodam no GitHub Actions em cada push e pull request. Para rodá-los antes de cada
commit, ative o hook:

```bash
git config core.hooksPath .githooks
```

## Como contribuir

1. Crie uma branch para a alteração (ex.: `feat/exportar-plano` ou `fix/calculo-de-risco`).
2. Ative o hook e faça as mudanças, com testes quando houver lógica nova.
3. Abra um Pull Request descrevendo o que mudou e como foi testado.

Cuidados no código:

- Todo texto dinâmico em `innerHTML` passa por `esc()`.
- A interface não altera o estado `S` diretamente: use as ações de `assets/js/actions.js`.
- Novos componentes devem funcionar pelo teclado (padrão WAI-ARIA).
- Linhas de JavaScript com no máximo 300 caracteres.
- O código passa no lint (`npm run lint`), e mudanças na interface têm de passar nos testes em navegador (`npm run test:e2e`).
- Depois de alterar `assets/css/styles.css`, rode `node scripts/cache_bust.mjs`.

## Convenções

- **Commits:** `tipo: descrição` (ou `tipo(escopo): descrição`), com tipos como `feat`, `fix`,
  `refactor`, `docs`, `chore` e `ci`.
- **Integração:** mudanças entram na `main` por Pull Request, não por push direto.

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md): módulos, fluxo do estado, algoritmos e premissas.
- [Fórmulas e auditoria](docs/FORMULAS.md): origem de cada cálculo (PPC ou escolha do app) e divergências conhecidas.
- [Adicionar um novo PPC](docs/NOVO-CURSO.md)
- [Scripts de extração](scripts/README.md)
- [PPCs e matriz de equivalência](docs/ppc/)

## Licença

[MIT](LICENSE)
