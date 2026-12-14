// node tests/parser.test.js — testes do leitor local de dieta (sem dependências)
const fs = require('fs'), path = require('path'), assert = require('assert');
const raiz = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(raiz, 'taco.js'), 'utf8').replace('const TACO', 'global.TACO'));
eval(fs.readFileSync(path.join(raiz, 'complementar.js'), 'utf8').replace('const COMPLEMENTAR', 'global.COMPLEMENTAR'));
global.TACO = TACO.concat(COMPLEMENTAR); // base completa do app
const { parseDieta, lerItem, indice, xmlParaTexto, numero, limparOCR } = require(path.join(raiz, 'importar.js'));
const nome = id => TACO.find(f => f.id === id)?.n;
const ix = indice(TACO);
let ok = 0;
const t = (desc, fn) => { try { fn(); ok++; } catch (e) { console.error('✗', desc, '\n ', e.message); process.exitCode = 1; } };

t('números', () => {
  assert.equal(numero('1/2'), .5); assert.equal(numero('1,5'), 1.5); assert.equal(numero('1 e 1/2'), 1.5); assert.equal(numero('meia'), .5);
});
t('medida caseira → gramas', () => {
  const i = lerItem('2 fatias de pão integral', ix);
  assert.equal(nome(i.f), 'Pão, trigo, forma, integral'); assert.equal(i.g, 50);
});
t('gramas entre parênteses valem mais que a medida caseira', () => {
  assert.equal(lerItem('4 colheres de sopa de arroz integral (100g)', ix).g, 100);
});
t('quantidade depois do nome', () => {
  const i = lerItem('Feijão preto 1 concha', ix);
  assert.equal(nome(i.f), 'Feijão, preto, cozido'); assert.equal(i.g, 90);
  assert.equal(lerItem('Arroz: 150g', ix).g, 150);
});
t('sem preparo informado → cozido/grelhado, não cru', () => {
  assert.match(nome(lerItem('100g de arroz', ix).f), /cozido/);
  assert.match(nome(lerItem('1 filé de frango', ix).f), /grelhado/);
});
t('"sem açúcar" não vira açúcar', () => assert.equal(nome(lerItem('1 xícara de café sem açúcar', ix).f), 'Café, infusão 10%'));
t('alimento fora da base fica sem correspondência', () => assert.equal(lerItem('1 kombucha', ix).f, null));
t('lista complementar: whey, tilápia, tapioca, cottage, ovo mexido', () => {
  const w = lerItem('1 scoop de whey protein', ix); assert.equal(nome(w.f), 'Whey protein, concentrado, pó'); assert.equal(w.g, 30);
  assert.equal(nome(lerItem('Filé de tilápia 120 g', ix).f), 'Tilápia, filé, grelhado');
  assert.equal(nome(lerItem('1 tapioca', ix).f), 'Tapioca, goma hidratada');
  assert.equal(nome(lerItem('2 colheres de sopa de cottage', ix).f), 'Queijo, cottage');
  assert.equal(nome(lerItem('2 ovos mexidos', ix).f), 'Ovo, de galinha, mexido');
  assert.equal(nome(lerItem('1 colher de sopa de pasta de amendoim', ix).f), 'Pasta de amendoim, integral');
});
t('limpeza de OCR: marcadores, O/l no lugar de 0/1, hora com ponto', () => {
  assert.equal(limparOCR('• 1O0g de arroz'), '100g de arroz');
  assert.equal(limparOCR('e 2 fatias de pão'), '2 fatias de pão');
  assert.equal(limparOCR('Almoço 12.30'), 'Almoço 12:30');
  assert.equal(limparOCR('« l20 g de frango'), '120 g de frango');
  assert.equal(limparOCR('Ovos mexidos'), 'Ovos mexidos');
  assert.equal(limparOCR('1208 de peito de frango grelhado'), '120g de peito de frango grelhado');
  assert.equal(limparOCR('2 fatias de pão'), '2 fatias de pão');
});
t('número grande sem medida = gramas; valor absurdo é limitado e marcado', () => {
  assert.equal(lerItem('150 arroz', ix).g, 150);
  const x = lerItem('9000 g de frango', ix); assert.equal(x.g, 1500); assert.equal(x.conf, 1);
});

t('plano completo: refeições, horários, "ou", "Opção:" e "com"', () => {
  const r = parseDieta(fs.readFileSync(path.join(__dirname, 'exemplo-dieta-1.txt'), 'utf8'), TACO);
  assert.deepEqual(r.refeicoes.map(m => `${m.n} ${m.hora}`),
    ['Café da manhã 07:00', 'Lanche da manhã 10:00', 'Almoço 12:30', 'Lanche da tarde 16:00', 'Jantar 19:30', 'Ceia 22:00']);
  const cafe = r.refeicoes[0];
  assert.equal(cafe.itens.length, 4);
  assert.equal(nome(cafe.itens[3].alts[0].f), 'Maçã, Fuji, com casca, crua');            // "1 banana prata ou 1 maçã"
  const almoco = r.refeicoes[2];
  assert.equal(nome(almoco.itens.at(-1).alts[0].f), 'Batata, doce, cozida');            // "Opção: 150 g de batata doce…"
  assert.equal(r.refeicoes[3].itens.length, 3);                                          // "pão francês com 1 colher de manteiga"
  assert.ok(!r.refeicoes.at(-1).itens.some(i => /agua|frituras/i.test(i.raw)));         // Observações fica de fora
});
t('títulos "Refeição N" e pré/pós-treino', () => {
  const r = parseDieta(fs.readFileSync(path.join(__dirname, 'exemplo-dieta-2.txt'), 'utf8'), TACO);
  assert.deepEqual(r.refeicoes.map(m => `${m.n} ${m.hora}`), ['Refeição 1 06:30', 'Refeição 2 09:30', 'Almoço 13:00', 'Pré-treino 17:00', 'Pós-treino 19:00']);
});
t('itens na mesma linha do título', () => {
  const r = parseDieta('Almoço (12:00): 100g de arroz; 1 concha de feijão; 120g de frango grelhado', TACO);
  assert.equal(r.refeicoes[0].hora, '12:00'); assert.equal(r.refeicoes[0].itens.length, 3);
});
// exemplo com a estrutura de um plano real: fica em tests/privado/ (fora do git); sem ele o teste é pulado
const PLANO3 = path.join(__dirname, 'privado', 'exemplo-dieta-3-opcoes.txt');
(fs.existsSync(PLANO3) ? t : (d) => console.log('– pulado (sem tests/privado/):', d))('plano com opções, "escolher 1", combinações e lista de frutas (estrutura de nutricionista)', () => {
  const r = parseDieta(fs.readFileSync(PLANO3, 'utf8'), TACO);
  const R = Object.fromEntries(r.refeicoes.map(m => [m.n, m]));
  assert.deepEqual(r.refeicoes.map(m => `${m.n} ${m.hora} ${m.opcoes.length}`),
    ['Café da manhã 08:00 2', 'Pré-treino 12:30 1', 'Almoço 14:30 1', 'Lanche da tarde 17:00 3', 'Jantar 21:00 3']);
  // Café, opção 1: carbo (4 escolhas) + proteína (3, uma é combinação) + fruta da lista citada "abaixo"
  const c1 = R['Café da manhã'].opcoes[0];
  assert.match(c1.n, /^Opção 1/); assert.equal(c1.itens.length, 3);
  assert.equal(c1.itens[0].alts.length, 3);
  assert.equal(nome(c1.itens[1].alts[1].mais[0].f), 'Queijo, mozarela');                         // "1 ovo + 1 fatia (20g) de muçarela"
  assert.equal(c1.itens[1].alts[1].mais[0].g, 20);
  assert.equal(c1.itens[2].alts.length, 10);                                                       // 11 frutas da lista
  // vitamina: leite + whey + 1 combinação de frutas; a lista de frutas não entra aqui
  const c2 = R['Café da manhã'].opcoes[1];
  assert.deepEqual(c2.itens.map(i => nome(i.f)), ['Leite, de vaca, desnatado', 'Whey protein, concentrado, pó', 'Banana, prata, crua']);
  assert.equal(nome(c2.itens[2].alts[0].mais[0].f), 'Mamão, Papaia, cru');
  // almoço: "150 g de peito de frango ou sassami" não repete; "120 g de patinho, músculo… ou lombo" herda 120 g
  const alm = R['Almoço'].itens;
  assert.equal(alm[0].g, 150);
  assert.ok(alm[0].alts.some(a => nome(a.f) === 'Porco, lombo, assado' && a.g === 120));
  assert.ok(alm[0].alts.some(a => nome(a.f) === 'Frango, moela, cozida' && a.g === 180));
  assert.equal(alm[0].alts.filter(a => a.f === alm[0].f && a.g === alm[0].g).length, 0);
  assert.equal(nome(alm[1].alts[0].mais[0].f), 'Feijão, carioca, cozido');                         // "90 g de arroz + 80 g de feijão"
  // lanche: "OU" sozinho → wrap+frango ou pão+frango; "requeijão light" acha o light
  const l2 = R['Lanche da tarde'].opcoes[1].itens;
  assert.equal(nome(l2[0].f), 'Wrap, tortilha de trigo'); assert.equal(l2[0].alts.length, 1);
  assert.equal(nome(l2[1].f), 'Queijo, requeijão, light');
  assert.equal(R['Lanche da tarde'].opcoes[0].itens[2].alts.length, 10);                          // "fruta da lista do café da manhã"
  // jantar 3: 2 ovos + 2 claras viram 2 itens; instruções ficam de fora
  assert.equal(R['Jantar'].opcoes[2].itens.length, 4);
  assert.ok(r.ignoradas.some(l => /^Preparar os ovos/.test(l)));
});
t('quebra de linha do PDF no meio do item', () => {
  const r = parseDieta('Almoço\nProteína — escolher 1:\n120 g de patinho ou lombo suíno\nmagro.\n200 g de tilápia', TACO);
  assert.equal(r.refeicoes[0].itens[0].alts.length, 2);
});
t('texto sem refeições gera aviso', () => assert.equal(parseDieta('lista de compras\narroz\nfeijão', TACO).avisos.length, 1));
t('DOCX: XML → linhas', () => {
  const xml = '<w:p><w:r><w:t>Jantar</w:t></w:r></w:p><w:p><w:r><w:t>1 ovo &amp; salada</w:t></w:r></w:p>';
  assert.equal(xmlParaTexto(xml), 'Jantar\n1 ovo & salada\n');
});
console.log(`${ok} testes ok`);
