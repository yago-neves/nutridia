// node tests/testar-parser.js arquivo.txt [...]  — mostra o que o leitor local entende do arquivo
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(raiz, 'taco.js'), 'utf8').replace('const TACO', 'global.TACO'));
eval(fs.readFileSync(path.join(raiz, 'complementar.js'), 'utf8').replace('const COMPLEMENTAR', 'global.COMPLEMENTAR'));
const FOODS = TACO.concat(COMPLEMENTAR);
const { parseDieta } = require(path.join(raiz, 'importar.js'));
const byId = new Map(FOODS.map(f => [f.id, f]));
const kc = i => { const f = byId.get(i.f); return f ? f.k * i.g / 100 : 0; };
const desc = i => { const f = byId.get(i.f); return `${f ? f.n : '??? (' + i.nome + ')'} ${i.g} g${i.f && i.conf < 2 ? ' [confira]' : ''}`; };
const combo = i => [i, ...(i.mais || [])].map(desc).join(' + ');
for (const arq of process.argv.slice(2)) {
  const r = parseDieta(fs.readFileSync(arq, 'utf8'), FOODS);
  console.log('\n=== ' + path.basename(arq));
  for (const m of r.refeicoes) {
    console.log(`\n${m.e} ${m.n} ${m.hora}`);
    for (const o of m.opcoes) {
      const tot = o.itens.reduce((s, i) => s + kc(i) + (i.mais || []).reduce((a, x) => a + kc(x), 0), 0);
      console.log(`  ▸ ${o.n || '(única)'} — ${Math.round(tot)} kcal`);
      for (const i of o.itens) {
        console.log(`     • ${combo(i)}`);
        i.alts.forEach(a => console.log(`         ou ${combo(a)}`));
      }
    }
  }
  console.log('\navisos:', r.avisos);
  console.log('ignoradas:', r.ignoradas);
}
