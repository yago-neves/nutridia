# NutriDia — gerenciador de refeições e calorias

**No ar:** https://yago-neves.github.io/nutridia/ (GitHub Pages, publica sozinho a cada `git push` na `main`). Código: https://github.com/yago-neves/nutridia

Para testar no celular: abra o link no Chrome e use "Adicionar à tela inicial". Os dados ficam só no aparelho, no localStorage; não há servidor.

O exemplo com a estrutura de um plano real fica em `tests/privado/`, fora do git. Sem ele, o teste correspondente é pulado.

PWA em HTML/JS puro (sem build, sem dependências). O visual segue a linguagem de apps de delivery: vermelho forte, carrossel de categorias com ícones redondos, cardápio com foto à direita e botão "+", bottom sheet de produto com "complementos" e botão fixo "Adicionar • X kcal". Nome e logo são próprios, sem marca de terceiros.

## Rodar

Não há dependências para instalar. Só é preciso um servidor estático (o service worker e as notificações exigem `http://localhost` ou HTTPS):

```powershell
cd "C:\Users\EOBARD TWANE\dieta-app"; python -m http.server 8765
```

Depois abra http://localhost:8765 no Chrome ou no Edge. No celular, use "Adicionar à tela inicial" para instalar como app.

## Bases de alimentos

| Base | O que traz | Como entra |
|---|---|---|
| **TACO 4ª ed.** (NEPA/UNICAMP), via [brolesi/taco](https://github.com/brolesi/taco) (MIT) | 591 alimentos brasileiros genéricos, por 100 g | embutida em `taco.js`, funciona offline |
| **USDA FoodData Central** | leite integral e desnatado (a TACO publica esses dois sem valores) | suplemento dentro do gerador |
| **Lista complementar** (`complementar.js`) | 40 itens comuns em planos alimentares que a TACO não traz: whey, albumina, tilápia, cottage, iogurte grego, granola, chia, quinoa, goma de tapioca, crepioca, pasta de amendoim, macarrão cozido, peito de peru… | embutida, funciona offline. Valores do USDA FoodData Central ou média de rótulos brasileiros (fonte indicada em cada alimento) |
| **Open Food Facts** (ODbL) | produtos de mercado com foto, marca e porção do rótulo | busca online a partir de 3 letras; o produto escolhido é salvo em "Meus" |

Para atualizar a TACO, rode o gerador (Python 3, sem dependências):

```powershell
python scripts/gerar-taco.py
```

Os substitutos sugeridos ("opções secundárias") saem do mesmo grupo, com o perfil de macros parecido (fração de kcal vinda de proteína, carboidrato e gordura), densidade calórica próxima e mesmo modo de preparo. Arroz cozido nunca sugere farinha ou macarrão cru.

Os dados do Open Food Facts são colaborativos, e alguns produtos têm valores errados ou faltando. Confira com o rótulo.

## Funcionalidades

| Recurso | Onde |
|---|---|
| Login e cadastro (senha com PBKDF2-SHA256, 120k iterações) e sessão persistente | tela inicial |
| Meta calórica (Mifflin-St Jeor × atividade ± objetivo), editável | Perfil |
| Anel de consumo do dia e barras de macros (P 25% / C 50% / G 25% da meta) | Início |
| Refeições com nome, ícone, horário e lembrete liga/desliga; dá para criar, editar e excluir | Início → refeição / Perfil |
| Seleção de alimentos por refeição: busca sem acento, filtro por categoria, ½/1/2 porções, gramas | Alimentos |
| **Opções secundárias**: até 3 substitutos por item, com gramas equivalentes em kcal; um toque troca pelo principal | sheet do alimento / página da refeição |
| Imagens dos alimentos (emoji por padrão, ou foto por URL nos alimentos próprios) | catálogo |
| Alimentos próprios (valores por 100 g) | Alimentos → + Criar |
| "Marcar como feita": o consumo do dia conta só as refeições feitas | página da refeição |
| Notificação no horário da refeição, com resumo de kcal e itens; o clique abre a refeição | automático |
| **Importar dieta** de foto, PDF (digital ou escaneado), DOCX, TXT ou texto colado, com revisão antes de salvar | Início → 📄 Importar dieta / Perfil |

## Importar dieta (leitor local)

O plano do nutricionista vira refeições prontas, sem IA e sem enviar o arquivo para lugar nenhum. A leitura fica em `importar.js`:

1. **Texto do arquivo.** TXT é lido direto. DOCX é aberto por um leitor de ZIP próprio, com o `DecompressionStream` nativo do navegador, sem biblioteca. PDF usa o pdf.js (Mozilla). Se o PDF não tiver texto (escaneado), cada página, até 6, vira imagem e passa pelo OCR.
   **Foto** (botão 📷 Fotografar abre a câmera no celular): OCR com Tesseract.js e modelo em português, rodando no próprio aparelho. Antes, a imagem tem a rotação do celular corrigida, é redimensionada para cerca de 2000 px e convertida em cinza com contraste. Depois, o texto passa por uma limpeza de erros típicos de OCR: marcador lido como letra, "1O0g" → "100g", "1208 de" → "120g de", "12.30" → "12:30".
   pdf.js e Tesseract.js são baixados do jsDelivr só na primeira vez que forem usados (precisa de internet nessa hora). Nada do arquivo sai do aparelho.
2. **Refeições.** Títulos como Café da manhã, Colação, Almoço, Lanche, Jantar, Ceia, Pré-treino, Pós-treino e "Refeição 3" viram refeições. O horário vem do próprio título ("07:00", "7h", "12h30"); sem horário, entra o padrão da refeição.
3. **Itens.** A quantidade é lida no começo ou no fim da linha ("2 fatias de pão", "Arroz – 3 colheres", "Feijão: 100g"). Medidas caseiras viram gramas aproximadas (colher de sopa, xícara, concha, escumadeira, fatia, unidade…). Quando a linha traz gramas entre parênteses, elas valem mais que a medida caseira. "X com 1 colher de Y" vira dois itens.
4. **Opções secundárias.** "1 banana ou 1 maçã" e linhas que começam com "Opção:", "ou" ou "Substituição:" viram substitutos do item.
   **Planos de nutricionista** (estrutura validada com um plano real):
   - **"Opção 1 / Opção 2 / Opção 3"** dentro da refeição: na revisão você escolhe qual usar em cada refeição.
   - **Grupo "escolher 1"** ("Proteína — escolher 1:"): vira 1 item, com o primeiro como principal e o resto como substitutos.
   - **Combinações** ("90 g de arroz + 80 g de feijão"): ficam juntas, como um item ou substituto com complemento. Ao trocar, a combinação inteira entra.
   - **Listas na linha** ("120 g de patinho, músculo, maminha… ou lombo"): cada alimento vira um substituto e herda os 120 g.
   - **"OU" sozinho** entre linhas transforma o grupo em escolha.
   - **"Frutas — escolher 1 porção"** é tratada como lista citada por "1 porção de fruta da lista abaixo / do café da manhã", inclusive em outra refeição.
   - **Instruções** ("Bater…", "Preparar…", "Temperar…") são ignoradas. "Acrescentar alface, tomate e cenoura" vira itens à vontade.
   - **Quebra de linha do PDF** no meio do item é emendada.

### Opções da refeição
Todas as opções do plano ficam guardadas na refeição. Na revisão você escolhe só **com qual começar**. Na tela da refeição, a seção **Opções** mostra um botão para cada uma, com as calorias, e um toque troca a opção em uso. Lá também dá para criar uma opção nova (**+ Opção**), renomear ou excluir. Quando sobra só uma opção, a refeição volta a ser simples. Na Início aparece "Opção 2 de 3".
**Histórico do que foi comido:** ao marcar "feita", o app guarda um retrato com a refeição, a opção em uso e as calorias e macros. O registro de hoje acompanha as mudanças, como trocar a opção depois de comer ou ajustar as gramas. Os dias anteriores ficam congelados. Onde aparece:
- **Na refeição:** "Últimos dias", com a opção de cada dia, e "comida N× em 30 dias" em cada opção.
- **No Perfil:** "Histórico" dos últimos 14 dias, com as calorias do dia comparadas à meta e o que foi comido.

Registros antigos (`true`) usam os itens atuais da refeição.
Técnica: `m.opcoes = [{id, n, items}]` e `m.op` guardam as opções. `m.items` é o mesmo array da opção em uso, então o resto do app (totais, lembrete, "feita") não muda. No armazenamento, `items` não é gravado nessas refeições, e `ligarOpcao` refaz o vínculo ao carregar.
5. **Alimento.** Cada nome é buscado na TACO e nos alimentos próprios, com peso maior para palavras raras. Quando a linha não diz o preparo, a busca prefere cozido ou grelhado. Termos genéricos têm padrão: "arroz" é tipo 1 cozido, "frango" é peito grelhado.
6. **Revisão.** Na revisão dá para trocar o alimento (entre os 6 mais prováveis), ajustar as gramas, renomear, mudar o horário ou marcar "Não importar". "Atualizar" troca os itens só das refeições com o mesmo nome. "Substituir" apaga as atuais.

Seções como "Observações" e "Orientações" são ignoradas. Quantidade absurda (acima de 1,5 kg), em geral erro de leitura, é limitada e marcada como "confira". Número grande sem medida ("150 arroz") vale como gramas.

Limites do OCR: letra cursiva e foto torta, escura ou com sombra pioram bastante a leitura. A revisão existe para isso. Foto HEIC do iPhone não abre no navegador; o botão Fotografar já entrega JPG.

Testes do leitor (Node, sem dependências):

```powershell
node tests/parser.test.js
```

Para ver o que o leitor entende de um arquivo de texto: `node tests/testar-parser.js caminho\da\dieta.txt`. Os exemplos em DOCX e PDF saem de `python -X utf8 tests/gerar-exemplos.py`.

## Arquivos

- `index.html`: estrutura e todo o CSS
- `app.js`: estado, telas, ações, autenticação e lembretes
- `taco.js`: base TACO gerada (não editar à mão)
- `complementar.js`: lista complementar de alimentos (editável à mão, com a fonte de cada valor)
- `foods.js`: categorias do app e junção TACO + complementar
- `importar.js`: leitor local de dieta (arquivo → texto → refeições/itens/substitutos)
- `tests/`: testes do leitor e dietas de exemplo (TXT, DOCX, PDF)
- `scripts/gerar-taco.py`: baixa a TACO e gera `taco.js`, com emoji e porção por palavra-chave
- `sw.js`: cache offline e clique na notificação
- `manifest.webmanifest` e `icon.svg`: instalação como PWA

## Limitações atuais

- **Os dados ficam só no aparelho** (localStorage). O login separa usuários no mesmo navegador, mas não sincroniza entre dispositivos. Para ter contas reais é preciso um backend (ex.: Supabase Auth + tabelas `meals` e `items`).
- **O lembrete só dispara com o app aberto**, em uma aba ou instalado como PWA. Ele confere o horário a cada 20 s e aceita até 10 min de atraso. Para avisar com o app fechado é preciso Web Push com servidor (VAPID).
- Os valores nutricionais são aproximados. É uma ferramenta de acompanhamento, não substitui orientação de nutricionista.

### Refeição pulada → combinada na próxima
Uma hora depois do horário de uma refeição não marcada, a Início pergunta "Pulou o Lanche?", com três botões: **Juntar no Jantar**, **Comi sim** e **Agora não**. Na tela da refeição também há "Não vou comer esta refeição → juntar no …".

A prévia mostra o que muda (por exemplo "Frango: 100 → 200 g", "+ Banana 65 g (do Lanche)"), as calorias e a proteína antes e depois, e quanto da refeição pulada foi coberto. Dá para escolher outra refeição do dia para receber o reforço.

Ao aplicar, a refeição-alvo ganha a opção temporária **"Reforçada · cobre Lanche"**, válida só hoje. No dia seguinte ela some e a refeição volta à opção anterior. A refeição pulada fica no histórico como "Pulada · coberta no Jantar" e não soma calorias.

Regras (`combinar.js`, sem IA e determinísticas; testes em `tests/combinar.test.js`):
1. **Papel pelos macros:**
   - proteína quando ≥35% das kcal vêm de proteína e o alimento tem ≥30 kcal/100 g;
   - à vontade (não escala) quando tem <45 kcal/100 g, como salada e legumes;
   - carboidrato quando ≥50% das kcal vêm de carboidrato;
   - fruta.
2. **Ordem:**
   - primeiro repõe a proteína perdida, aumentando a proteína do alvo ou trazendo a da refeição pulada;
   - depois o carboidrato, com o que falta de calorias;
   - por fim a fruta ou outros itens, se couber.
3. **Limites:**
   - cada alimento vai no máximo ao dobro;
   - a refeição vai no máximo a 1,5× o normal ou +300 kcal (o que for maior), nunca acima de 1.100 kcal;
   - o que não couber é informado.

Exemplo com o plano real: pulou o Lanche (vitamina, 286 kcal) e o Jantar tradicional vai de 311 para 598 kcal. Frango sobe de 100 para 200 g, batata de 180 para 305 g, e entra banana 65 g. A proteína vai de 38 para 72 g.
