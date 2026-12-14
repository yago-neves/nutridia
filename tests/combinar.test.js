// node tests/combinar.test.js — refeição combinada (pulou uma refeição → reforça a próxima)
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const raiz = path.join(__dirname, '..'), ctx = {};
vm.runInNewContext(['taco.js', 'complementar.js', 'foods.js'].map(f => fs.readFileSync(path.join(raiz, f), 'utf8')).join('\n') + ';this.FOODS=FOODS', ctx);
const idx = new Map(ctx.FOODS.map(f => [f.id, f])), food = id => idx.get(id);
const id = n => { const f = ctx.FOODS.find(x => x.n === n); assert.ok(f, 'sem ' + n); return f.id; };
const Combinar = require(path.join(raiz, 'combinar.js')), C = Combinar.criar(food);
const it = (n, g, extra = {}) => ({ id: n, f: id(n), g, mais: [], alts: [], ...extra });

let ok = 0;
const t = (desc, fn) => { try { fn(); ok++; } catch (e) { console.error('✗', desc, '\n ', e.message); process.exitCode = 1; } };

const FRANGO = 'Frango, peito, sem pele, grelhado', BATATA = 'Batata, inglesa, cozida', ALFACE = 'Alface, crespa, crua';
const LEITE = 'Leite, de vaca, desnatado', BANANA = 'Banana, prata, crua', WHEY = 'Whey protein, concentrado, pó', PAO = 'Pão, trigo, francês';
const jantar = () => ({ n: 'Jantar', items: [it(FRANGO, 100), it(BATATA, 180), it(ALFACE, 50)] });
const vitamina = () => ({ n: 'Lanche', items: [it(WHEY, 25), it(LEITE, 350), it(BANANA, 70)] });

t('papel de cada alimento pelos macros', () => {
  const p = n => Combinar.papel(food(id(n)));
  assert.deepEqual([FRANGO, LEITE, WHEY, BATATA, PAO, BANANA, ALFACE, 'Abóbora, cabotian, cozida', 'Salada, de legumes, cozida no vapor'].map(p),
    ['prot', 'prot', 'prot', 'carb', 'carb', 'fruta', 'livre', 'carb', 'livre']);
});
t('pulou o lanche: jantar repõe a proteína e boa parte das calorias', () => {
  const s = C.planejar(vitamina(), jantar());
  assert.ok(s.depois.p - s.antes.p >= s.perdida.p * 0.9, `proteína reposta ${s.depois.p - s.antes.p} de ${s.perdida.p}`);
  assert.ok(s.cobre.k >= s.perdida.k * 0.8);
  const g = Object.fromEntries(s.itens.map(i => [food(i.f).n, i.g]));
  assert.equal(g[ALFACE], 50);                                   // salada não escala
  assert.ok(g[FRANGO] > 100 && g[BATATA] > 180);
});
t('limites: item até 2×, refeição até o teto', () => {
  const grande = { n: 'Almoço', items: [it(WHEY, 60), it(PAO, 150), it(BANANA, 200)] };
  const s = C.planejar(grande, jantar());
  assert.ok(s.depois.k <= s.teto + 20, `${s.depois.k} > teto ${s.teto}`);
  assert.ok(s.teto <= 1100);
  for (const i of s.itens) { const o = jantar().items.find(x => x.f === i.f); if (o) assert.ok(i.g <= o.g * 2 + 5, `${food(i.f).n} ${i.g}`); }
  assert.ok(s.foraK > 0);                                         // o que não coube é informado
});
t('alvo sem proteína: traz a proteína da refeição pulada', () => {
  const s = C.planejar(vitamina(), { n: 'Ceia', items: [it(BANANA, 100)] });
  const novos = s.mudancas.filter(m => m.tipo === 'novo');
  assert.ok(novos.some(m => m.nome === WHEY && m.de === 'Lanche'));
  assert.ok(s.depois.p > s.antes.p + 10);
});
t('combinação (arroz + feijão) escala junto', () => {
  const alvo = { n: 'Almoço', items: [it(FRANGO, 120), it('Arroz, tipo 1, cozido', 90, { mais: [{ f: id('Feijão, carioca, cozido'), g: 80 }] })] };
  const s = C.planejar({ n: 'Lanche', items: [it(PAO, 50)] }, alvo);
  const arroz = s.itens[1];
  assert.ok(arroz.g > 90 && arroz.mais[0].g > 80);
  assert.ok(Math.abs(arroz.g / 90 - arroz.mais[0].g / 80) < 0.15);
});
t('não altera as refeições originais e é determinístico', () => {
  const p = vitamina(), a = jantar(), antes = JSON.stringify([p, a]);
  const s1 = C.planejar(p, a), s2 = C.planejar(p, a);
  assert.equal(JSON.stringify([p, a]), antes);
  assert.deepEqual(s1.itens.map(i => i.g), s2.itens.map(i => i.g));
});
t('refeição pulada vazia: nada muda', () => {
  const s = C.planejar({ n: 'Lanche', items: [] }, jantar());
  assert.equal(s.mudancas.length, 0); assert.equal(Math.round(s.depois.k), Math.round(s.antes.k));
});

console.log(`${ok} testes ok`);
