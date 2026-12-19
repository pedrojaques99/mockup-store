# Auditoria — mockup-store (home, grid, filtros, drawer, ingest, config)

Escopo: home/catálogo (`src/app/page.tsx`), drawer de detalhe
(`src/components/mockup/PsdDetails.tsx`, `SmartObjectList.tsx`,
`src/components/ArtFramePanel.tsx`), ingest (`src/components/ingest/IngestDialog.tsx`),
config/BYOK (`src/components/ConfigPanel.tsx`, `src/lib/visant-auth.ts`).

Fora do escopo (páginas de laboratório, não linkadas no app público, confirmado
no AGENTS.md e por ausência de importadores): `src/app/calibrate/page.tsx`,
`src/app/photo-mockup/page.tsx`, `src/app/scene/page.tsx`, `src/components/photo-tools/*`,
`src/app/art-framer.tsx` (código morto — zero importadores além de um comentário).

## Superfícies

| Arquivo | Superfície (A/B/C) | Variável de negócio que move | Notas |
|---|---|---|---|
| src/app/page.tsx (home/grid/filtro) | A/B mista | conversão de visitante em usuário recorrente (aquisição) + velocidade de achar o mockup certo (trabalho diário) | grid é a vitrine (A) e a ferramenta de busca/filtro é bancada (B) — o cut-test muda por região |
| src/components/mockup/SmartObjectList.tsx + PsdDetails.tsx (drawer) | B | tempo até "arte encaixada certa" — cada segundo de confusão aqui é abandono | drawer é onde a promessa "3 cliques" é paga ou quebrada |
| src/components/ArtFramePanel.tsx (enquadramento de arte) | B | decisão cover/contain e avisos de ampliação — evita PNG borrado entregue ao cliente final | número de ampliação é o que impede reclamação pós-download |
| src/components/ingest/IngestDialog.tsx | C | integridade do catálogo (o que entra vira o acervo de todo mundo) | ação de escrita em massa, merece rigor de confiança |
| src/components/ConfigPanel.tsx + src/lib/visant-auth.ts (BYOK/login) | C | credencial e origem da chave — não pode mentir sobre o que está ativo | erro aqui = a pessoa acha que está usando uma chave e está usando outra |

## Tela vista

- `/` (home, sort=shuffle), 1568px, dado real (3.320 no acervo, uma marca ativa) —
  **primeira visita abre um modal de onboarding ("Seu mockup em 3 cliques") que cobre o
  grid inteiro atrás dele ainda carregando** — confirmado por screenshot. Precisa fechar
  antes de qualquer clique no grid (já documentado em memória como
  `primeira-visita-quebra-portoes.md`: o tutorial engole clique de portão automatizado).
- `/` com filtro `?q=billboard`: busca funciona (593 de 3.320), facetas de taxonomia
  abrem e mostram contagem. Console limpo (sem erros/warnings na navegação, busca e
  abertura de drawer).
- Drawer de detalhe (clique em card → painel direito): preview do mockup carrega
  (depois de ~2s), Smart Objects listados, ColorPicker funcional. **Achado real:**
  nome de smart object exibido é o placeholder cru do Photoshop (`[DOUBLE CLICK TO EDIT]`),
  não o nome amigável (que existe, e aparece só como legenda secundária).
- Painel de geração (mesmo drawer, com arte carregada): mostra descrição de cena gerada
  por IA em **inglês**, sem tradução, como parágrafo em itálico acima dos detalhes do PSD.
- Config (`Configurações` → aba Acervo): abre, lista as 3 pastas do acervo. **Achado
  real:** uma delas é um path de atalho do Google Drive não resolvido, cortado no meio
  do hash (`H:/.shortcut-targets-by-id/<id>/[ MOCK…`).
- Ingest: não abri o dialog completo nesta rodada (o clique no ícone reabriu o drawer
  do mockup selecionado em vez do dialog — os dois ícones do canto superior direito
  ficaram ambíguos ao alternar entre eles com um card já selecionado). Achado de
  `IngestDialog.tsx:887` (setas-glifo no cabeçalho de ordenação) confirmado por leitura
  de código, não por tela — sinalizado como tal.

## Achados

**Nota: 68/100.** Base funcional sólida (zero erro de console, zero tell de IA, zero
achado de token no `audit:design`, filtro e busca respondem certo, motion consistente
na maior parte do grid) — mas duas categorias de defeito relatadas em produção sem
disfarce (dado técnico cru vazando pra tela, e escala em hover no maior asset visual do
produto), mais o débito de portão (setas-glifo, vício de voz) ainda aberto. T2 com
julgamento completo (visant-frontend + visant-motion aplicados, advogado do diabo
respondido); não é T3, então não exige posicionamento à parte.

### Alto impacto

1. **`hover:scale` no card do grid e na prévia fullscreen** — `src/app/page.tsx:187`,
   `:440`, `:4999`. Proibição dura da skill: escala em hover é o tell nº1 de template,
   e aqui está no elemento mais visto do produto inteiro (todo card do grid, 60+ vezes
   na tela). Conserto: trocar por mudança de cor/sombra/borda no wrapper, manter a
   imagem estática.

2. **Nome de smart object mostra o placeholder do Photoshop, não o nome amigável** —
   `src/components/mockup/SmartObjectList.tsx:152` (`{c.name}`), confirmado por
   screenshot em `HM_PRINT_016preview`: label primário em negrito é
   `[DOUBLE CLICK TO EDIT]`, e o nome usável (`Paper Mockup`) fica relegado a legenda
   cinza secundária. É dado interno do PSD vazando cru pro cliente final, na tela que
   mais precisa passar confiança ("3 cliques" prometido na home). Conserto: quando
   `c.name` bater em padrão de placeholder conhecido do Photoshop (`[DOUBLE CLICK TO
   EDIT]`, `Layer 1`, etc.), promover o nome do arquivo vinculado (já disponível, é a
   legenda atual) para label primário.

3. **Descrição de cena em inglês, sem tradução, na tela final do produto** —
   `src/app/page.tsx:4077-4079` (`{selected.description}`). Confirmado por screenshot:
   parágrafo inteiro em inglês ("A low-angle shot of a large rectangular billboard...")
   dentro de um produto 100% em PT-BR. Quebra a voz da casa bem na etapa de decisão de
   compra. Conserto: traduzir na geração (ai-describe-image) ou omitir o campo quando
   o idioma não for PT — mostrar não é melhor que não mostrar.

4. **Path de pasta do acervo com hash de atalho do Google Drive cru e cortado** —
   `ConfigPanel.tsx` (tela de Configurações → Acervo), confirmado por screenshot:
   `H:/.shortcut-targets-by-id/<id>/[ MOCK…`. É a tela de
   confiança (C) do produto — mostrar um ID interno ilegível em vez do nome da pasta
   resolvida é o tipo exato de coisa que essa superfície não pode fazer. Conserto:
   resolver o nome de exibição da pasta (o Drive já expõe isso via API/shell), manter o
   path técnico só num tooltip.

5. **Chip de taxonomia duplicado por capitalização** — sidebar de filtros, confirmado
   por screenshot: `minimalist 1493` e `Minimalist 89` como chips SEPARADOS na mesma
   dimensão "Aesthetic"; mesmo padrão em `modern/Modern`, `urban/Urban`,
   `realistic/Realistic`, `industrial/Industrial`. É o mesmo bug que `dimLabel()` já
   resolveu para o NOME da dimensão (`src/app/page.tsx:529-544`, comentário explícito
   sobre esse exato defeito) — só que não normalizado nos VALORES dentro da dimensão,
   renderizados crus em `src/app/page.tsx:3136` (`{t.value}`). Fragmenta contagem real
   (ex: "moderno" vira 1181+113 espalhado em 2 chips) e polui a lista de filtro com
   quase-duplicata. Conserto: normalizar case na agregação de `allTags` (mesma fonte
   que alimenta `getFacets`), não na renderização.

### Médio impacto

6. **Setas-glifo em vez de ícone de biblioteca** — proibição dura confirmada em dois
   lugares dentro do escopo: `src/components/ingest/IngestDialog.tsx:887`
   (`{ordem.asc ? "↑" : "↓"}` no cabeçalho de ordenação) e
   `src/components/ArtFramePanel.tsx:244` (`→` dentro da string de dimensões
   `"${w}×${h} → superfície ${sw}×${sh}"`). Trocar por `ArrowUp`/`ArrowDown` e
   `ArrowRight` da biblioteca de ícones já em uso no repo.

7. **`backdrop-blur` no overlay de hover de TODO card do grid** — `src/app/page.tsx:224,
   230, 241, 254, 284, 296, 312, 333, 342, 451, 455, 465`, e o próprio código já se
   autodiagnosticou no comentário da linha 366: *"60+ cards do grid — cada um com
   `<Image>`+backdrop-blur — o maior custo de INP"*. Achado que o time já sabia e não
   corrigiu. Proibição dura da skill (`backdrop-blur fora de dialog/sheet`) bate exatamente
   aqui. Conserto: trocar o blur do overlay por fundo sólido semi-opaco (`bg-black/70`
   sem `backdrop-blur`) nos elementos que rodam nos 60+ cards; manter blur só onde já é
   dialog/sheet real (`IngestDialog.tsx:1016`, header sticky).

8. **"ensina-a-usar" em 3 pontos do fluxo principal**:
   - `src/app/page.tsx:3346` — "arraste ou use alt+seta para reordenar, a ordem é sua"
     ao lado de itens já visualmente arrastáveis.
   - `src/app/page.tsx:4739` — "Clique em Re-escanear para iniciar" bem ao lado do botão
     que já diz "Re-escanear".
   - `ConfigPanel.tsx:436` — "A aba não abriu? Clique aqui" dentro de um `<a>` que já é
     o link clicável (redundante com a própria affordance do link).
   São instruções que o controle já comunica sozinho; cortar é ganho líquido de
   densidade sem perder nada.

9. **Voz cru de dev vazando pro usuário em Configurações** — texto "definido no
   .env.local, e o arquivo vence o painel" (`ConfigPanel.tsx`), confirmado por
   screenshot. Jargão de implementação (nome de arquivo, "vence") direto na tela do
   cliente final. É intencional por design (precedência tem que ser transparente,
   documentado no AGENTS.md) — mas a REDAÇÃO pode ficar na voz falada da casa sem
   perder a transparência: algo como "vindo do ambiente do servidor — este campo não
   muda por aqui".

10. **Toolbar de ícones do topo é ambígua ao alternar com um card selecionado** — tela
    vista: clicar no ícone de config e no de ingest, em sequência, com um mockup já
    selecionado no drawer, reabriu o drawer do mockup em vez do dialog esperado pelo
    menos uma vez. Não consegui reproduzir de forma determinística nesta rodada — listo
    como suspeita de race/z-index a confirmar com clique isolado (sem card selecionado
    antes), não como achado fechado.

### Baixo impacto / housekeeping

11. **Separador "·" e travessão em textos curtos** (vício de voz, portão `copy`) —
    `src/components/ui/ColorPicker.tsx:96` (aria-label com travessão), `SmartObjectList.tsx:155`,
    `ArtFramePanel.tsx:247`, `page.tsx:4408` — todos usam "·" como separador de metadados
    (tempo · formato, nome · blend mode). Baixo risco individualmente, mas o portão
    marca como vício — trocar por vírgula ou span estruturado onde for barato.

12. **Hex cru fora de token**: `page.tsx:284/286` (`#001E36`/`#31A8FF`, cor de marca do
    Photoshop no botão "Abrir no Photoshop" — exceção legítima, falta só o comentário
    de exceção citando a regra) e `page.tsx:5039` (`#e4e4e7` no `style` inline do
    `Toaster` — poderia virar `hsl(var(--foreground))`). `ColorPicker.tsx:28`
    (`#555`/`#222` do padrão xadrez de "sem cor") e `ArtFramePanel.tsx:329-330`
    (`#ffffff`/`#000000`) são falsos positivos do detector: são VALORES de cor que o
    usuário está escolhendo, não estilo do componente.

13. **`duration-300` fora do sistema de tokens de motion** — `page.tsx:3180, 3767, 3795`
    usam a classe crua do Tailwind (`duration-300`) em vez de `var(--dur-slow)`, que o
    PRÓPRIO arquivo já usa em outros pontos (ex: linha 187). Inconsistência de fonte
    única de motion, não de sensação (as entradas de painel/drawer, diferente de
    controles interativos, toleram 300ms).

14. **`src/app/art-framer.tsx` é código morto** — zero importadores reais (só citado
    num comentário de `ColorPicker.tsx:7` como "legado"). Não é achado de UI, é
    limpeza: apagar reduz superfície de manutenção e o próximo grep por "art framer"
    para de trazer ruído.

## Advogado do diabo (bloco fixo)

**F1 — Reuso**: o produto já reusa bem (Radix Dialog/Switch, `IconButton`, tokens de
brand em `lib/brand.ts`). O ponto onde reuso falhou é justamente o achado #5/#6: a
normalização de case que existe para `dimLabel()` não foi extraída pra uma função
compartilhada e reaplicada nos valores — o padrão certo já existia no arquivo e não foi
puxado pra segunda ocorrência do mesmo problema.

**F2 — Consistência do design system**: alta na maior parte (tokens `--dur-*`, paleta
mono-verde da marca, `IconButton`). Furo real: `backdrop-blur` usado tanto em dialog
real quanto em overlay de card comum — a regra "blur só em sheet/dialog" não está
sendo aplicada uniformemente, e é onde mora o maior custo de performance (achado #7).

**F3 — Responsivo e performance medidos**: não medi `scrollWidth - clientWidth` a 390px
nesta rodada (fora do escopo de tempo desta passada — ficaria pendente pra o próximo
ciclo, já que o pedido do usuário foi "não aplicar fixes, só relatório"). O custo de
INP do backdrop-blur nos 60+ cards (achado #7) já está medido e documentado no próprio
código-fonte, não preciso remedir para confirmar que é real.

**F4 — Fluxo progressivo pro ICP**: a promessa "3 cliques" do onboarding é honesta com
o fluxo real (clicar card → soltar arte → gerar). O atrito que existe hoje não é de
fluxo, é de confiança nos detalhes (achados #2, #3, #4) — a mecânica está certa, o
polimento dos dados que ela expõe é que está atrás.

**F5 — O que esconder ou virar ícone**: os textos "ensina-a-usar" (#8) são os
candidatos diretos — cortar sem substituir por nada, o controle já fala sozinho.

**F6 — Nível Vale do Silício, o que falta**: a diferença entre "funciona bem" (que já
é o estado atual) e "nível Visant Refine Master" está inteira nos achados #2–#5: são
os pontos em que a interface deixa passar o dado cru de baixo (nome de layer do PSD,
caption de IA em inglês, hash do Drive, chip de taxonomia duplicado) em vez de
apresentá-lo tratado. Não é adicionar nada — é o mesmo princípio do `dimLabel()`
aplicado com mais disciplina nos lugares onde ele ainda não chegou. Isso, mais tirar o
`hover:scale` do card (achado #1, o elemento mais visto do produto), fecha a lacuna.

## Decisões pendentes (usuário)

- **Achado #10** (ambiguidade do clique de ícone da toolbar): não fechei se é bug real
  ou artefato da minha sequência de cliques em cima de um card já aberto. Recomendo
  reproduzir manualmente clicando direto no ícone de ingest com NENHUM card
  selecionado antes de decidir se vira item de conserto.
- **Achado #3** (descrição de cena em inglês): a correção certa depende de onde a
  Visant já resolve idioma na geração de descrição — se `ai-describe-image` aceita
  parâmetro de idioma, é a rota mais barata; senão, a opção é omitir o campo. Preciso
  de confirmação de qual caminho antes de propor o patch.
