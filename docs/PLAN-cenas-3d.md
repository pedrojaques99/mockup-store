# Cenas 3D vazias no mockup-store

Cena feita no Blender, sem marca, pronta para receber arte. A troca de arte e de cor é na hora, no navegador, sem Blender e sem crédito de IA.

## Como usar
1. `/cenas-3d`, escolha a cena e o ângulo.
2. Solte, cole ou escolha a arte. Vários arquivos juntos preenchem as áreas em ordem.
3. Ajuste cor, fundo e grão. Arte e cor continuam ao trocar de ângulo.
4. Arraste a arte na própria cena para mover e role para ampliar.
5. Baixe um ângulo ou todos em .zip.

Na galeria, solte uma arte para vê-la em todas as cenas de uma vez.

## Como funciona
A luz soma. O Blender exporta a cena com cada área em cinza e mais um render por área em preto. A diferença diz quanto aquela área clareia cada pixel:

`pixel = base + soma(dif[área] × (cor − ref[área]))`, e depois a curva AgX do próprio Blender.

A luz que uma peça rebate na outra não é só soma: ela ainda passa pela cor de quem recebe. Sem isso, um logo vermelho perto de um capô azul saía roxo. O compositor descobre de que peça é cada pixel (a área que responde por quase toda a luz dele) e filtra o rebote das vizinhas por essa cor. Contra o render de verdade, a diferença média do letreiro caiu de 1,28 para 0,78 e a das garrafas em fila de 2,20 para 1,51 (em 255).

Base, diferenças e mapas de UV sobem empilhados em `sampler2DArray`, porque o navegador só garante 16 texturas por desenho. Uma cena com três rótulos curvos passava disso e não abria.

Por isso sombra, reflexo, desfoque e luz rebatida acompanham a arte. Conferido contra o render de verdade da mesma arte no livro: diferença média abaixo de 1 em 255.

| Peça | Onde |
|---|---|
| Exportador | `vazias.py`, no projeto Blender da Visant (fora deste repositório) |
| Baixar cenas | botão em cada cartão de `/cenas-3d`, ou `npm run cenas -- <nome>`; os dois usam `catalogo.ts` |
| Publicar as cenas | `scripts/cenas-empacotar.ts` e o Release `cenas-3d-v1` |
| Conferência com o render | `confere_vazia.py <cena>-<n>`, depois de exportar com `--prova` |
| Arquivos das cenas | `data/cenas-3d/<cena>-<n>/` (fora do git) ou a pasta em `CENAS_3D` |
| Compositor WebGL2 | `src/lib/cenas-3d/motor.ts` |
| Contrato do `cena.json` | `src/lib/cenas-3d/tipos.ts` |
| Telas | `src/components/cenas-3d/` |

## Cena nova
Uma entrada em `CENAS` no `vazias.py`: materiais que recebem arte, retângulo em metros, materiais que recebem cor. Depois `python vazias.py <cena>`. Aparece na galeria sozinha.

Antes de publicar, abra a cena no app com arte em todas as áreas. A conferência em Python mede a cor, mas não vê limite de placa nem erro de shader.

## O que falta
- [ ] 4K: `python vazias.py --alto <cena>`. O botão do estúdio passa a baixar 3840 × 2160 quando a versão existe.
- [ ] Relevo, metal e gravação (selo, plaquinha): a forma muda, então precisa de render novo no Blender. Próxima etapa.
- [x] O projeto (arte, ajustes, cores) fica guardado no navegador e volta ao recarregar.
- [ ] Web: levar `data/cenas-3d` para o armazenamento e trocar a origem na rota. O compositor não muda.

## Créditos
Modelos e texturas CC0 de Poly Haven e ambientCG. Caminhão: LCT 3000 por Daniel Zhabotinsky, CC BY 4.0 (Sketchfab). Quem publicar a cena do caminhão precisa creditar; o estúdio mostra o texto.
