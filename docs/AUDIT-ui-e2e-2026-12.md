# Auditoria de uso da Mockup Store, ponta a ponta (dez/2026)

Feita usando o app no navegador (Chromium sem janela, 1440, 1024 e 390 px) com o catálogo local de 2.783 mockups. "Visto" quer dizer reproduzido na tela; "suspeita" quer dizer só inferido. Linhas contadas com os consertos aplicados. `page` = `src/app/page.tsx`.

## 1. Consertado

### Entregava o arquivo errado
| O que a pessoa sentia | Onde | Como confirmei |
|---|---|---|
| A arte ia para o **fundo da cena**, e o cartão saía em branco. No catálogo são 307 de 1.103 PSDs com mais de uma face. A prévia saía certa por acaso; o PNG usaria o fundo | `page:101`, `page:1733` | `19-unify-branding-mockup`: o destino passou de "Change BG Texture" para "Your Design" |
| Trocar de mockup durante o render final pintava o PNG do primeiro no segundo, e "Baixar PNG" saía com o nome errado | `page:2391` | Resposta atrasada em 4 s: antes baixava o PNG de A como B; agora fica na Sessão, com aviso |
| Prévia e leitura de camadas atrasadas caíam no card errado | `page:2227`, `page:1733` | Resposta de A 7 s depois de abrir B: B não muda |

### Não funcionava
| O que a pessoa sentia | Onde | Como confirmei |
|---|---|---|
| **Trocar cor não existia** no catálogo local: o caminho `{acervo}/...` era testado cru no disco | `src/app/api/psd-info/route.ts:25` | Coffee Paper Cups: 0 cores, agora 3. `check:colors` ficou verde |
| "Aplicar" no card não mostrava nada: compunha duas vezes e descartava o resultado | `page:3780` | A arte aparece no card, com uma composição só |
| Filtrar enquanto a grade carregava era ignorado; a tela dizia "filtrado" com cards aleatórios | `page:953` | Carga atrasada em 4 s: busca por "envelope" devolve 669 |
| Cena já analisada não abria no Scene Maker sem chave de IA | `src/app/api/photo-mockup/analyze/route.ts:35` | Cena 0ca37aa6 abre, recebe arte e renderiza em 4,8 s, sem chave |
| Ajuste feito durante um render não chegava à prévia | `page:2746` | Suspeita vinda do código. O recorte seguido de prévia funciona; o caso exato não foi isolado |
| A 390 px o painel tinha 105 px e a barra lateral 78 px | `page:3093`, `page:3983`, `page:2783` | Painel em tela cheia, barra como gaveta; campo de busca de 78 para 136 px |

### Enganava ou perdia trabalho
| O que a pessoa sentia | Onde |
|---|---|
| Clicar de novo no card aberto zerava cores, recorte e o PNG pronto | `page:1768` |
| Esc num diálogo e setas agiam no painel de trás | `page:1625` |
| Setas paravam em cards invisíveis, não andavam na coleção e saíam da tela | `page:1698`, `page:1703` |
| Imagem corrompida não dava aviso nenhum | `page:2034` |
| Painel vazio enquanto lia o PSD, e vazio para sempre se falhasse. Agora diz o que houve e tem "Tentar de novo" | `page:4146` |
| Render-server fora do ar virava "terminou sem produzir arquivo". Agora diz como subir | `page:2402` |
| Duplo clique em "Gerar PNG" disparava dois renders; Enter duas vezes criava duas coleções | `page:2291`, `page:1420` |
| "Mais usados" se perdia no F5 | `page:1059` |
| "Parecidos com X" continuava aceso depois de outro filtro ou de "Limpar tudo" | `page:1076` |
| Barra lateral seguia vazia depois de "Tentar de novo" | `page:1086` |
| Texto digitado antes de a página terminar de carregar era ignorado | `page:1034` |
| "Restaurar todos" devolvia os 90 ocultos sem volta; apagar coleção não perguntava | `page:2505`, `page:3518` |
| Atalho B pedia marca mesmo com coleção avulsa ativa | `page:1677` |
| Miniatura que falha mostrava o ícone quebrado do navegador | `page:147` |
| Dados da arte passavam por baixo dos botões de enquadrar | `src/components/ArtFramePanel.tsx:301` |
| Selo "Prévia" ilegível; rótulos em inglês (Session, Download, Library); botão "com Visant" | `page:4132`, `src/components/AuthChip.tsx:49` |

Todos refeitos no navegador, menos três: texto digitado antes da hidratação, falha ao abrir pasta e falha ao carregar arquivo ou logo da marca. Esses passaram só por tipos e leitura.

`scripts/touch-check.ts`: o portão media com o tour "Como usar" aberto, que prende o foco. Agora ele dispensa o tour.

## 2. Achado e não consertado

**Alta**
- **Scene Maker não serve no celular.** A 390 px a foto vira um selo de uns 35 px. Abrir `/photo-mockup?scene=0ca37aa6e67a43a0`. Pede redesenho.
- **Servidor travou por mais de 5 min** na primeira subida, quando `PSD_DIRS` incluía a pasta de atalho do Drive de mockups. Sem ela, abriu em 9 a 14 s. Suspeita: a leitura de pasta é síncrona e o Drive estava sem responder. Não repeti.

**Média**
- **A cena `08_coworking_office` tem defeito na própria cena:** um bloco cinza vaza à esquerda do quadro, com e sem arte.
- **Miniaturas mortas:** os itens daquela pasta do Drive aparecem como "Sem prévia" e continuam na grade.
- **Erro do worker de prévia não tenta de novo sozinho.** Visto uma vez, com o servidor recompilando.
- **`/scene` está em inglês** e é um fluxo cru (lista 3.384 PSDs sem busca). Nenhum link leva a ele.

**Baixa**
- A contagem do topo mostra o número antigo enquanto o filtro novo carrega.
- Com o painel aberto e nome comprido, a lixeira da coleção fica cortada a 1440 px.
- A dica de enquadramento apaga para 40% depois de 6 s e fica difícil de ler (decisão sua, registrada no código).
- "Limpar sessão" não pergunta.
- `/calibrate` a 390 px tem 1.010 px de largura.
- Os portões visuais só rodam aqui com `PUPPETEER_EXECUTABLE_PATH`: falta o Chrome do puppeteer.

## 3. Lacunas de produto (propostas)
1. Aplicar a mesma arte a vários mockups de uma vez e baixar tudo.
2. Guardar a sessão: recarregar perde arte, recorte e a lista de PNGs.
3. Taxonomia em português, com contagem visível.
4. Escolher a face clicando na própria cena, em vez da lista "Smart Objects".
5. Scene Maker no celular: ou um modo só de aplicar arte, ou um aviso honesto.
6. Esconder de uma vez os mockups cujo arquivo sumiu.

## 4. Não testado
- Gerar, ampliar, segmentar e buscar por imagem: gastam crédito.
- Marcas, sugestões, logo e biblioteca: o app estava sem login na Visant.
- Ingest gravando de verdade e varredura de duplicatas. Pasta inválida foi testada.
- Salvar calibração e publicar cena; abrir no Photoshop e mostrar na pasta abririam janelas na sua máquina.
- Arte acima de 10 MB, copiar PNG, reordenar e renomear coleção.
- Aparelho real de toque: só emulação.

## 5. Portões
| Portão | Antes | Depois |
|---|---|---|
| tsc | ok | ok |
| eslint | 0 erros, 326 avisos | 0 erros, 326 avisos |
| ui:audit | ok | ok |
| vitest | 485 de 485 | 485 de 485 |
| smoke | 13 de 13 | ok |
| visual:home | 12 de 12 | ok |
| visual:ingest | 18 de 18 | 18 de 18 |
| visual:drawer | 7 de 7 | 7 de 7 |
| visual:touch | **vermelho** | ok (o defeito era do portão) |
| check:colors | **vermelho** | ok (bug real) |
| check:render-failure A, B, C | não rodei | ok |
| visual:console | **vermelho** | **vermelho**, mesma causa: miniaturas da pasta do Drive que tirei do ambiente de teste |
