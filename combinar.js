// Refeição combinada: quando uma refeição é pulada, reforça a próxima para cobrir o que faltou.
// Regras locais, sem IA. Determinístico: mesma entrada → mesma sugestão.
//
// Ordem de prioridade (a proteína é a que mais faz falta, e é a que o corpo não estoca):
//   1. proteína: aumenta a proteína da refeição-alvo até repor a proteína perdida;
//      se a refeição-alvo não tem proteína, traz o item de proteína da refeição pulada
//   2. carboidrato: aumenta o carboidrato da refeição-alvo com o que ainda falta de calorias;
//      se não tem, traz o carboidrato da refeição pulada
//   3. fruta / outros da refeição pulada, se ainda couber
// Limites: cada item no máximo 2× o normal; a refeição inteira no máximo
//   1,5× o normal ou +300 kcal (o que for maior), nunca acima de 1100 kcal.
// O que não couber fica de fora e é informado.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Combinar = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const ITEM_MAX = 2, REF_MULT = 1.5, REF_MAIS = 300, REF_TETO = 1100;
  const r5 = g => Math.max(5, Math.round(g / 5) * 5);

  // papel do alimento na refeição, pelos macros (não pelo nome)
  function papel(f) {
    if (!f) return 'outro';
    if (f.g === 'fruta') return 'fruta';
    // proteína: ≥35% das calorias vindas de proteína e densidade mínima (alface tem 47%, mas 11 kcal)
    if (f.k >= 30 && f.p * 4 / f.k >= 0.35) return 'prot';
    // < 45 kcal/100 g: salada, legumes, molho → à vontade, não escala (batata 52 e abóbora 48 seguem como carboidrato)
    if (f.k < 45) return 'livre';
    if (f.k > 0 && f.c * 4 / f.k >= 0.5) return 'carb';
    return 'outro';
  }

  function criar(food) {
    const n = (id, g) => { const f = food(id); return { k: f.k * g / 100, p: f.p * g / 100, c: f.c * g / 100, f: f.f * g / 100 }; };
    const partes = it => [{ f: it.f, g: it.g }, ...(it.mais || [])];
    const nutItem = it => partes(it).reduce((a, x) => { const v = n(x.f, x.g); a.k += v.k; a.p += v.p; a.c += v.c; a.f += v.f; return a; }, { k: 0, p: 0, c: 0, f: 0 });
    const soma = items => items.reduce((a, it) => { const v = nutItem(it); a.k += v.k; a.p += v.p; a.c += v.c; a.f += v.f; return a; }, { k: 0, p: 0, c: 0, f: 0 });
    const copia = it => ({ ...it, mais: (it.mais || []).map(x => ({ ...x })), alts: (it.alts || []).map(a => ({ ...a, mais: (a.mais || []).map(x => ({ ...x })) })) });
    // escala o item inteiro (principal, complementos e substitutos) pelo mesmo fator
    const escalar = (it, s) => {
      it.g = r5(it.g * s); it.mais = it.mais.map(x => ({ ...x, g: r5(x.g * s) }));
      it.alts = it.alts.map(a => ({ ...a, g: r5(a.g * s), mais: (a.mais || []).map(x => ({ ...x, g: r5(x.g * s) })) }));
    };

    // aumenta os itens de um papel para somar `quer` de `chave` (p = gramas de proteína, k = kcal), dentro de `orc` kcal
    function aumentar(itens, base, quer, chave, orc) {
      if (quer <= 0 || orc <= 0 || !itens.length) return 0;
      const tot = itens.reduce((a, it) => { const v = nutItem(base.get(it)); a[chave] += v[chave]; a.k += v.k; return a; }, { k: 0, p: 0, c: 0 });
      if (!tot[chave] || !tot.k) return 0;
      // fator extra sobre o tamanho original (0 = igual, 1 = dobro)
      const extra = Math.min(ITEM_MAX - 1, quer / tot[chave], orc / tot.k);
      if (extra < 0.05) return 0;
      for (const it of itens) { const o = base.get(it); Object.assign(it, copia(o)); escalar(it, 1 + extra); }
      return extra;
    }
    // traz itens da refeição pulada, reduzindo se precisar caber em `orc`
    function trazer(origem, quer, chave, orc, destino, de) {
      let usado = 0;
      for (const o of origem) {
        if (quer <= 0 || orc - usado <= 20) break;
        const v = nutItem(o); if (!v.k) continue;
        const s = Math.min(1, (orc - usado) / v.k, chave === 'k' ? 1 : Math.max(quer / (v[chave] || 1), 0.5));
        if (s < 0.25) continue;
        const it = copia(o); escalar(it, s); it.id = 'c' + Math.random().toString(36).slice(2, 9); it.de = de;
        destino.push(it); const nv = nutItem(it); usado += nv.k; quer -= nv[chave];
      }
      return usado;
    }

    // perdida / alvo: { n, items }. Devolve a sugestão; não altera as entradas.
    function planejar(perdida, alvo) {
      const M = soma(perdida.items), T = soma(alvo.items);
      const teto = Math.min(Math.max(T.k * REF_MULT, T.k + REF_MAIS), Math.max(REF_TETO, T.k));
      const limite = Math.min(teto, T.k + M.k);
      const itens = alvo.items.map(copia), base = new Map(itens.map((it, i) => [it, alvo.items[i]]));
      const doPapel = (lista, p) => lista.filter(it => papel(food(it.f)) === p);
      const atual = () => soma(itens).k;

      // 1. proteína
      const protAlvo = doPapel(itens, 'prot');
      if (protAlvo.length) aumentar(protAlvo, base, M.p, 'p', limite - atual());
      else trazer(doPapel(perdida.items, 'prot'), M.p, 'p', limite - atual(), itens, perdida.n);
      // 2. carboidrato: com o que ainda falta de calorias da refeição pulada
      const falta = () => T.k + M.k - atual();
      const carbAlvo = doPapel(itens, 'carb');
      if (carbAlvo.length) aumentar(carbAlvo, base, Math.min(falta(), limite - atual()), 'k', limite - atual());
      else trazer(doPapel(perdida.items, 'carb'), falta(), 'k', Math.min(falta(), limite - atual()), itens, perdida.n);
      // 3. fruta e outros da refeição pulada, se couber
      trazer([...doPapel(perdida.items, 'fruta'), ...doPapel(perdida.items, 'outro')], falta(), 'k', Math.min(falta(), limite - atual()), itens, perdida.n);

      const D = soma(itens);
      const mudancas = itens.map(it => {
        const o = base.get(it), nome = food(it.f).n;
        if (!o) return { tipo: 'novo', nome, g: it.g, de: it.de, mais: it.mais.map(x => ({ nome: food(x.f).n, g: x.g })) };
        if (o.g !== it.g || it.mais.some((x, i) => x.g !== o.mais?.[i]?.g)) return { tipo: 'mais', nome, de: o.g, para: it.g, mais: it.mais.map((x, i) => ({ nome: food(x.f).n, de: o.mais[i].g, para: x.g })) };
        return null;
      }).filter(Boolean);
      return {
        itens, mudancas, antes: T, depois: D, perdida: M, teto: Math.round(limite),
        cobre: { k: Math.max(0, D.k - T.k), p: Math.max(0, D.p - T.p) },
        foraK: Math.max(0, Math.round(T.k + M.k - D.k)),
      };
    }
    return { planejar, papel, soma };
  }
  return { criar, papel, limites: { ITEM_MAX, REF_MULT, REF_MAIS, REF_TETO } };
});
