'use strict';
/* NutriDia — leitor local de dieta.
   Texto livre (o que vem de TXT, DOCX ou PDF) → refeições com horário, itens com gramas,
   alimento da TACO correspondente e opções secundárias ("X ou Y", "Opção: …").
   Sem rede e sem IA: regras + busca por palavras na base de alimentos.
   Funciona no navegador (globais) e no Node (module.exports), para os testes. */
(function (root) {

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------- refeições ----------
const REFEICOES = [
  { re: /\b(cafe da manha|cafe-da-manha|desjejum|primeira refeicao)\b/, n: 'Café da manhã', e: '☕', hora: '07:00' },
  { re: /\b(lanche da manha|colacao|lanche matinal)\b/, n: 'Lanche da manhã', e: '🍎', hora: '10:00' },
  { re: /\balmoco\b/, n: 'Almoço', e: '🍽️', hora: '12:30' },
  { re: /\b(lanche da tarde|lanche vespertino|merenda)\b/, n: 'Lanche da tarde', e: '🥪', hora: '16:00' },
  { re: /\bpre[- ]?treino\b/, n: 'Pré-treino', e: '🏋️', hora: '17:30' },
  { re: /\bpos[- ]?treino\b/, n: 'Pós-treino', e: '🥤', hora: '19:00' },
  { re: /\b(jantar|janta)\b/, n: 'Jantar', e: '🌙', hora: '19:30' },
  { re: /\b(ceia|lanche da noite|lanche noturno)\b/, n: 'Ceia', e: '🌙', hora: '22:00' },
  { re: /\blanche\b/, n: 'Lanche', e: '🥪', hora: '16:00' },
  { re: /\brefeicao\s*(\d+)\b/, n: null, e: '🍽️', hora: null },
];
// "07:00", "7h", "7h30", "7:30h", "12 horas"
const RE_HORA = /(?:^|[^\d,.])([01]?\d|2[0-3])\s*(?::\s*([0-5]\d)\s*h?|h\s*([0-5]\d)?|\s*horas?)(?![\d])/;
const hora = t => { const m = RE_HORA.exec(t); return m ? `${String(m[1]).padStart(2, '0')}:${m[2] || m[3] || '00'}` : null; };
const SECAO_FIM = /^(obs\b|observac|orientac|recomendac|dicas?\b|importante\b|hidratac|suplementac|lista de compras|assinatura|nutricionista\b|crn\b)/;

function cabecalho(linha) {
  // "Almoço (12:00): 100g de arroz; …" → título antes dos dois-pontos (o de "12:00" não conta)
  const corte = linha.search(/:(?!\s*\d{2}\b)/);
  const titulo = corte >= 0 ? linha.slice(0, corte) : linha;
  const t = norm(titulo).replace(/^[\s#*•·\-–—>|]+/, '').trim();
  if (!t || t.length > 70) return null;
  for (const r of REFEICOES) {
    const m = r.re.exec(t);
    if (!m) continue;
    // "1 copo de leite no café da manhã" não é título: título não começa com quantidade
    if (/^\d+\s*(g|ml|x|un|colher|fatia|copo|xicara)/.test(t)) return null;
    const antes = t.slice(0, m.index);
    if (/[a-z]{3,}/.test(antes.replace(RE_HORA, '').replace(/\b(as|às|das|h|horario|refeicao)\b/g, ''))) return null;
    const n = r.n || `Refeição ${m[1]}`;
    const resto = corte >= 0 ? linha.slice(corte + 1).trim() : '';
    return { n, e: r.e, hora: hora(t) || hora(norm(resto)) || r.hora || '12:00', resto: /[a-z]{3,}/.test(norm(resto).replace(RE_HORA, ' ').replace(/\bh\b/g, '')) ? resto : '' };
  }
  return null;
}

// ---------- quantidades ----------
const PALAVRAS_NUM = { um: 1, uma: 1, meio: .5, meia: .5, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
// número no início: "2", "1,5", "1/2", "½", "1 e 1/2", "1 1/2", "uma", "meia"
const RE_NUM = /^(?:(\d+(?:[.,]\d+)?(?:\s+(?:e\s+)?\d\/\d)?|\d\/\d|[½¼¾])(?![\d\/])|(um|uma|meio|meia|dois|duas|tres|quatro|cinco|seis)\b)\s*/;
function numero(s) {
  s = s.trim();
  if (s in PALAVRAS_NUM) return PALAVRAS_NUM[s];
  if (s === '½') return .5; if (s === '¼') return .25; if (s === '¾') return .75;
  const m = /^(\d+(?:[.,]\d+)?)?(?:\s+(?:e\s+)?)?(?:(\d)\/(\d))?$/.exec(s);
  if (!m) return NaN;
  return (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + (m[2] ? m[2] / m[3] : 0);
}

const ADJ = '(?:\\s*\\(?s\\)?)?(?:\\s+(?:cheias?|rasas?|medias?|medios?|grandes?|pequen[ao]s?|bem\\s+cheias?|niveladas?|cheia\\s+e\\s+rasa))?';
const U = (re) => new RegExp('^(?:' + re + ')' + ADJ + '(?:\\s+(?:de|do|da|dos|das))?(?![a-z])\\s*');
const UNIDADES = [
  ['kg', U('kg|quilos?')],
  ['g', U('g|gr|grs|gramas?')],
  ['ml', U('ml|mililitros?')],
  ['l', U('l|litros?')],
  ['csopa', U('(?:colher(?:es)?|col\\.?|c\\.)\\s*(?:\\(?\\s*(?:de\\s+)?(?:sopa|s\\.?)\\s*\\)?)|cs|csp|c\\.s\\.?')],
  ['ccha', U('(?:colher(?:es)?|col\\.?|c\\.)\\s*(?:\\(?\\s*(?:de\\s+)?(?:cha|ch\\.?)\\s*\\)?)|cc|cch|c\\.c\\.?')],
  ['csobremesa', U('(?:colher(?:es)?|col\\.?)\\s*(?:\\(?\\s*(?:de\\s+)?sobremesa\\s*\\)?)')],
  ['csopa', U('colher(?:es)?')],
  ['xicara', U('xicaras?(?:\\s*(?:\\(?\\s*(?:de\\s+)?cha\\s*\\)?))?|xic\\.?')],
  ['copo', U('copos?(?:\\s+(?:americano|duplo|de requeijao|tipo requeijao))?')],
  ['concha', U('conchas?')],
  ['escumadeira', U('escumadeiras?')],
  ['fatia', U('fatias?')],
  ['unidade', U('unidades?|und|unid\\.?|un\\.?|u')],
  ['pote', U('potes?|potinhos?')],
  ['file', U('files?|bifes?|postas?')],
  ['pedaco', U('pedacos?')],
  ['porcao', U('porcoes|porcao')],
  ['punhado', U('punhados?')],
  ['folha', U('folhas?')],
  ['scoop', U('scoops?|medidas?|dosador(?:es)?')],
  ['lata', U('latas?')],
  ['pegador', U('pegador(?:es)?')],
  ['dente', U('dentes?')],
  ['pires', U('pires')],
];
// gramas por medida caseira (estimativa; o usuário revisa antes de salvar)
function gramasPorUnidade(u, nome, f) {
  const has = re => re.test(nome);
  const liquido = f && (f.g === 'bebida' || (f.g === 'lact' && !has(/queijo|requeijao|iogurte/)));
  switch (u) {
    case 'g': case 'ml': return 1;
    case 'kg': case 'l': return 1000;
    case 'csopa': return has(/azeite|oleo/) ? 8 : has(/arroz|carne|frango|feijao|cuscuz|farofa|macarrao/) ? 25 : has(/mel|requeijao|pasta|creme/) ? 20 : has(/acucar/) ? 12 : 15;
    case 'ccha': return has(/azeite|oleo/) ? 2 : 5;
    case 'csobremesa': return has(/azeite|oleo/) ? 5 : 10;
    case 'xicara': return liquido ? 240 : has(/aveia|granola|cereal/) ? 80 : has(/arroz|feijao/) ? 160 : 120;
    case 'copo': return 200;
    case 'concha': return 90;
    case 'escumadeira': return 90;
    case 'fatia': return has(/queijo|peito de peru|presunto/) ? 20 : has(/mamao|melancia|melao|abacaxi/) ? 150 : has(/bolo|torta/) ? 60 : 25;
    case 'pote': return has(/iogurte/) ? 170 : f ? f.por : 100;
    case 'file': return 100;
    case 'pedaco': return has(/frango|carne|peixe/) ? 100 : has(/mandioca|batata|inhame/) ? 80 : 50;
    case 'punhado': return 20;
    case 'folha': return 5;
    case 'scoop': return 30;
    case 'lata': return has(/atum|sardinha/) ? 120 : 350;
    case 'pegador': return 30;
    case 'dente': return 5;
    case 'pires': return 40;
    default: // unidade ou contagem sem medida ("2 ovos", "1 banana")
      if (has(/\bclaras?\b/)) return 33;
      if (has(/\bovos?\b/)) return 50;
      if (has(/pao frances|paes? frances|paozinho/)) return 50;
      if (has(/torradas?/)) return 10;
      if (has(/banana/)) return 70;
      if (has(/maca\b|pera\b|laranja/)) return 130;
      if (has(/tangerina|mexerica|kiwi|ameixa|pessego/)) return 90;
      if (has(/iogurte/)) return 170;
      if (has(/tapioca/)) return 60;
      if (has(/castanha|noz|amendoa/)) return 4;
      return f ? f.por : 100;
  }
}

// ---------- busca na base de alimentos ----------
const STOP = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'em', 'a', 'o', 'as', 'os', 'ao', 'na', 'no', 'tipo']);
const RUIDO = /\b(a gosto|a vontade|à vontade|zero|diet|organic[oa]s?|caseir[oa]s?|medi[oa]s?|grandes?|pequen[oa]s?|cheias?|rasas?|picad[oa]s?|ralad[oa]s?|fatiad[oa]s?|sem (acucar|sal|adocante|oleo)|adocado com \w+|com adocante|opcional|aprox\w*|cerca de|ou mais|fresc[oa]s?|magr[oa]s?|sem adicao de \w+|n[ao] agua|com agua|batid[oa] com \w+|se desejar)\b|\b(no lugar|em vez|em substituicao|substituindo|caso nao)\b.*$/g;
const stem = w => w.replace(/oes$|aes$/, 'ao').replace(/ns$/, 'm').replace(/(r|z|l)es$/, '$1').replace(/(?<=\w{3})s$/, '');
const tokens = s => norm(s).replace(/[^a-z0-9%]+/g, ' ').split(' ').filter(w => w && !STOP.has(w)).map(stem);
const PREP = /^(cozid|grelhad|assad|frit|cru|refogad|vapor|torrad)/;
// palavra solta → o que costuma significar num plano alimentar
const PADRAO = {
  arroz: 'arroz tipo 1 cozido', feijao: 'feijao carioca cozido', ovo: 'ovo galinha inteiro cozido', banana: 'banana prata',
  pao: 'pao trigo frances', leite: 'leite vaca integral', cafe: 'cafe infusao', frango: 'frango peito sem pele grelhado',
  carne: 'carne bovina patinho sem gordura grelhado', batata: 'batata inglesa cozida', queijo: 'queijo minas frescal',
  maca: 'maca fuji', mamao: 'mamao papaia', iogurte: 'iogurte natural', azeite: 'azeite oliva extra virgem',
  aveia: 'aveia flocos', tomate: 'tomate com semente', alface: 'alface crespa', salada: 'alface crespa', cha: 'cha preto infusao',
  laranja: 'laranja pera', requeijao: 'queijo requeijao cremoso', mandioca: 'mandioca cozida', macarrao: 'macarrao trigo cozido',
  tapioca: 'tapioca goma hidratada', 'goma tapioca': 'tapioca goma hidratada', whey: 'whey protein concentrado po', 'whey protein': 'whey protein concentrado po',
  peixe: 'tilapia file grelhado', 'file peixe': 'tilapia file grelhado', 'frango desfiado': 'frango peito sem pele cozido',
  mussarela: 'queijo mozarela', mucarela: 'queijo mozarela', cottage: 'queijo cottage', 'iogurte desnatado': 'iogurte natural desnatado',
  sassami: 'frango peito sem pele grelhado', 'file mignon': 'carne bovina file mingnon sem gordura grelhado',
  patinho: 'carne bovina patinho sem gordura grelhado', 'patinho moido': 'carne bovina patinho sem gordura grelhado',
  musculo: 'carne bovina musculo sem gordura cozido', maminha: 'carne bovina maminha grelhada', lagarto: 'carne bovina lagarto cozido',
  alcatra: 'carne bovina miolo alcatra sem gordura grelhado', 'figado bovino': 'carne bovina figado grelhado', 'figado frango': 'frango figado grelhado', 'figado galinha': 'frango figado grelhado', 'lombo suino': 'porco lombo assado',
  'moela frango': 'frango moela cozida', moela: 'frango moela cozida', pera: 'pera williams crua', uva: 'uva italia crua',
  'molho tomate': 'tomate molho industrializado', 'abobora cabotia': 'abobora cabotian cozida', 'batata inglesa': 'batata inglesa cozida',
  'carne porco': 'porco lombo assado', 'ovo inteiro mexido': 'ovo galinha mexido', 'ovo inteiro': 'ovo galinha inteiro cozido',
  legume: 'salada legumes cozida vapor', 'salada legume': 'salada legumes cozida vapor', cenoura: 'cenoura crua', 'ovo mexido': 'ovo galinha mexido', 'pasta amendoim': 'pasta amendoim integral',
  'batata doce': 'batata doce cozida', 'pao integral': 'pao trigo forma integral', 'pao forma': 'pao trigo forma',
  'file frango': 'frango peito sem pele grelhado', 'peito frango': 'frango peito sem pele grelhado',
  'arroz integral': 'arroz integral cozido', 'feijao preto': 'feijao preto cozido', 'carne moida': 'carne bovina acem moido cozido',
  'leite desnatado': 'leite vaca desnatado', 'queijo branco': 'queijo minas frescal', 'cuscuz': 'cuscuz milho cozido',
  'ovo cozido': 'ovo galinha inteiro cozido', 'salada folha': 'alface crespa', 'salada verde': 'alface crespa', folha: 'alface crespa',
  'castanha para': 'castanha brasil crua', 'arroz branco': 'arroz tipo 1 cozido', 'pao frances': 'pao trigo frances', 'clara': 'ovo galinha clara cozida',
};

function indice(foods) {
  const df = new Map();
  const docs = foods.map(f => { const t = [...new Set(tokens(f.n + ' ' + (f.marca || '')))]; t.forEach(w => df.set(w, (df.get(w) || 0) + 1)); return { f, t, first: tokens(f.n)[0] }; });
  return { docs, df, N: foods.length };
}
const casa = (a, b) => {
  if (a === b) return 1;
  if (a.length < 5 || b.length < 5) return 0;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i >= Math.min(a.length, b.length) - 1 ? .9 : 0;
};

function buscar(nome, ix, n = 6) {
  let q = tokens(nome).filter(w => !/^\d+$/.test(w));   // "Wrap 10": número no nome não ajuda a achar
  if (!q.length) return [];
  const sem = q.filter(w => !PREP.test(w)).join(' ');
  // sinônimo conhecido: busca pelo nome da base (o preparo escrito no plano manda sobre o do padrão)
  if (PADRAO[sem]) { const prepQ = q.filter(w => PREP.test(w)); q = [...new Set([...tokens(PADRAO[sem]).filter(w => !prepQ.length || !PREP.test(w)), ...prepQ])]; }
  const temPrep = q.some(w => PREP.test(w)), querPo = q.some(w => /^(po|farinha|flocos)$/.test(w));
  const w = t => Math.log(1 + ix.N / (ix.df.get(t) || .5));
  const total = q.reduce((s, t) => s + w(t), 0);
  const res = [];
  for (const d of ix.docs) {
    let ganho = 0, achou = 0;
    for (const t of q) { let b = 0; for (const x of d.t) { b = Math.max(b, casa(t, x)); if (b === 1) break; } if (b) { ganho += w(t) * b; achou++; } }
    if (!achou) continue;
    const cob = ganho / total;
    let s = cob * 10 - .25 * Math.max(0, d.t.length - achou);
    if (q.some(t => casa(t, d.first))) s += 2;
    const prep = d.t.find(x => PREP.test(x)) || '';
    if (!temPrep) {
      if (/^cru/.test(prep) && /^(prot|carbo|legum)$/.test(d.f.g) || /^cru/.test(prep) && /^(batata|mandioca|inhame|macarrao)/.test(d.first)) s -= 1.5;
      if (/^(cozid|grelhad|assad)/.test(prep)) s += .4;
    }
    if (!querPo && d.t.some(x => /^(po|farinha|desidratad)$/.test(x))) s -= 1;
    if (d.f.g === 'pratos') s -= .4;
    res.push({ f: d.f, s, cob });
  }
  return res.sort((a, b) => b.s - a.s || a.f.n.length - b.f.n.length).slice(0, n);
}

// ---------- item ----------
// "2 fatias de pão integral (50 g)", "Frango grelhado – 120g", "1 banana", "salada à vontade"
function lerItem(texto, ix) {
  const raw = texto.replace(/\s+/g, ' ').trim();
  let t = norm(raw).replace(/[*•·]/g, ' ').replace(/\s+/g, ' ').trim();
  let gramasExplicitas = null, qtd = 1, unidade = null;
  // quantidade no começo ("2 fatias de pão") ou depois do nome ("Arroz – 3 colheres", "Feijão: 100g")
  const pos = RE_NUM.test(t) ? 0 : t.search(/(?<=[\s\-–—:(])\d/);
  if (pos >= 0) {
    const mn = RE_NUM.exec(t.slice(pos));
    if (mn) {
      qtd = numero(mn[1] || mn[2]); let resto = t.slice(pos + mn[0].length);
      for (const [u, re] of UNIDADES) { const mu = re.exec(resto); if (mu) { unidade = u; resto = resto.slice(mu[0].length); break; } }
      t = (t.slice(0, pos).replace(/[\s\-–—:(]+$/, '') + ' ' + resto).replace(/^\s*(de|do|da)\s+/, '').trim();
    }
  }
  // gramas além da medida caseira: "4 colheres de arroz (100 g)", "1 laranja (180 g de polpa)" → vale o peso
  const mp = /\([^)]*?(\d+(?:[.,]\d+)?)\s*(g|gr|gramas?|ml)\b[^)]*\)/.exec(t);
  const mg2 = mp || /(?:~|±|aprox\.?\s*)?(\d+(?:[.,]\d+)?)\s*(g|gr|gramas?|ml)\b\.?/.exec(t);
  if (mg2 && !/^(g|ml|kg|l)$/.test(unidade || '')) { gramasExplicitas = parseFloat(mg2[1].replace(',', '.')); t = t.slice(0, mg2.index) + ' ' + t.slice(mg2.index + mg2[0].length); }
  t = t.replace(/\s+/g, ' ').trim().replace(/^(de|do|da|dos|das)\s+/, '');
  const vontade = /a vontade|à vontade|livre/.test(t);
  const nome = t.replace(/\([^)]*\)/g, ' ').replace(RUIDO, ' ').replace(/[-–—:|;.,]+\s*$/, '').replace(/^[-–—:|;.,\s]+/, '').replace(/\s+/g, ' ').trim();
  const cands = nome ? buscar(nome, ix) : [];
  const top = cands[0];
  const ok = top && top.cob >= .5;
  const f = ok ? top.f : null;
  let g;
  if (gramasExplicitas) g = gramasExplicitas;
  else if (unidade) g = qtd * gramasPorUnidade(unidade, nome, f);
  else if (qtd >= 20) g = qtd;                          // "150 arroz": número grande sem medida = gramas
  else g = qtd * gramasPorUnidade('unidade', nome, f);
  if (vontade && !unidade && !gramasExplicitas) g = f ? f.por : 50;
  const absurdo = g > 1500;                             // provável erro de leitura: limita e pede conferência
  g = Math.max(1, Math.min(1500, Math.round(g)));
  const conf = !top ? 0 : top.cob >= .99 && !absurdo ? 2 : ok ? 1 : 0;
  return { raw, nome, g, f: f ? f.id : null, conf, cands: cands.map(c => c.f.id) };
}

// ---------- linha → alternativas → componentes ----------
// "150 g de peito de frango ou sassami" → 2 alternativas (a 2ª herda "150 g de")
// "100 g de banana + 100 g de mamão"    → 1 alternativa com 2 componentes
const RE_OU = /\s+(?:ou|or)\s+|\s+\/\s+|\s*\bou então\b\s*/i;
const RE_MAIS = /\s+\+\s+|\s+com\s+(?=(?:\d|um\b|uma\b|meia\b|meio\b|½))/i;
function prefixoQtd(texto) {
  const t = norm(texto).trim(), mn = RE_NUM.exec(t);
  if (!mn) return '';
  let resto = t.slice(mn[0].length), pre = mn[0];
  for (const [, re] of UNIDADES) { const mu = re.exec(resto); if (mu) { pre += mu[0]; resto = resto.slice(mu[0].length); break; } }
  if (!/\b(de|do|da)\s*$/.test(pre) && /^(?:de|do|da)\s/.test(resto)) pre += resto.match(/^(?:de|do|da)\s/)[0];
  return pre.replace(/\s*$/, ' ');
}
function alternativas(texto, ix) {
  let segs = [texto];
  if (RE_OU.test(texto)) segs = texto.split(RE_OU).flatMap((s, i, arr) => i < arr.length - 1 && /,/.test(s) ? s.split(/\s*,\s*/) : [s]);
  segs = segs.map(s => s.trim().replace(/[.;]+$/, '')).filter(s => /[a-z]{2,}/i.test(norm(s)));
  const pre = segs.length > 1 ? prefixoQtd(segs[0]) : '';
  return segs.map((s, i) => {
    const comTxt = i > 0 && pre && !RE_NUM.test(norm(s)) ? pre + s : s;
    return comTxt.split(RE_MAIS).map(c => c.trim()).filter(c => /[a-z]{2,}/i.test(norm(c))).map(c => lerItem(c, ix));
  }).filter(o => o.length);
}
// 1ª alternativa vira o item; as outras, substitutos (sem repetir: "frango ou sassami" dão o mesmo alimento)
const chaveOp = o => o.map(c => `${c.f || c.nome}:${c.g}`).join('+');
const comoItem = (opcoes) => {
  const vistos = new Set(), unicas = opcoes.filter(o => !vistos.has(chaveOp(o)) && vistos.add(chaveOp(o)));
  const [p, ...resto] = unicas;
  return { ...p[0], mais: p.slice(1), alts: resto.map(o => ({ ...o[0], mais: o.slice(1) })) };
};

// ---------- texto inteiro ----------
// Estrutura de plano de nutricionista: refeição → "Opção N" → grupos ("Proteína — escolher 1:", "Complementos:")
// → linhas. Grupo "escolher 1" vira 1 item com substitutos; grupo comum vira itens; "OU" sozinho numa linha
// transforma o grupo em escolha; "Frutas — escolher 1 porção" é lista citada por "1 porção de fruta da lista…".
const RE_ALT_LINHA = /^\s*(?:ou\s+|opcao\s*[:\-–—)]|substitui(?:cao|coes|r por)|substitutos?|trocar? por|alternativas?|variacao)\s*[:\-–—)]?\s*/;
const RE_OPCAO = /^opcao\s*(\d+)\s*(?:[—–\-:.)]\s*([^\d]*))?$/;
const RE_INSTR = /^(bater|preparar|temperar|consumir|evitar|beber|misturar|cozinhar|usar|utilizar|nao\b|prefira|tomar|ingerir|lavar|deixar|substituir o|todos os dias|plano alimentar)/;
function preprocessar(texto) {
  const out = [];
  for (let l of String(texto).replace(/\r/g, '').split('\n')) {
    l = l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!l) continue;
    const prev = out[out.length - 1];
    // quebra de linha do PDF no meio do item ("…lombo suíno" / "magro.")
    if (prev && /^[a-zà-ÿ]/.test(l) && !/\d/.test(l) && !/[.:;]$/.test(prev) && /\d/.test(prev)) { out[out.length - 1] = prev + ' ' + l; continue; }
    // vários itens na mesma linha: "1 pão francês (50 g). 2 fatias de pão…"
    out.push(...l.split(/\.\s+(?=\d)/).map(x => x.trim()).filter(Boolean));
  }
  return out;
}
function grupoDe(n) {
  const curto = n.length < 70 && !/^\d/.test(n);
  if (curto && /\bescolher\s+(1|um|uma)\b/.test(n)) return { tipo: /^frutas?\b/.test(n) && /porc(ao|oes)/.test(n) ? 'lista' : 'escolha' };
  if (curto && /:\s*$/.test(n) && !/\d\s*(g|ml)\b/.test(n)) return { tipo: 'todos' };
  return null;
}

function parseDieta(texto, foods) {
  const ix = indice(foods);
  const refeicoes = [], avisos = [], ignoradas = [];
  let ref = null, op = null, gr = null, fim = false;
  const novaOpcao = (nome) => { op = { n: nome, grupos: [] }; ref.opcoes.push(op); gr = null; };
  const grupo = (tipo, nome) => { if (!op) novaOpcao(''); gr = { tipo, nome, linhas: [] }; op.grupos.push(gr); return gr; };
  const linhaItens = (txt) => { if (!gr || gr.tipo === 'fechado') grupo('todos', ''); gr.linhas.push({ alts: alternativas(txt, ix) }); };

  for (const linha of preprocessar(texto)) {
    const n = norm(linha).replace(/^[\s#*•·\-–—>|]+/, '').trim();
    if (!n || !/[a-z]{2,}/.test(n)) continue;
    const cab = cabecalho(linha);
    if (cab) {
      fim = false;
      ref = refeicoes.find(r => r.n === cab.n);
      if (!ref) { ref = { n: cab.n, e: cab.e, hora: cab.hora, opcoes: [] }; refeicoes.push(ref); }
      op = ref.opcoes[ref.opcoes.length - 1] || null; gr = null;
      if (cab.resto) cab.resto.split(/\s*[;,+]\s*(?=\S)/).forEach(linhaItens);
      continue;
    }
    if (SECAO_FIM.test(n)) { fim = true; continue; }
    if (!ref || fim) { ignoradas.push(linha); continue; }
    const mo = RE_OPCAO.exec(n);
    if (mo) {
      const tit = linha.replace(/^[\s*•·\-–—>|]+/, '').trim();
      if (op && !op.n && !op.grupos.some(g => g.linhas.length)) { op.n = tit; gr = null; } else novaOpcao(tit);
      continue;
    }
    const g = grupoDe(n);
    if (g) { grupo(g.tipo, linha.replace(/[:\s]+$/, '')); continue; }
    if (n === 'ou') { if (gr) gr.ou = true; continue; }
    if (/\blista\b/.test(n) && /frut/.test(n)) { if (!gr || gr.tipo !== 'todos') grupo('todos', ''); gr.linhas.push({ ref: 'fruta', raw: linha }); continue; }
    if (/^acrescentar\b/.test(n)) {
      // "Acrescentar alface, tomate e cenoura ralada." → itens à vontade num grupo próprio
      const resto = linha.replace(/^\s*acrescentar\s*:?\s*/i, '').replace(/[.]$/, '');
      if (/\bse desejar\b/.test(n) || !resto) { if (!resto) grupo('todos', 'Acrescentar'); continue; }
      grupo('todos', 'Acrescentar');
      (/\d/.test(resto) ? [resto] : resto.split(/\s*,\s*|\s+e\s+/)).forEach(x => linhaItens(/\d|vontade/.test(x) ? x : x + ' à vontade'));
      gr.tipo = 'todos'; gr = { tipo: 'fechado' };
      continue;
    }
    if (RE_INSTR.test(n) || (/\bse desejar\b/.test(n) && !/\d/.test(n))) { ignoradas.push(linha); continue; }
    const corpo = linha.replace(/^[\s*•·\-–—>|]+/, '').replace(/^\d+[.)]\s+(?=\D)/, '');
    const alt = RE_ALT_LINHA.exec(norm(corpo));
    const ultima = gr?.linhas?.filter(l => l.alts).at(-1);
    if (alt && ultima) { ultima.alts.push(...alternativas(corpo.slice(alt[0].length), ix)); continue; }
    if (corpo.length > 120 && !/\d/.test(corpo)) { ignoradas.push(linha); continue; }
    if (/vontade/.test(n) && !/\d/.test(n) && /\s+e\s+/.test(n)) {   // "Alface e tomate à vontade"
      const nomes = corpo.replace(/,?\s*(a|à) vontade.*$/i, '').split(/\s*,\s*|\s+e\s+/);
      if (nomes.length > 1 && nomes.every(x => x.split(' ').length <= 3)) { nomes.forEach(x => linhaItens(x + ' à vontade')); continue; }
    }
    linhaItens(corpo);
  }

  // listas citadas ("fruta da lista abaixo") e montagem dos itens de cada opção
  const listas = refeicoes.flatMap(r => r.opcoes.flatMap(o => o.grupos)).filter(g => g.tipo === 'lista');
  const usadas = new Set();
  const listaPara = chave => { const l = listas.find(g => norm(g.nome).includes(chave)) || listas[0]; if (l) usadas.add(l); return l; };
  const opcoesDe = g => g.linhas.flatMap(l => l.alts || []);
  for (const r of refeicoes) {
    for (const o of r.opcoes) {
      o.itens = [];
      for (const g of o.grupos) {
        if (g.tipo === 'lista') continue;
        if (g.tipo === 'escolha' || g.ou) { const ops = g.linhas.flatMap(l => l.ref ? opcoesDe(listaPara('frut') || { linhas: [] }) : l.alts); if (ops.length) o.itens.push(comoItem(ops)); continue; }
        for (const l of g.linhas) {
          if (l.ref) { const lst = listaPara('frut'); if (lst && opcoesDe(lst).length) o.itens.push(comoItem(opcoesDe(lst))); else avisos.push(`"${l.raw}" cita uma lista que não encontrei.`); continue; }
          if (!l.alts.length) continue;
          if (l.alts.length === 1) l.alts[0].forEach(c => o.itens.push({ ...c, mais: [], alts: [] }));   // "pão com manteiga" → 2 itens
          else o.itens.push(comoItem(l.alts));
        }
      }
    }
    // lista que ninguém citou vira grupo de escolha normal onde apareceu
    for (const o of r.opcoes) for (const g of o.grupos) if (g.tipo === 'lista' && !usadas.has(g) && opcoesDe(g).length) o.itens.push(comoItem(opcoesDe(g)));
    r.opcoes = r.opcoes.filter(o => o.itens.length).map((o, i) => ({ n: o.n || (r.opcoes.length > 1 ? `Opção ${i + 1}` : ''), itens: o.itens }));
    r.itens = r.opcoes[0]?.itens || [];
  }
  const rs = refeicoes.filter(x => x.itens.length);
  if (!rs.length) avisos.push('Não encontrei títulos de refeição (Café da manhã, Almoço, Jantar…). Confira se o arquivo tem texto e os nomes das refeições.');
  const multi = rs.filter(r => r.opcoes.length > 1).length;
  if (multi) avisos.push(`${multi} ${multi === 1 ? 'refeição tem' : 'refeições têm'} mais de uma opção no plano. Todas serão guardadas; escolha com qual começar (dá para trocar depois na refeição).`);
  const todos = rs.flatMap(r => r.opcoes.flatMap(o => o.itens.flatMap(i => [i, ...i.mais, ...i.alts.flatMap(a => [a, ...a.mais])])));
  const semMatch = todos.filter(i => !i.f).length;
  if (semMatch) avisos.push(`${semMatch} ${semMatch === 1 ? 'item não foi reconhecido' : 'itens não foram reconhecidos'} na base. Escolha manualmente ou deixe de fora.`);
  return { refeicoes: rs, avisos, ignoradas };
}

// ---------- arquivos (navegador) ----------
// progresso: função opcional que recebe uma frase curta ("Lendo foto… 40%")
async function textoDoArquivo(file, progresso) {
  const nome = (file.name || '').toLowerCase();
  if (/\.(txt|md|csv|text)$/.test(nome) || /^text\//.test(file.type)) return file.text();
  if (/\.docx$/.test(nome)) return textoDocx(await file.arrayBuffer());
  if (/\.pdf$/.test(nome) || file.type === 'application/pdf') return textoPdf(await file.arrayBuffer(), progresso);
  if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|bmp|gif|heic)$/.test(nome)) {
    if (/heic/.test(file.type + nome)) throw 'Foto em HEIC (iPhone) não abre no navegador. Envie como JPG ou tire a foto pelo botão "Fotografar".';
    return ocr([file], progresso);
  }
  if (/\.doc$/.test(nome)) throw 'Arquivo .doc antigo não é suportado. Salve como .docx ou PDF no Word e tente de novo.';
  throw 'Formato não suportado. Use foto, PDF, DOCX ou TXT.';
}

// ---------- foto: OCR no próprio aparelho com Tesseract.js (baixado sob demanda, modelo em português) ----------
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let tessP = null;
function carregarTesseract() {
  if (root.Tesseract) return Promise.resolve(root.Tesseract);
  return tessP ||= new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = TESS; s.async = true;
    s.onload = () => ok(root.Tesseract);
    s.onerror = () => { tessP = null; s.remove(); falha('Para ler foto preciso de internet na primeira vez (o leitor de imagem é baixado sob demanda).'); };
    document.head.appendChild(s);
  });
}
// foto do celular: corrige a rotação (EXIF), põe o lado maior em ~2000 px, cinza com contraste
async function prepararImagem(img) {
  if (img instanceof HTMLCanvasElement) return img;
  let bmp;
  try { bmp = await createImageBitmap(img, { imageOrientation: 'from-image' }); } catch { throw 'Não consegui abrir a imagem. Envie em JPG ou PNG.'; }
  const k = Math.min(3, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.filter = 'grayscale(1) contrast(1.4)'; ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c;
}
async function ocr(imagens, progresso = () => {}) {
  const T = await (progresso('Baixando leitor de foto…'), carregarTesseract());
  let pagina = 0;
  const w = await T.createWorker('por', 1, { logger: m => {
    if (m.status === 'recognizing text') progresso(`Lendo foto${imagens.length > 1 ? ` ${pagina}/${imagens.length}` : ''}… ${Math.round(m.progress * 100)}%`);
    else if (/load|initializ/.test(m.status)) progresso('Preparando leitor de foto (só na 1ª vez demora)…');
  } });
  try {
    const out = [];
    for (const img of imagens) { pagina++; out.push((await w.recognize(await prepararImagem(img))).data.text); }
    const txt = limparOCR(out.join('\n'));
    if (!/[a-z]{3,}/i.test(txt)) throw 'Não encontrei texto na imagem. Se for foto, tente com mais luz, sem sombra e com a folha inteira no enquadramento.';
    return txt;
  } finally { await w.terminate(); }
}
// erros típicos de OCR em plano alimentar: marcador lido como letra, O/l no lugar de 0/1, "07;00"
function limparOCR(txt) {
  return txt.split('\n').map(l => l
    .replace(/^\s*[«»°•·*©®~>|_—–-]+\s*/, '')
    .replace(/^\s*[eoa]\s+(?=\d)/, '')
    .replace(/^(\d{2,3})[89](?=\s+(?:de|do|da)\s)/, '$1g')   // "1208 de frango": o "g" de "120g" lido como 8
    .replace(/(?<![A-Za-zÀ-ÿ])([\dOoIl|]{1,4})(?=\s?(?:g|gr|ml|kg)\b)/g, (m, n) => /\d/.test(n) ? n.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1') : m)
    .replace(/\b(\d{1,2})\s*[;.,]\s*(\d{2})\s*(?=h\b|$|\)|\s*[-–—])/g, '$1:$2')
    .replace(/\s{2,}/g, ' ').trim()
  ).join('\n');
}

// DOCX = ZIP. Leitor mínimo de ZIP com DecompressionStream (nativo do navegador), sem biblioteca.
async function textoDocx(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw 'O arquivo DOCX parece corrompido.';
  let p = dv.getUint32(eocd + 16, true); const total = dv.getUint16(eocd + 10, true);
  const dec = new TextDecoder();
  for (let k = 0; k < total; k++) {
    const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
    const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nome = dec.decode(u8.subarray(p + 46, p + 46 + ln));
    if (nome === 'word/document.xml') {
      const ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const dados = u8.subarray(ini, ini + tam);
      let xml;
      if (metodo === 0) xml = dec.decode(dados);
      else if (metodo === 8) xml = await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      else throw 'Compressão do DOCX não suportada.';
      return xmlParaTexto(xml);
    }
    p += 46 + ln + le + lc;
  }
  throw 'Não achei o texto dentro do DOCX.';
}
function xmlParaTexto(xml) {
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, '\t')
    .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

// PDF digital: pdf.js (Mozilla) carregado sob demanda; junta os pedaços de texto por linha (mesmo y)
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
async function textoPdf(buf, progresso) {
  let pdfjs;
  try { pdfjs = await import(PDFJS + 'pdf.min.mjs'); } catch { throw 'Para ler PDF preciso de internet na primeira vez (o leitor de PDF é baixado sob demanda).'; }
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const items = (await (await doc.getPage(i)).getTextContent()).items.filter(it => 'str' in it);
    const linhas = [];
    for (const it of items) {
      const y = it.transform[5], x = it.transform[4];
      let l = linhas.find(l => Math.abs(l.y - y) < 3);
      if (!l) linhas.push(l = { y, partes: [] });
      l.partes.push({ x, s: it.str });
      if (it.hasEOL) l.eol = true;
    }
    linhas.sort((a, b) => b.y - a.y).forEach(l => out.push(l.partes.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ')));
  }
  const txt = out.join('\n');
  if (/[a-z]{3,}/i.test(txt)) return txt;
  // PDF escaneado (só imagem): desenha cada página e passa pelo OCR
  if (doc.numPages > 6) throw 'Esse PDF é escaneado e tem muitas páginas. Envie só as páginas do plano (até 6) ou fotos delas.';
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    paginas.push(c);
  }
  return ocr(paginas, progresso);
}

const API = { parseDieta, lerItem, buscar, indice, cabecalho, textoDoArquivo, xmlParaTexto, numero, limparOCR };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Importar = API;
})(typeof window !== 'undefined' ? window : globalThis);
