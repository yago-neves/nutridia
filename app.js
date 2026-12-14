'use strict';
/* NutriDia — gerenciador de refeições e calorias (PWA, dados locais por usuário) */

// ---------- utilitários ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const r0 = n => Math.round(n);
const r1 = n => Math.round(n * 10) / 10;
const pad = n => String(n).padStart(2, '0');
const hojeKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutos = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const LS = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};

const K_USERS = 'nd:users', K_SESS = 'nd:sess';
const ATIV = { 1.2: 'Sedentário', 1.375: 'Leve (1–3x/sem)', 1.55: 'Moderado (3–5x/sem)', 1.725: 'Intenso (6–7x/sem)', 1.9: 'Atleta' };
const OBJ = { '-500': 'Perder peso', '0': 'Manter peso', '300': 'Ganhar massa' };
const EMOJIS_REF = ['☕', '🍎', '🍽️', '🥪', '🌙', '🥗', '🍳', '🥤', '🍌', '🏋️'];

let user = null, S = null;
let route = { tab: 'inicio', meal: null, addTo: null };
let cat = 'todos', q = '';
let sheet = null;

// ---------- autenticação (local, senha com PBKDF2) ----------
async function pbkdf2(senha, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 120000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function registrar(nome, email, senha) {
  email = email.trim().toLowerCase(); nome = nome.trim();
  if (!nome) throw 'Informe seu nome.';
  if (!/^\S+@\S+\.\S+$/.test(email)) throw 'E-mail inválido.';
  if (senha.length < 6) throw 'A senha precisa ter ao menos 6 caracteres.';
  const users = LS.get(K_USERS, {});
  if (users[email]) throw 'Já existe uma conta com esse e-mail.';
  const salt = uid() + uid();
  users[email] = { nome, salt, hash: await pbkdf2(senha, salt) };
  LS.set(K_USERS, users);
  LS.set('nd:data:' + email, novoUsuario(nome));
  entrarComo(email);
}
async function login(email, senha) {
  email = email.trim().toLowerCase();
  const u = LS.get(K_USERS, {})[email];
  if (!u || (await pbkdf2(senha, u.salt)) !== u.hash) throw 'E-mail ou senha incorretos.';
  entrarComo(email);
}
function entrarComo(email) {
  user = email; LS.set(K_SESS, email); idx = null;
  S = LS.get('nd:data:' + email, null) || novoUsuario(LS.get(K_USERS, {})[email]?.nome || 'Você');
  S.meals.forEach(ligarOpcao); limparTemporarias();
  route = { tab: 'inicio', meal: null, addTo: null };
  render(); iniciarLembretes();
}
function sair() { localStorage.removeItem(K_SESS); user = null; S = null; closeSheet(); renderAuth('entrar'); }
// Refeição com várias opções do plano: m.opcoes = [{ id, n, items }], m.op = índice da opção em uso.
// m.items é sempre O MESMO array de m.opcoes[m.op].items (o resto do app só enxerga m.items).
// Ao salvar, m.items é omitido nessas refeições para não duplicar; ao carregar, ligarOpcao refaz o vínculo.
function ligarOpcao(m) {
  if (!m.opcoes?.length) { delete m.opcoes; delete m.op; m.items ||= []; return m; }
  m.op = Math.min(Math.max(0, m.op | 0), m.opcoes.length - 1);
  m.items = m.opcoes[m.op].items;
  return m;
}
function setItems(m, arr) { m.items = arr; if (m.opcoes) m.opcoes[m.op].items = arr; }
const save = () => (atualizarRegistrosHoje(), localStorage.setItem('nd:data:' + user, JSON.stringify(S, function (k, v) { return k === 'items' && Array.isArray(this.opcoes) ? undefined : v; })));

function novoUsuario(nome) {
  const perfil = { nome, sexo: 'f', idade: 30, peso: 70, altura: 165, ativ: 1.375, obj: -500 };
  perfil.meta = calcMeta(perfil);
  const m = (n, e, hora) => ({ id: uid(), n, e, hora, notif: true, items: [] });
  return {
    perfil, custom: [], log: {},
    meals: [m('Café da manhã', '☕', '07:00'), m('Lanche da manhã', '🍎', '10:00'), m('Almoço', '🍽️', '12:30'), m('Lanche da tarde', '🥪', '16:00'), m('Jantar', '🌙', '19:30')],
  };
}
// Mifflin-St Jeor × fator de atividade + ajuste do objetivo
function calcMeta(p) {
  const tmb = 10 * p.peso + 6.25 * p.altura - 5 * p.idade + (p.sexo === 'm' ? 5 : -161);
  return Math.max(1200, Math.round((tmb * p.ativ + Number(p.obj)) / 10) * 10);
}

// ---------- alimentos e cálculo ----------
const allFoods = () => FOODS.concat(S.custom);
const offCache = new Map();          // resultados do Open Food Facts ainda não salvos
let idx = null;                      // índice id → alimento (zerar quando S.custom mudar)
const food = id => (idx ||= new Map(allFoods().map(f => [f.id, f]))).get(id) || offCache.get(id)
  || { id, n: 'Alimento removido', e: '❔', g: 'meus', k: 0, p: 0, c: 0, f: 0, por: 100 };
const fonte = f => f.src === 'Open Food Facts' ? `Open Food Facts${f.marca ? ' · ' + f.marca : ''}` : f.src === 'USDA' ? 'USDA FoodData Central' : f.src === 'Rótulo' ? 'Média de rótulos (lista complementar), confira a embalagem' : f.mine ? 'Cadastrado por você' : 'TACO · NEPA/UNICAMP';
// substitutos: mesmo grupo, perfil de macros parecido (fração de kcal vinda de P/C/G) e mesmo preparo
function substitutos(f, n = 8) {
  const perfil = x => { const k = x.k || 1; return [x.p * 4 / k, x.c * 4 / k, x.f * 9 / k]; };
  const prep = x => /cozid|grelhad|assad|frit|cru|refogad/.exec(semAcento(x.n))?.[0];
  const seco = x => /\bpo\b|em po|farinha|flocos|desidratad|\bseca?\b/.test(semAcento(x.n));
  // fora de frutas/verduras, só cru substitui cru (pão ou arroz cozido nunca viram macarrão cru)
  const pf = perfil(f), pr = prep(f), cruOk = pr === 'cru' || f.g === 'fruta' || f.g === 'veg';
  const pool = allFoods().filter(x => x.id !== f.id && x.k > 0 && (f.g === 'mercado' || x.g === f.g)
    && (cruOk || prep(x) !== 'cru') && (seco(f) || !seco(x)));
  return pool.map(x => {
    const px = perfil(x); let d = Math.hypot(px[0] - pf[0], px[1] - pf[1], px[2] - pf[2]);
    d += .35 * Math.abs(Math.log(x.k / (f.k || 1)));  // densidade calórica parecida → porção parecida
    if (pr && prep(x) !== pr) d += .15;
    if (semAcento(x.n).split(',')[0] === semAcento(f.n).split(',')[0]) d += .1; // prefere variedade (não só "Arroz, …")
    return [d, x];
  }).sort((a, b) => a[0] - b[0]).slice(0, n).map(a => a[1]);
}
const nutr = (f, g) => ({ k: f.k * g / 100, p: f.p * g / 100, c: f.c * g / 100, f: f.f * g / 100 });
// item (ou substituto) pode ser combinação: principal + "mais" ("90 g de arroz + 80 g de feijão")
const partes = it => [{ f: it.f, g: it.g }, ...(it.mais || [])];
const nutrItem = it => partes(it).reduce((a, x) => { const n = nutr(food(x.f), x.g); a.k += n.k; a.p += n.p; a.c += n.c; a.f += n.f; return a; }, { k: 0, p: 0, c: 0, f: 0 });
const somar = items => items.reduce((a, it) => { const n = nutrItem(it); a.k += n.k; a.p += n.p; a.c += n.c; a.f += n.f; return a; }, { k: 0, p: 0, c: 0, f: 0 });
const nomeCombo = it => partes(it).map(x => food(x.f).n).join(' + ');
// gramas do substituto com as mesmas calorias
const equiv = (de, g, para) => para.k > 0 ? Math.max(5, Math.round(g * de.k / para.k / 5) * 5) : para.por;
const macroTxt = n => `P ${r1(n.p)}g · C ${r1(n.c)}g · G ${r1(n.f)}g`;
const thumb = (f, cls = '') => `<div class="thumb ${cls}" style="background:${GRUPOS[f.g]?.cor || '#f1f5f9'}"><span>${esc(f.e || '🍽️')}</span>${f.img ? `<img src="${esc(f.img)}" alt="" style="position:absolute;inset:0" onerror="this.remove()">` : ''}</div>`;

const meal = id => S.meals.find(m => m.id === id);
const ordenadas = () => [...S.meals].sort((a, b) => minutos(a.hora) - minutos(b.hora));
const feita = id => { const v = S.log[hojeKey()]?.[id]; return !!v && !v.pulada; };
// S.log[dia][refeição] = retrato do que foi comido: { n, op, opId, k, p, c, f }.
// Registros antigos eram só `true`: valem pelos itens atuais da refeição (melhor estimativa).
const opCurta = n => (n || '').split(/\s+[—–·-]\s+/)[0];
const registro = m => {
  const o = m.opcoes?.[m.op], t = somar(m.items);
  return { n: m.n, op: o ? (o.n || `Opção ${m.op + 1}`) : null, opId: o?.id || null, k: r0(t.k), p: +t.p.toFixed(1), c: +t.c.toFixed(1), f: +t.f.toFixed(1) };
};
const lerRegistro = (v, id) => v && typeof v === 'object' ? v : (meal(id) ? registro(meal(id)) : { n: 'Refeição apagada', op: null, k: 0, p: 0, c: 0, f: 0 });
const consumoDia = key => Object.entries(S.log[key] || {}).map(([id, v]) => lerRegistro(v, id))
  .reduce((a, r) => ({ k: a.k + r.k, p: a.p + r.p, c: a.c + r.c, f: a.f + r.f }), { k: 0, p: 0, c: 0, f: 0 });
const consumoHoje = () => consumoDia(hojeKey());
// hoje acompanha as edições (trocar opção, mudar gramas); dias passados ficam congelados
function atualizarRegistrosHoje() {
  const dia = S.log?.[hojeKey()]; if (!dia) return;
  for (const id of Object.keys(dia)) { const m = meal(id); if (m && !dia[id]?.pulada) dia[id] = registro(m); }
}

// ---------- refeição pulada → combinada na próxima (regras em combinar.js) ----------
// Pulada: S.log[hoje][id] = { n, pulada: true, cobertaPor, k: 0… } (não soma calorias, não conta como feita).
// Reforço: opção temporária na refeição-alvo { temp: dia, volta: opção anterior, simples, cobre: [nomes] }.
// No dia seguinte limparTemporarias() remove a opção e a refeição volta ao normal; o histórico guarda o retrato.
const pulada = id => !!S.log[hojeKey()]?.[id]?.pulada;
// refeições que ainda vão acontecer hoje (horário não passou há mais de 30 min), depois de m
const seguintes = m => ordenadas().filter(x => x.id !== m.id && minutos(x.hora) > minutos(m.hora) && minutos(x.hora) >= agoraMin() - 30 && !feita(x.id) && !pulada(x.id) && x.items.length);
let CB = null;
const combinador = () => (CB ||= Combinar.criar(food));
function limparTemporarias() {
  let mudou = false;
  for (const m of S.meals) {
    const k = m.opcoes?.findIndex(o => o.temp && o.temp !== hojeKey()) ?? -1;
    if (k < 0) continue;
    const o = m.opcoes[k]; m.opcoes.splice(k, 1); mudou = true;
    if (m.op === k) m.op = Math.min(o.volta ?? 0, m.opcoes.length - 1); else if (m.op > k) m.op--;
    if (o.simples && m.opcoes.length === 1) { m.items = m.opcoes[0].items; delete m.opcoes; }
    ligarOpcao(m);
  }
  if (mudou) save();
}
// candidata a aviso na Início: passou 1 h do horário, não feita, não pulada, há refeição depois
function refeicaoPerdida() {
  const dispensadas = S.dispensa?.dia === hojeKey() ? S.dispensa.ids : [];
  // a mais recente primeiro: às 20h pergunta pelo Lanche das 17h, não pelo Café das 8h
  return ordenadas().reverse().find(m => m.items.length && !feita(m.id) && !pulada(m.id) && !dispensadas.includes(m.id)
    && minutos(m.hora) + 60 <= agoraMin() && seguintes(m).length);
}
let comb = null;
function openCombinar(perdidaId, alvoId) {
  const m = meal(perdidaId), alvos = seguintes(m);
  if (!alvos.length) return toast('Não há refeição depois desta hoje para juntar');
  const alvo = alvos.find(x => x.id === alvoId) || alvos[0];
  comb = { m, alvo, plano: combinador().planejar({ n: m.n, items: m.items }, { n: alvo.n, items: alvo.items }) };
  const html = combinarHtml();
  if (sheet?.type === 'combinar') updateSheet(html); else { sheet = { type: 'combinar' }; openSheet(html); }
}
function combinarHtml() {
  const { m, alvo, plano: P } = comb, alvos = seguintes(m);
  const pc = (a, b) => b > 0 ? Math.min(100, r0(a / b * 100)) : 100;
  const linha = x => x.tipo === 'novo'
    ? `<li><b>+ ${esc(x.nome)}</b> ${x.g} g${x.mais.map(c => ` + ${esc(c.nome)} ${c.g} g`).join('')} <small class="muted">(do ${esc(x.de)})</small></li>`
    : `<li>${esc(x.nome)}: ${x.de} → <b>${x.para} g</b>${x.mais.map(c => ` + ${esc(c.nome)}: ${c.de} → <b>${c.para} g</b>`).join('')}</li>`;
  return `
  <div class="sh-body">
    <div class="pad row"><h2 class="grow">Juntar refeições</h2><button type="button" class="icon-btn" data-a="closeSheet" aria-label="Fechar">✕</button></div>
    <div class="pad" style="padding-top:0">
      <p class="muted">Você pulou ${esc(m.e)} <b>${esc(m.n)}</b> (${r0(P.perdida.k)} kcal, ${r0(P.perdida.p)} g de proteína). O app reforça a próxima refeição <b>só hoje</b>, sem mudar o seu plano.</p>
      ${alvos.length > 1 ? `<label class="row imp-op" style="margin-top:12px"><small>Cobrir no</small><select class="input imp-sel" data-in="combAlvo">${alvos.map(x => `<option value="${x.id}" ${x.id === alvo.id ? 'selected' : ''}>${esc(x.n)} · ${esc(x.hora)}</option>`).join('')}</select></label>` : ''}
      <div class="comb-res">
        <div><small>${esc(alvo.n)}</small><b>${r0(P.antes.k)} → ${r0(P.depois.k)} kcal</b></div>
        <div><small>Proteína</small><b>${r0(P.antes.p)} → ${r0(P.depois.p)} g</b></div>
      </div>
      <p style="margin:4px 0 10px">Cobre <b>${pc(P.cobre.p, P.perdida.p)}%</b> da proteína e <b>${pc(P.cobre.k, P.perdida.k)}%</b> das calorias do ${esc(m.n)}.</p>
      ${P.mudancas.length ? `<ul class="comb-l">${P.mudancas.map(linha).join('')}</ul>` : `<p class="muted">Não deu para reforçar: ${esc(alvo.n)} já está no limite.</p>`}
      ${P.foraK > 20 ? `<p class="muted" style="font-size:13px">${P.foraK} kcal ficaram de fora para o ${esc(alvo.n)} não passar de ${P.teto} kcal.</p>` : ''}
      <p class="muted" style="font-size:12px;margin-top:12px">Regra: primeiro repõe a proteína, depois o carboidrato e por fim a fruta. Cada alimento vai no máximo ao dobro, e a refeição no máximo a 1,5× o normal (ou +300 kcal), nunca acima de 1.100 kcal. Salada e legumes não mudam. É uma estimativa: combine com sua nutricionista quanto pode ir numa refeição só.</p>
    </div>
  </div>
  <div class="sh-foot">
    <button class="btn ghost sm" data-a="closeSheet" style="height:48px">Cancelar</button>
    <button class="btn" data-a="combAplicar" ${P.mudancas.length ? '' : 'disabled'}><span class="sp"><span>Usar no ${esc(alvo.n)} hoje</span><span>${r0(P.depois.k)} kcal</span></span></button>
  </div>`;
}
function aplicarCombinacao() {
  const { m, alvo, plano: P } = comb, k = hojeKey();
  const itens = P.itens.map(it => ({ ...it, id: uid() }));
  const atual = alvo.opcoes?.[alvo.op];
  if (atual?.temp === k) {                       // já reforçada hoje: acumula
    atual.items = itens; atual.cobre = [...(atual.cobre || []), m.n];
    atual.n = `Reforçada · cobre ${atual.cobre.join(' e ')}`;
  } else {
    const simples = !alvo.opcoes;
    if (simples) alvo.opcoes = [{ id: uid(), n: 'Normal', items: alvo.items }];
    alvo.opcoes.push({ id: uid(), n: `Reforçada · cobre ${m.n}`, items: itens, temp: k, volta: simples ? 0 : alvo.op, simples, cobre: [m.n] });
    alvo.op = alvo.opcoes.length - 1;
  }
  ligarOpcao(alvo);
  (S.log[k] ||= {})[m.id] = { n: m.n, pulada: true, cobertaPor: alvo.n, k: 0, p: 0, c: 0, f: 0 };
  save(); closeSheet(); comb = null; irPara({ meal: alvo.id });
  toast(`${alvo.n} reforçado para cobrir o ${m.n}`);
}
const diaTxt = key => new Date(key + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
const diasAtras = n => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return hojeKey(d); });

// ---------- render ----------
function render() {
  if (!user) return renderAuth('entrar');
  limparTemporarias();                 // virou o dia com o app aberto: reforço de ontem sai
  let html;
  if (route.meal && meal(route.meal)) html = viewMeal(meal(route.meal));
  else if (route.tab === 'alimentos') html = viewAlimentos();
  else if (route.tab === 'perfil') html = viewPerfil();
  else html = viewInicio();
  $('#app').innerHTML = html + navHtml();
  if (route.tab === 'alimentos' && !route.meal) renderMenu();
  const on = $('.op-chips .chip.on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 16;   // opção em uso sempre visível
}

function navHtml() {
  const b = (t, i, l) => `<button data-a="tab" data-t="${t}" class="${route.tab === t && !route.meal ? 'on' : ''}"><span class="ni">${i}</span>${l}</button>`;
  return `<nav class="nav">${b('inicio', '🏠', 'Início')}${b('alimentos', '🔎', 'Alimentos')}${b('perfil', '👤', 'Perfil')}</nav>`;
}

function renderAuth(mode) {
  const criar = mode === 'criar';
  $('#app').innerHTML = `
  <div class="auth-hero">
    <span class="float" style="left:8%;top:18%">🥑</span><span class="float" style="right:10%;top:12%">🍓</span>
    <span class="float" style="left:16%;bottom:16%">🥦</span><span class="float" style="right:14%;bottom:22%">🍗</span>
    <div class="logo">NutriDia</div>
    <p style="opacity:.92;margin-top:4px">Sua dieta, refeição por refeição</p>
  </div>
  <div class="auth-card">
    <div class="tabs-auth">
      <button data-a="authTab" data-m="entrar" class="${criar ? '' : 'on'}">Entrar</button>
      <button data-a="authTab" data-m="criar" class="${criar ? 'on' : ''}">Criar conta</button>
    </div>
    <form data-form="auth" data-mode="${mode}" autocomplete="on">
      ${criar ? `<label class="field"><span>Nome</span><input class="input" name="nome" autocomplete="name" required></label>` : ''}
      <label class="field"><span>E-mail</span><input class="input" name="email" type="email" autocomplete="email" required></label>
      <label class="field"><span>Senha</span><input class="input" name="senha" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" minlength="6" required></label>
      <div class="err" id="err"></div>
      <button class="btn" type="submit">${criar ? 'Criar conta' : 'Entrar'}</button>
    </form>
    <p class="muted" style="text-align:center;margin-top:14px;font-size:12px">Seus dados ficam salvos neste aparelho.</p>
  </div>`;
}

function viewInicio() {
  const p = S.perfil, meals = ordenadas(), dia = consumoHoje();
  const plano = somar(meals.flatMap(m => m.items));
  const C = 2 * Math.PI * 42, pct = Math.min(1, dia.k / p.meta);
  const alvo = { p: p.meta * .25 / 4, c: p.meta * .5 / 4, f: p.meta * .25 / 9 };
  const bar = (l, v, a) => `<div class="macro"><small><span>${l}</span><span>${r0(v)}/${r0(a)}g</span></small><div class="bar"><i style="width:${Math.min(100, v / a * 100)}%"></i></div></div>`;
  const restam = p.meta - dia.k;
  const prox = meals.find(m => !feita(m.id) && !pulada(m.id) && minutos(m.hora) >= agoraMin() - 30);
  const perdida = refeicaoPerdida(), alvoP = perdida && seguintes(perdida)[0];
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  const rows = meals.map(m => {
    const t = somar(m.items), ok = feita(m.id);
    const badge = ok ? '<span class="badge ok">✓ Feita</span>' : pulada(m.id) ? '<span class="badge off">Pulada</span>' : m === prox ? '<span class="badge next">Próxima</span>' : minutos(m.hora) < agoraMin() ? '<span class="badge off">Pendente</span>' : '';
    return `<button class="meal" data-a="openMeal" data-m="${m.id}">
      <div class="lg">${esc(m.e)}</div>
      <div class="grow">
        <div class="row"><h3 class="ell grow">${esc(m.n)}</h3>${badge}</div>
        <div class="meta">${m.notif ? '🔔' : '🔕'} ${esc(m.hora)}<span class="dot"></span>${m.items.length} ${m.items.length === 1 ? 'item' : 'itens'}<span class="dot"></span><span class="kcal">${r0(t.k)} kcal</span>${m.opcoes ? `<span class="dot"></span><span class="opn">${esc((m.opcoes[m.op].n || '').split(/\s+[—–-]\s+/)[0] || `Opção ${m.op + 1}`)} de ${m.opcoes.length}</span>` : ''}</div>
      </div></button>`;
  }).join('');

  return `
  <div class="top">
    <button class="addr grow" data-a="tab" data-t="perfil" style="text-align:left">Meta diária<b>${p.meta} kcal <i>▼</i></b></button>
    <button class="icon-btn" data-a="notifTest" title="Testar lembrete">🔔</button>
  </div>
  <div class="pad" style="padding-top:4px;padding-bottom:6px">
    <button class="search" data-a="tab" data-t="alimentos" style="width:100%">🔍 <span>Buscar alimentos</span></button>
  </div>
  <div class="banner">
    <div class="ring">
      <svg width="96" height="96"><circle cx="48" cy="48" r="42" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="9"/>
      <circle cx="48" cy="48" r="42" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/></svg>
      <div class="c"><div><b>${r0(dia.k)}</b><br><small>de ${p.meta}</small></div></div>
    </div>
    <div class="macros">
      <div style="font-weight:800;font-size:16px">${restam >= 0 ? `Restam ${r0(restam)} kcal` : `${r0(-restam)} kcal acima`}</div>
      ${bar('Proteína', dia.p, alvo.p)}${bar('Carboidrato', dia.c, alvo.c)}${bar('Gordura', dia.f, alvo.f)}
    </div>
  </div>
  <p class="muted" style="padding:6px 16px 0">${esc(hoje[0].toUpperCase() + hoje.slice(1))} · planejado ${r0(plano.k)} kcal</p>
  <div class="sec-t"><h2>Categorias</h2></div>
  <div class="cats">${Object.entries(GRUPOS).map(([k, g]) => `<button class="cat" data-a="cat" data-c="${k}"><div class="ci" style="background:${g.cor}">${g.e}</div>${g.nome}</button>`).join('')}</div>
  ${perdida ? `<div class="card comb-av">
    <h3>${esc(perdida.e)} Pulou o ${esc(perdida.n)} (${esc(perdida.hora)})?</h3>
    <p class="muted" style="margin:4px 0 10px">Dá para cobrir no ${esc(alvoP.n)}: o app reforça a refeição só hoje, priorizando a proteína.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-a="combinar" data-m="${perdida.id}">Juntar no ${esc(alvoP.n)}</button>
      <button class="btn ghost sm" data-a="toggleFeita" data-m="${perdida.id}">Comi sim</button>
      <button class="link" data-a="dispensar" data-m="${perdida.id}" style="font-size:13px">Agora não</button></div>
  </div>` : ''}
  <div class="sec-t"><h2>Suas refeições</h2><span class="row" style="gap:14px"><button class="link" data-a="importar">📄 Importar dieta</button><button class="link" data-a="editMeal">+ Nova</button></span></div>
  ${rows || `<div class="empty"><div class="big">🍽️</div>Nenhuma refeição. Crie a primeira ou importe o plano do seu nutricionista.</div>`}
  <div style="height:16px"></div>`;
}

function viewMeal(m) {
  const t = somar(m.items), ok = feita(m.id);
  // histórico desta refeição: [dia, registro] dos últimos 30 dias, mais recente primeiro
  const hist = diasAtras(30).filter(d => S.log[d]?.[m.id]).map(d => [d, lerRegistro(S.log[d][m.id], m.id)]);
  const vezes = hist.reduce((a, [, r]) => (r.opId && (a[r.opId] = (a[r.opId] || 0) + 1), a), {});
  const items = m.items.map(it => {
    const f = food(it.f), n = nutrItem(it);
    const alts = it.alts.map((a, x) => {
      const af = food(a.f), txt = partes(a).map(p => `${esc(food(p.f).n)} · ${p.g} g`).join(' + ');
      return `<button class="alt" data-a="swap" data-m="${m.id}" data-i="${it.id}" data-x="${x}" title="Trocar">${esc(af.e)} ${txt} <b>⇄</b></button>`;
    }).join('');
    return `<div class="it">
      ${thumb(f, 'sm')}
      <div class="tx">
        <button data-a="editItem" data-m="${m.id}" data-i="${it.id}" style="text-align:left;width:100%">
          <h3 class="ell" style="font-weight:600">${esc(f.n)}</h3>
          ${(it.mais || []).map(x => `<small style="display:block">+ ${x.g} g ${esc(food(x.f).n)}</small>`).join('')}
          <small>${macroTxt(n)}</small>
          <div class="kcal" style="margin-top:2px">${r0(n.k)} kcal</div>
        </button>
        ${alts ? `<div class="alts"><small style="width:100%">Ou troque por:</small>${alts}</div>` : ''}
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px">
        <div class="qty"><button data-a="step" data-m="${m.id}" data-i="${it.id}" data-v="-10" aria-label="Menos">−</button><span>${it.g} g</span><button data-a="step" data-m="${m.id}" data-i="${it.id}" data-v="10" aria-label="Mais">+</button></div>
        <button class="muted" data-a="delItem" data-m="${m.id}" data-i="${it.id}" style="font-size:13px">🗑 Remover</button>
      </div>
    </div>`;
  }).join('');

  return `
  <div class="store-h"><button class="icon-btn" data-a="back" aria-label="Voltar">←</button><div class="grow"></div><button class="icon-btn" data-a="editMeal" data-m="${m.id}" aria-label="Editar">✏️</button></div>
  <div class="store-hero">
    <div class="lg">${esc(m.e)}</div>
    <h1>${esc(m.n)}</h1>
    <div class="pill-info">
      <span>🕖 ${esc(m.hora)}</span><span class="dot"></span>
      <label class="row" style="gap:6px">Lembrete <span class="toggle"><input type="checkbox" data-in="mealNotif" data-m="${m.id}" ${m.notif ? 'checked' : ''}><i></i></span></label>
    </div>
    <p class="muted" style="margin-top:10px"><span class="kcal">${r0(t.k)} kcal</span> · ${macroTxt(t)}</p>
  </div>
  <div class="sec-t" style="padding-bottom:4px"><h2>Opções</h2><small>${m.opcoes ? 'toque para trocar' : 'monte outras versões desta refeição'}</small></div>
  <div class="chips op-chips">
    ${(m.opcoes || [{ n: 'Opção 1', items: m.items }]).map((o, k) => `<button class="chip ${!m.opcoes || k === m.op ? 'on' : ''}" data-a="usarOpcao" data-m="${m.id}" data-k="${k}">
      ${esc(o.n || `Opção ${k + 1}`)}<small>${r0(somar(o.items).k)} kcal${m.opcoes && vezes[o.id] ? ` · comida ${vezes[o.id]}× em 30 dias` : ''}</small></button>`).join('')}
    <button class="chip" data-a="novaOpcao" data-m="${m.id}">+ Opção</button>
  </div>
  ${m.opcoes ? `<div class="row pad" style="padding-top:0;padding-bottom:4px;gap:16px"><button class="link" data-a="renOpcao" data-m="${m.id}" style="font-size:13px">✏️ Renomear opção</button><button class="link" data-a="delOpcao" data-m="${m.id}" style="font-size:13px;color:var(--ink-2)">🗑 Excluir opção</button></div>` : ''}
  <div class="sec-t"><h2>Itens</h2><button class="link" data-a="addFoodTo" data-m="${m.id}">+ Adicionar</button></div>
  ${items || `<div class="empty"><div class="big">🥗</div>Nenhum alimento nesta refeição.<br><br><button class="btn soft sm" data-a="addFoodTo" data-m="${m.id}" style="margin:0 auto">Escolher alimentos</button></div>`}
  ${hist.length ? `<div class="sec-t"><h2>Últimos dias</h2><small>o que você comeu</small></div>
  <div class="hist">${hist.slice(0, 7).map(([d, r]) => `<div class="hist-l"><span class="hist-d">${d === hojeKey() ? 'hoje' : esc(diaTxt(d))}</span><span class="grow ell">${r.pulada ? `Pulada${r.cobertaPor ? ` · coberta no ${esc(r.cobertaPor)}` : ''}` : r.op ? esc(r.op) : 'Feita'}</span><span class="kcal">${r.pulada ? '–' : r.k + ' kcal'}</span></div>`).join('')}</div>` : ''}
  ${pulada(m.id) ? `<div class="card comb-av"><b>Você pulou esta refeição hoje</b>${S.log[hojeKey()][m.id].cobertaPor ? ` · coberta no ${esc(S.log[hojeKey()][m.id].cobertaPor)}` : ''}<br><button class="link" data-a="desfazerPulo" data-m="${m.id}" style="font-size:13px">Desfazer</button></div>`
    : !ok && m.items.length && seguintes(m).length ? `<div class="pad" style="padding-top:0"><button class="link" data-a="combinar" data-m="${m.id}" style="font-size:14px">😕 Não vou comer esta refeição → juntar no ${esc(seguintes(m)[0].n)}</button></div>` : ''}
  <div style="height:90px"></div>
  ${m.items.length ? `<div class="cta"><button class="btn ${ok ? 'done' : ''}" data-a="toggleFeita" data-m="${m.id}"><span class="sp"><span>${ok ? '✓ Refeição feita — desfazer' : 'Marcar como feita'}</span><span>${r0(t.k)} kcal</span></span></button></div>` : ''}`;
}

function viewAlimentos() {
  const alvo = route.addTo && meal(route.addTo);
  return `
  ${alvo ? `<div class="store-h"><button class="icon-btn" data-a="back" aria-label="Voltar">←</button><div><small>Adicionando a</small><h3>${esc(alvo.e)} ${esc(alvo.n)}</h3></div></div>`
         : `<div class="top"><h1 class="grow">Alimentos</h1><button class="link" data-a="newCustom">+ Criar</button></div>`}
  <div class="pad" style="padding-top:6px;padding-bottom:8px"><label class="search">🔍<input id="q" placeholder="Buscar por nome" value="${esc(q)}" autocomplete="off"></label></div>
  <div class="chips">
    <button class="chip ${cat === 'todos' ? 'on' : ''}" data-a="cat" data-c="todos">Todos</button>
    ${Object.entries(GRUPOS).map(([k, g]) => `<button class="chip ${cat === k ? 'on' : ''}" data-a="cat" data-c="${k}">${g.e} ${g.nome}</button>`).join('')}
  </div>
  <div id="menu"></div><div id="off"></div><div style="height:16px"></div>`;
}

const dishHtml = f => { const n = nutr(f, f.por); return `
  <button class="dish" data-a="food" data-f="${esc(f.id)}">
    <div class="tx"><h3>${esc(f.n)}</h3><p>${f.marca ? esc(f.marca) + ' · ' : ''}Porção ${f.por} g · ${macroTxt(n)}</p><span class="kcal">${r0(n.k)} kcal</span></div>
    <div style="position:relative">${thumb(f)}<span class="plus">+</span></div>
  </button>`; };

function renderMenu() {
  const el = $('#menu'); if (!el) return;
  const termos = semAcento(q.trim()).split(/\s+/).filter(Boolean);
  const lista = allFoods().filter(f => {
    if (cat !== 'todos' && !(cat === 'meus' ? f.mine : f.g === cat)) return false;
    const nome = semAcento(f.n + ' ' + (f.marca || ''));
    return termos.every(t => nome.includes(t));
  });
  // quem começa com o primeiro termo vem antes ("arroz" → "Arroz, …" antes de "Bolo de arroz")
  if (termos.length) lista.sort((a, b) => semAcento(b.n).startsWith(termos[0]) - semAcento(a.n).startsWith(termos[0]));
  const grupos = {};
  lista.forEach(f => (grupos[f.mine ? 'meus' : f.g] ||= []).push(f));
  const buscaOnline = termos.join(' ').length >= 3 && (cat === 'todos' || cat === 'mercado');
  if (!lista.length) el.innerHTML = cat === 'mercado' && !termos.length
    ? `<div class="empty"><div class="big">🛒</div>Digite o nome de um produto (ex.: <b>whey</b>, <b>iogurte grego</b>, <b>granola</b>) para buscar no Open Food Facts.</div>`
    : buscaOnline ? '' : `<div class="empty"><div class="big">🔎</div>Nada encontrado.<br><br><button class="btn soft sm" data-a="newCustom" style="margin:0 auto">Cadastrar alimento</button></div>`;
  else el.innerHTML = `<p class="muted" style="padding:2px 16px 0">${lista.length} ${lista.length === 1 ? 'alimento' : 'alimentos'} · TACO/UNICAMP + lista complementar</p>` +
    Object.keys(GRUPOS).filter(g => grupos[g]).map(g => `<div class="grp-t">${GRUPOS[g].nome}</div>${grupos[g].map(dishHtml).join('')}`).join('');
  agendarOFF(buscaOnline ? termos.join(' ') : '');
}

// ---------- Open Food Facts (produtos de mercado, com foto) ----------
let offCtl = null, offTimer = null, offRes = { q: '', st: 'idle', items: [] };
function agendarOFF(termo) {
  clearTimeout(offTimer);
  if (!termo) { offCtl?.abort(); offRes = { q: '', st: 'idle', items: [] }; return renderOFF(); }
  if (offRes.q === termo && offRes.st !== 'erro') return renderOFF();
  offRes = { q: termo, st: 'carregando', items: [] }; renderOFF();
  offTimer = setTimeout(() => buscarOFF(termo), 450);
}
async function buscarOFF(termo) {
  offCtl?.abort(); offCtl = new AbortController();
  try {
    const url = 'https://search.openfoodfacts.org/search?' + new URLSearchParams({
      q: termo, page_size: '20', langs: 'pt',
      fields: 'code,product_name,product_name_pt,brands,image_front_small_url,nutriments,serving_quantity' });
    const r = await fetch(url, { signal: offCtl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const items = ((await r.json()).hits || []).map(offParaFood).filter(Boolean);
    items.forEach(f => offCache.set(f.id, f));
    offRes = { q: termo, st: 'ok', items };
  } catch (e) {
    if (e.name === 'AbortError') return;
    offRes = { q: termo, st: 'erro', items: [] };
  }
  renderOFF();
}
function offParaFood(h) {
  const n = h.nutriments || {};
  let k = n['energy-kcal_100g'];
  if (k == null && n['energy-kj_100g'] != null) k = n['energy-kj_100g'] / 4.184;
  const nome = String(h.product_name_pt || h.product_name || '').trim();
  if (k == null || !nome || !h.code) return null;
  const marcas = Array.isArray(h.brands) ? h.brands : String(h.brands || '').split(',');
  const marca = marcas.map(b => String(b).replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim()).filter(Boolean)[0] || '';
  const num = v => Math.max(0, Math.round((+v || 0) * 10) / 10);
  const sq = +h.serving_quantity;
  return { id: 'off_' + h.code, n: nome, marca: marca.replace(/\b\w/g, c => c.toUpperCase()), e: '🛒', img: h.image_front_small_url || '',
    g: 'mercado', k: num(k), p: num(n.proteins_100g), c: num(n.carbohydrates_100g), f: num(n.fat_100g),
    por: sq > 0 && sq < 1000 ? Math.round(sq) : 100, src: 'Open Food Facts' };
}
function renderOFF() {
  const el = $('#off'); if (!el) return;
  if (offRes.st === 'idle') { el.innerHTML = ''; return; }
  const corpo = {
    carregando: `<p class="muted pad">Buscando produtos…</p>`,
    erro: `<p class="muted pad">Não foi possível buscar produtos agora (sem internet?). Os alimentos da TACO continuam disponíveis.</p>`,
    ok: offRes.items.length ? offRes.items.map(dishHtml).join('') : `<p class="muted pad">Nenhum produto encontrado para “${esc(offRes.q)}”.</p>`,
  }[offRes.st];
  el.innerHTML = `<div class="grp-t" style="display:flex;justify-content:space-between;align-items:baseline">🛒 Produtos de mercado<small>Open Food Facts</small></div>${corpo}`;
}

function viewPerfil() {
  const p = S.perfil, u = LS.get(K_USERS, {})[user];
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const permTxt = { granted: '✅ Ativadas neste aparelho', denied: '⛔ Bloqueadas no navegador — libere nas configurações do site', default: 'Ainda não permitidas', unsupported: 'Este navegador não suporta notificações' }[perm];
  const opt = (obj, v) => Object.entries(obj).map(([k, l]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${l}</option>`).join('');
  return `
  <div class="top"><h1 class="grow">Perfil</h1></div>
  <div class="row pad" style="padding-top:4px">
    <div class="lg" style="width:56px;height:56px;border-radius:50%;background:var(--red);color:#fff;display:grid;place-items:center;font-size:24px;font-weight:800">${esc((p.nome || '?')[0].toUpperCase())}</div>
    <div class="grow"><h2 class="ell">${esc(p.nome)}</h2><small class="ell">${esc(user)}</small></div>
  </div>

  <form class="card" data-form="perfil">
    <h3 style="margin-bottom:12px">Meus dados e meta calórica</h3>
    <label class="field"><span>Nome</span><input class="input" name="nome" value="${esc(p.nome)}" required></label>
    <div class="grid2">
      <label class="field"><span>Sexo</span><select class="input" name="sexo">${opt({ f: 'Feminino', m: 'Masculino' }, p.sexo)}</select></label>
      <label class="field"><span>Idade</span><input class="input" name="idade" type="number" min="12" max="100" value="${p.idade}" required></label>
      <label class="field"><span>Peso (kg)</span><input class="input" name="peso" type="number" step="0.1" min="30" max="300" value="${p.peso}" required></label>
      <label class="field"><span>Altura (cm)</span><input class="input" name="altura" type="number" min="120" max="230" value="${p.altura}" required></label>
    </div>
    <label class="field"><span>Atividade física</span><select class="input" name="ativ">${opt(ATIV, p.ativ)}</select></label>
    <label class="field"><span>Objetivo</span><select class="input" name="obj">${opt(OBJ, p.obj)}</select></label>
    <div class="row" style="align-items:flex-end">
      <label class="field grow" style="margin:0"><span>Meta diária (kcal)</span><input class="input" name="meta" type="number" min="800" max="6000" value="${p.meta}" required></label>
      <button type="button" class="btn ghost sm" data-a="calcMeta" style="height:48px">Calcular</button>
    </div>
    <p class="muted" style="margin:8px 0 12px;font-size:12px">Cálculo pela fórmula Mifflin-St Jeor × nível de atividade. É uma estimativa — ajuste com seu nutricionista.</p>
    <button class="btn" type="submit">Salvar</button>
  </form>

  <div class="card">
    <h3>🔔 Lembretes de refeição</h3>
    <p class="muted" style="margin:6px 0 12px">${permTxt}</p>
    <div class="row">
      ${perm !== 'granted' && perm !== 'unsupported' ? `<button class="btn sm" data-a="notifPerm">Permitir notificações</button>` : ''}
      <button class="btn ghost sm" data-a="notifTest">Testar agora</button>
    </div>
    <p class="muted" style="margin-top:10px;font-size:12px">O aviso dispara no horário de cada refeição com lembrete ligado, enquanto o app estiver aberto (aba ou app instalado).</p>
  </div>

  ${(() => {
    const dias = diasAtras(14).filter(d => S.log[d] && Object.keys(S.log[d]).length);
    if (!dias.length) return '';
    return `<div class="sec-t" style="padding-top:4px"><h2>Histórico</h2><small>últimos 14 dias</small></div>
    <div class="hist">${dias.map(d => {
      const regs = Object.entries(S.log[d]).map(([id, v]) => lerRegistro(v, id)), k = r0(consumoDia(d).k);
      return `<div class="hist-dia"><div class="hist-l"><span class="hist-d"><b>${d === hojeKey() ? 'Hoje' : esc(diaTxt(d))}</b></span><span class="grow"></span><span class="kcal">${k} / ${p.meta} kcal</span></div>
        <small class="muted">${regs.map(r => esc(r.n) + (r.pulada ? ' (pulada)' : r.op ? ` (${esc(opCurta(r.op))})` : '')).join(' · ')}</small></div>`;
    }).join('')}</div>`;
  })()}

  <div class="sec-t" style="padding-top:4px"><h2>Refeições</h2><span class="row" style="gap:14px"><button class="link" data-a="importar">📄 Importar</button><button class="link" data-a="editMeal">+ Nova</button></span></div>
  ${ordenadas().map(m => `<button class="list-btn" data-a="editMeal" data-m="${m.id}"><span class="ic">${esc(m.e)}</span><span class="grow">${esc(m.n)}<br><small>${esc(m.hora)} · ${m.notif ? 'lembrete ligado' : 'sem lembrete'}</small></span>›</button>`).join('')}

  <div class="sec-t"><h2>Meus alimentos</h2><button class="link" data-a="newCustom">+ Criar</button></div>
  ${S.custom.length ? S.custom.map(f => `<div class="list-btn">${thumb(f, 'sm')}<span class="grow">${esc(f.n)}<br><small>${f.k} kcal / 100 g</small></span><button class="link" data-a="delCustom" data-f="${esc(f.id)}">Excluir</button></div>`).join('') : `<p class="muted pad" style="padding-top:0">Cadastre alimentos que não estão na lista, com foto.</p>`}

  <button class="list-btn" data-a="logout" style="color:var(--red);margin-top:10px"><span class="ic">↩</span>Sair da conta</button>
  <div style="height:16px"></div>`;
}

// ---------- bottom sheets ----------
function openSheet(html) {
  const el = $('#sheet');
  el.innerHTML = `<div class="scrim" data-a="closeSheet"></div><div class="sh">${html}</div>`;
  el.hidden = false; document.body.style.overflow = 'hidden';
}
function closeSheet() { const el = $('#sheet'); el.hidden = true; el.innerHTML = ''; sheet = null; document.body.style.overflow = ''; }
function updateSheet(html) {
  const body = $('.sh-body'), top = body ? body.scrollTop : 0;
  $('.sh').innerHTML = html;
  if ($('.sh-body')) $('.sh-body').scrollTop = top;
}

function openFood(fid, { mealId = null, itemId = null } = {}) {
  const f = food(fid), it = itemId ? meal(mealId)?.items.find(i => i.id === itemId) : null;
  sheet = { type: 'food', f: fid, g: it ? it.g : f.por, mealId, itemId, alts: new Set(it ? it.alts.map(a => a.f) : []) };
  openSheet(foodSheetHtml());
}
function foodSheetHtml() {
  const f = food(sheet.f), n = nutr(f, sheet.g);
  sheet.subs ||= substitutos(f).map(x => x.id);           // calcula uma vez por abertura
  const subs = [...new Set([...sheet.alts, ...sheet.subs])].map(food).filter(x => x.k > 0);
  const ck = on => `<span class="ck">${on ? '✓' : ''}</span>`;
  return `
  <div class="sh-body">
    <div class="sh-hero" style="background:${GRUPOS[f.g]?.cor}"><button class="sh-x" data-a="closeSheet" aria-label="Fechar">✕</button><span>${esc(f.e)}</span>${f.img ? `<img src="${esc(f.img)}" alt="" style="position:absolute;inset:0" onerror="this.remove()">` : ''}</div>
    <div class="pad">
      <h2>${esc(f.n)}</h2>
      <p class="muted" style="margin-top:4px">${GRUPOS[f.g]?.nome || ''} · ${f.k} kcal por 100 g · porção sugerida ${f.por} g</p>
      <p class="muted" style="margin-top:2px;font-size:12px">Fonte: ${esc(fonte(f))}</p>
    </div>
    <div class="nut"><div><b>${r0(n.k)}</b><small>kcal</small></div><div><b>${r1(n.p)}g</b><small>proteína</small></div><div><b>${r1(n.c)}g</b><small>carbo</small></div><div><b>${r1(n.f)}g</b><small>gordura</small></div></div>
    <div class="row" style="padding:0 16px 16px;flex-wrap:wrap;gap:8px">
      <label class="row" style="gap:6px"><small>Gramas</small><input class="input" data-in="sheetG" type="number" min="1" max="2000" value="${sheet.g}" style="width:90px;height:36px"></label>
      ${[.5, 1, 2].map(x => `<button class="chip ${sheet.g === Math.round(f.por * x) ? 'on' : ''}" data-a="sPor" data-v="${x}">${x === .5 ? '½ porção' : x === 1 ? '1 porção' : x + ' porções'}</button>`).join('')}
    </div>
    ${sheet.mealId ? '' : `
      <div class="compl-h"><div><h3>Em qual refeição?</h3><small>Escolha 1</small></div><span class="tag" style="background:var(--ink)">Obrigatório</span></div>
      ${ordenadas().map(m => `<button class="opt ${sheet.pick === m.id ? 'on' : ''}" data-a="sMeal" data-m="${m.id}"><span class="ck" style="border-radius:50%">${sheet.pick === m.id ? '✓' : ''}</span><span class="grow">${esc(m.e)} ${esc(m.n)}<br><small>${esc(m.hora)}</small></span></button>`).join('')}`}
    ${subs.length ? `
      <div class="compl-h"><div><h3>Opções secundárias</h3><small>Substitutos com as mesmas calorias · até 3</small></div><span class="tag">${sheet.alts.size ? sheet.alts.size + '/3' : 'Opcional'}</span></div>
      ${subs.map(s => { const g = equiv(f, sheet.g, s), on = sheet.alts.has(s.id); return `
        <button class="opt ${on ? 'on' : ''}" data-a="sAlt" data-f="${esc(s.id)}">
          ${ck(on)}${thumb(s, 'sm')}
          <span class="grow"><span class="ell" style="display:block">${esc(s.n)}</span><small>≈ ${g} g · ${r0(nutr(s, g).k)} kcal</small></span>
        </button>`; }).join('')}` : ''}
    ${sheet.itemId ? `<div class="pad"><button class="btn ghost" data-a="delItem" data-m="${sheet.mealId}" data-i="${sheet.itemId}">Remover da refeição</button></div>` : ''}
  </div>
  <div class="sh-foot">
    <div class="qty"><button data-a="sG" data-v="-10" aria-label="Menos">−</button><span>${sheet.g} g</span><button data-a="sG" data-v="10" aria-label="Mais">+</button></div>
    <button class="btn" data-a="confirmFood"><span class="sp"><span>${sheet.itemId ? 'Salvar' : 'Adicionar'}</span><span>${r0(n.k)} kcal</span></span></button>
  </div>`;
}

function openMealSheet(id) {
  const m = id ? meal(id) : { n: '', e: '🍽️', hora: '12:00', notif: true };
  sheet = { type: 'meal', id };
  openSheet(`
  <form data-form="meal" class="sh-body">
    <div class="pad row"><h2 class="grow">${id ? 'Editar refeição' : 'Nova refeição'}</h2><button type="button" class="icon-btn" data-a="closeSheet">✕</button></div>
    <div class="pad" style="padding-top:0">
      <input type="hidden" name="e" value="${esc(m.e)}">
      <div class="chips" style="padding:0 0 12px">${EMOJIS_REF.map(e => `<button type="button" class="chip ${e === m.e ? 'on' : ''}" data-a="pickEmoji" data-e="${e}" style="font-size:18px">${e}</button>`).join('')}</div>
      <label class="field"><span>Nome</span><input class="input" name="n" value="${esc(m.n)}" placeholder="Ex.: Pré-treino" required maxlength="40"></label>
      <label class="field"><span>Horário</span><input class="input" name="hora" type="time" value="${esc(m.hora)}" required></label>
      <label class="row field" style="justify-content:space-between"><span style="margin:0;font-size:15px;color:var(--ink)">🔔 Lembrete no horário</span><span class="toggle"><input type="checkbox" name="notif" ${m.notif ? 'checked' : ''}><i></i></span></label>
      <button class="btn" type="submit">Salvar</button>
      ${id ? `<button type="button" class="btn ghost" data-a="delMeal" data-m="${id}" style="margin-top:10px">Excluir refeição</button>` : ''}
    </div>
  </form>`);
}

function openCustomSheet() {
  sheet = { type: 'custom' };
  const gopt = Object.entries(GRUPOS).filter(([k]) => k !== 'meus').map(([k, g]) => `<option value="${k}">${g.e} ${g.nome}</option>`).join('');
  openSheet(`
  <form data-form="custom" class="sh-body">
    <div class="pad row"><h2 class="grow">Novo alimento</h2><button type="button" class="icon-btn" data-a="closeSheet">✕</button></div>
    <div class="pad" style="padding-top:0">
      <label class="field"><span>Nome</span><input class="input" name="n" required maxlength="50" placeholder="Ex.: Pão de queijo"></label>
      <div class="grid2">
        <label class="field"><span>Emoji</span><input class="input" name="e" value="🍽️" maxlength="4"></label>
        <label class="field"><span>Categoria</span><select class="input" name="g">${gopt}</select></label>
      </div>
      <label class="field"><span>Foto (URL da imagem, opcional)</span><input class="input" name="img" type="url" placeholder="https://..."></label>
      <p class="muted" style="margin:-4px 0 10px;font-size:12px">Valores por 100 g (veja na tabela nutricional da embalagem).</p>
      <div class="grid2">
        <label class="field"><span>Calorias (kcal)</span><input class="input" name="k" type="number" step="0.1" min="0" required></label>
        <label class="field"><span>Porção padrão (g)</span><input class="input" name="por" type="number" min="1" value="100" required></label>
        <label class="field"><span>Proteína (g)</span><input class="input" name="p" type="number" step="0.1" min="0" value="0"></label>
        <label class="field"><span>Carboidrato (g)</span><input class="input" name="c" type="number" step="0.1" min="0" value="0"></label>
        <label class="field"><span>Gordura (g)</span><input class="input" name="f" type="number" step="0.1" min="0" value="0"></label>
      </div>
      <button class="btn" type="submit">Cadastrar alimento</button>
    </div>
  </form>`);
}

// ---------- importar dieta de arquivo (leitor local em importar.js) ----------
let imp = null;
function openImport() { imp = { texto: '', res: null, modo: 'atualizar', erro: '', lendo: false }; sheet = { type: 'import' }; openSheet(importSheetHtml()); }
// plano com "Opção 1/2/3" por refeição: m.op guarda a escolhida
const impItens = m => (m.opcoes?.[m.op || 0] || m).itens;
// endereço de uma linha da revisão: refeição r, item i, substituto x (-1 = principal), componente c (-1 = 1º da combinação)
const impItem = d => { const it = impItens(imp.res.refeicoes[d.r])[d.i], base = +d.x < 0 ? it : it.alts[d.x]; return d.c == null || +d.c < 0 ? base : base.mais[d.c]; };
const kImp = it => [it, ...(it.mais || [])].filter(x => x.f).reduce((s, x) => s + nutr(food(x.f), x.g).k, 0);
const impTotais = () => imp.res.refeicoes.flatMap(impItens).filter(i => i.f)
  .reduce((a, i) => ({ n: a.n + 1, k: a.k + kImp(i) }), { n: 0, k: 0 });

function importSheetHtml() {
  const head = `<div class="pad row"><h2 class="grow">${imp.res ? 'Revise a dieta' : 'Importar dieta'}</h2><button type="button" class="icon-btn" data-a="closeSheet" aria-label="Fechar">✕</button></div>`;
  if (!imp.res) return `
  <div class="sh-body">${head}
    <div class="pad" style="padding-top:0">
      <p class="muted" style="margin-bottom:14px">Envie o plano do seu nutricionista: <b>foto</b>, <b>PDF</b> (digital ou escaneado), <b>DOCX</b> ou <b>TXT</b>. O app separa refeições, horários, quantidades e opções de troca, e você revisa tudo antes de salvar.</p>
      <div class="row" style="gap:10px">
        <label class="btn soft" style="cursor:pointer">📷 Fotografar<input type="file" data-in="impFile" accept="image/*" capture="environment" hidden ${imp.lendo ? 'disabled' : ''}></label>
        <label class="btn soft" style="cursor:pointer">📄 Arquivo<input type="file" data-in="impFile" accept="image/*,.pdf,.docx,.txt,.md,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden ${imp.lendo ? 'disabled' : ''}></label>
      </div>
      <p class="muted" style="margin-top:8px;font-size:12px">Foto: folha inteira, reta, com boa luz e sem sombra. A leitura acontece no próprio aparelho, nada é enviado.</p>
      ${imp.lendo ? `<p class="kcal" style="margin-top:10px;text-align:center" aria-live="polite">⏳ ${esc(imp.lendo)}</p>` : ''}
      <p class="muted" style="text-align:center;margin:14px 0 6px">ou cole o texto da dieta</p>
      <textarea class="input" data-in="impTxt" rows="9" style="height:auto;padding:10px 12px;font:inherit;font-size:14px" placeholder="Café da manhã – 07:00&#10;2 fatias de pão integral&#10;1 banana ou 1 maçã&#10;&#10;Almoço – 12:30&#10;4 colheres de sopa de arroz&#10;120 g de frango grelhado">${esc(imp.texto)}</textarea>
      ${imp.erro ? `<div class="err" style="margin-top:8px">${esc(imp.erro)}</div>` : ''}
    </div>
  </div>
  <div class="sh-foot"><button class="btn" data-a="impLer" ${imp.lendo ? 'disabled' : ''}>${imp.lendo ? 'Lendo…' : 'Ler dieta'}</button></div>`;

  const linha = (it, r, i, x, c = -1) => {
    const f = it.f ? food(it.f) : null, ids = [...new Set([it.f, ...it.cands].filter(Boolean))];
    const nota = !it.f ? ' · não reconhecido' : it.conf < 2 ? ' · confira' : '';
    const pre = c >= 0 ? '<b>+</b> ' : x >= 0 ? '<b>ou</b> ' : '';
    const end = `data-r="${r}" data-i="${i}" data-x="${x}" data-c="${c}"`;
    return `<div class="imp-it ${x >= 0 ? 'sub' : ''} ${c >= 0 ? 'comp' : ''} ${f ? '' : 'off'}">
      ${f ? thumb(f, 'sm') : `<div class="thumb sm" style="background:var(--soft)"><span>❔</span></div>`}
      <div class="grow" style="min-width:0">
        <small class="ell" style="display:block">${pre}“${esc(it.raw)}”<b style="color:${it.f ? 'var(--amber)' : 'var(--red)'}">${nota}</b></small>
        <select class="input imp-sel" data-in="impF" ${end} aria-label="Alimento">
          ${ids.map(id => `<option value="${esc(id)}" ${id === it.f ? 'selected' : ''}>${esc(food(id).n)}</option>`).join('')}
          <option value="" ${it.f ? '' : 'selected'}>— ${c >= 0 ? 'Sem este complemento' : 'Não importar'} —</option>
        </select>
      </div>
      <label class="imp-g"><input class="input" type="number" min="1" max="2000" data-in="impG" ${end} value="${it.g}" aria-label="Gramas"><small>g</small></label>
      <span class="kcal imp-k">${f ? r0(nutr(f, it.g).k) : '–'}</span>
    </div>`;
  };
  // item = principal (+ combinação) e, recolhidos, os substitutos (+ combinações)
  const bloco = (it, r, i) => {
    const aberto = imp.abertos?.has(`${r}-${i}`), n = it.alts.length;
    const comb = (a, x) => linha(a, r, i, x) + (a.mais || []).map((m2, c) => linha(m2, r, i, x, c)).join('');
    return comb(it, -1) + (n ? `<button class="link imp-tg" data-a="impAlts" data-k="${r}-${i}">${aberto ? '▴ Esconder' : '▾ Ver'} ${n} ${n === 1 ? 'substituto' : 'substitutos'}</button>` : '')
      + (aberto ? it.alts.map(comb).join('') : '');
  };
  const R = imp.res, tot = impTotais();
  const modo = (v, t, s) => `<button class="opt ${imp.modo === v ? 'on' : ''}" data-a="impModo" data-v="${v}"><span class="ck" style="border-radius:50%">${imp.modo === v ? '✓' : ''}</span><span class="grow">${t}<br><small>${s}</small></span></button>`;
  return `
  <div class="sh-body">${head}
    ${R.avisos.map(a => `<div class="imp-aviso">⚠️ ${esc(a)}</div>`).join('')}
    <p class="muted pad" style="padding-top:0">${R.refeicoes.length} refeições encontradas. Quantidades em medida caseira viraram gramas aproximadas: ajuste se precisar.</p>
    ${R.refeicoes.map((m, r) => `
      <div class="imp-m">
        <div class="row" style="gap:8px;margin-bottom:4px"><span style="font-size:22px">${esc(m.e)}</span>
          <input class="input grow" data-in="impN" data-r="${r}" value="${esc(m.n)}" style="height:38px;font-weight:700" aria-label="Nome da refeição">
          <input class="input" type="time" data-in="impH" data-r="${r}" value="${esc(m.hora)}" style="width:112px;height:38px" aria-label="Horário"></div>
        ${m.opcoes?.length > 1 ? `<label class="row imp-op"><small>Começar com</small><select class="input imp-sel" data-in="impOp" data-r="${r}" aria-label="Opção do plano">
          ${m.opcoes.map((o, k) => `<option value="${k}" ${k === (m.op || 0) ? 'selected' : ''}>${esc(o.n)} · ${r0(o.itens.filter(x => x.f).reduce((s, x) => s + kImp(x), 0))} kcal</option>`).join('')}</select></label>` : ''}
        ${impItens(m).map((it, i) => bloco(it, r, i)).join('')}
      </div>`).join('')}
    <div class="compl-h" style="margin-top:8px"><div><h3>Como salvar?</h3><small>Escolha 1</small></div></div>
    ${modo('atualizar', 'Atualizar minhas refeições', 'Refeições com o mesmo nome recebem os itens e o horário do plano; as outras ficam como estão')}
    ${modo('substituir', 'Substituir todas', 'Apaga as refeições atuais e fica só com as do plano')}
  </div>
  <div class="sh-foot">
    <button class="btn ghost sm" data-a="impVoltar" style="height:48px">Voltar</button>
    <button class="btn" data-a="impSalvar"><span class="sp"><span>Importar ${tot.n} ${tot.n === 1 ? 'item' : 'itens'}</span><span>${r0(tot.k)} kcal/dia</span></span></button>
  </div>`;
}
async function impArquivo(file) {
  const fase = p => { if (!imp || sheet?.type !== 'import') return; imp.lendo = p; const el = $('.sh [aria-live]'); if (el) el.textContent = '⏳ ' + p; else updateSheet(importSheetHtml()); };
  imp.erro = ''; fase('Abrindo arquivo…');
  try { const txt = await Importar.textoDoArquivo(file, fase); if (!imp) return; imp.texto = txt; imp.lendo = false; ACT.impLer(); }
  catch (e) { if (!imp) return; imp.lendo = false; imp.erro = typeof e === 'string' ? e : 'Não consegui ler o arquivo: ' + (e.message || e); updateSheet(importSheetHtml()); }
}

// ---------- ações ----------
function irPara(r) { route = { tab: 'inicio', meal: null, addTo: null, ...r }; render(); window.scrollTo(0, 0); }
function achaItem(d) { const m = meal(d.m); return [m, m?.items.find(i => i.id === d.i)]; }

const ACT = {
  authTab: d => renderAuth(d.m),
  tab: d => irPara({ tab: d.t }),
  cat: d => { cat = d.c; if (route.tab !== 'alimentos' || route.meal) { q = ''; irPara({ tab: 'alimentos' }); } else render(); },
  openMeal: d => irPara({ meal: d.m }),
  back: () => route.addTo ? irPara({ meal: route.addTo }) : irPara({ tab: 'inicio' }),
  addFoodTo: d => { cat = 'todos'; q = ''; irPara({ tab: 'alimentos', addTo: d.m }); },
  food: d => openFood(d.f, { mealId: route.addTo }),
  editItem: d => openFood(achaItem(d)[1].f, { mealId: d.m, itemId: d.i }),
  step: d => { const [, it] = achaItem(d), antes = it.g; it.g = Math.max(5, it.g + Number(d.v)); reequivaler(it, antes); save(); render(); },
  delItem: d => { const [m] = achaItem(d); setItems(m, m.items.filter(i => i.id !== d.i)); save(); closeSheet(); render(); toast('Item removido'); },
  swap: d => {
    const [, it] = achaItem(d), a = it.alts[d.x];
    it.alts[d.x] = { f: it.f, g: it.g, mais: it.mais || [] }; it.f = a.f; it.g = a.g; it.mais = a.mais || [];
    save(); render(); toast(`Trocado por ${food(it.f).n}`);
  },
  // opções da refeição (Opção 1 / Opção 2 do plano, ou criadas aqui)
  usarOpcao: d => {
    const m = meal(d.m), k = +d.k;
    if (!m.opcoes || k === m.op) return;
    m.op = k; ligarOpcao(m); save(); render();
    toast(feita(m.id) ? `Registro de hoje: ${opCurta(m.opcoes[k].n) || `Opção ${k + 1}`}` : `Usando ${m.opcoes[k].n || `Opção ${k + 1}`}`);
  },
  novaOpcao: d => {
    const m = meal(d.m);
    if (!m.opcoes) m.opcoes = [{ id: uid(), n: 'Opção 1', items: m.items }];
    const n = (prompt('Nome da nova opção:', `Opção ${m.opcoes.length + 1}`) ?? '').trim();
    if (!n) { if (m.opcoes.length === 1) ligarOpcao(Object.assign(m, { opcoes: null })); return; }
    m.opcoes.push({ id: uid(), n, items: [] }); m.op = m.opcoes.length - 1; ligarOpcao(m); save(); render(); toast('Opção criada: adicione os alimentos');
  },
  renOpcao: d => {
    const m = meal(d.m), o = m.opcoes[m.op], n = (prompt('Nome da opção:', o.n) ?? '').trim();
    if (n) { o.n = n; save(); render(); }
  },
  delOpcao: d => {
    const m = meal(d.m), o = m.opcoes[m.op];
    if (o.items.length && !confirm(`Excluir "${o.n}" e seus ${o.items.length} itens?`)) return;
    m.opcoes.splice(m.op, 1); m.op = Math.max(0, m.op - 1);
    if (m.opcoes.length === 1) { m.items = m.opcoes[0].items; delete m.opcoes; }   // sobrou uma: volta a ser refeição simples
    ligarOpcao(m); save(); render(); toast('Opção excluída');
  },
  combinar: d => openCombinar(d.m),
  combAplicar: () => comb && aplicarCombinacao(),
  dispensar: d => { const k = hojeKey(); if (S.dispensa?.dia !== k) S.dispensa = { dia: k, ids: [] }; S.dispensa.ids.push(d.m); save(); render(); },
  desfazerPulo: d => { delete S.log[hojeKey()][d.m]; save(); render(); toast('Desfeito. O reforço da outra refeição continua; troque a opção lá se quiser.'); },
  toggleFeita: d => {
    const k = hojeKey(); S.log[k] ||= {};
    if (feita(d.m)) delete S.log[k][d.m]; else S.log[k][d.m] = registro(meal(d.m));   // marcar feita também desfaz "pulada"
    save(); render(); if (feita(d.m)) toast('Boa! Refeição registrada ✓');
  },
  // sheet de alimento
  sG: d => { sheet.g = Math.max(5, sheet.g + Number(d.v)); updateSheet(foodSheetHtml()); },
  sPor: d => { sheet.g = Math.round(food(sheet.f).por * Number(d.v)); updateSheet(foodSheetHtml()); },
  sMeal: d => { sheet.pick = d.m; updateSheet(foodSheetHtml()); },
  sAlt: d => {
    if (sheet.alts.has(d.f)) sheet.alts.delete(d.f);
    else if (sheet.alts.size >= 3) return toast('Escolha no máximo 3 opções secundárias');
    else sheet.alts.add(d.f);
    updateSheet(foodSheetHtml());
  },
  confirmFood: () => {
    const mealId = sheet.mealId || sheet.pick;
    if (!mealId) { toast('Escolha em qual refeição adicionar'); $('.compl-h')?.scrollIntoView({ behavior: 'smooth' }); return; }
    const m = meal(mealId), f = food(sheet.f);
    // produto do Open Food Facts vira alimento salvo (funciona offline e aparece em "Meus")
    if (f.id.startsWith('off_') && !S.custom.some(x => x.id === f.id)) { S.custom.push({ ...f, mine: true }); idx = null; }
    const atual = sheet.itemId ? m.items.find(i => i.id === sheet.itemId) : null;
    // substituto que veio de combinação do plano ("arroz + feijão") é mantido como está
    const alts = [...sheet.alts].map(id => atual?.alts.find(a => a.f === id && a.mais?.length) || { f: id, g: equiv(f, sheet.g, food(id)) });
    if (sheet.itemId) Object.assign(m.items.find(i => i.id === sheet.itemId), { g: sheet.g, alts });
    else m.items.push({ id: uid(), f: f.id, g: sheet.g, alts });
    save(); const editou = sheet.itemId; closeSheet();
    toast(editou ? 'Item atualizado' : `${f.e} Adicionado a ${m.n}`);
    if (route.addTo) irPara({ meal: route.addTo }); else render();
  },
  closeSheet: () => closeSheet(),
  // refeições
  editMeal: d => openMealSheet(d.m),
  pickEmoji: (d, el) => { el.form.e.value = d.e; el.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); },
  delMeal: d => {
    if (!confirm('Excluir esta refeição e seus itens?')) return;
    S.meals = S.meals.filter(m => m.id !== d.m); save(); closeSheet(); irPara({ tab: route.tab === 'perfil' ? 'perfil' : 'inicio' });
  },
  // importar dieta
  importar: () => openImport(),
  impLer: () => {
    imp.erro = '';
    if (!imp.texto.trim()) imp.erro = 'Escolha um arquivo ou cole o texto da dieta.';
    else {
      const res = Importar.parseDieta(imp.texto, allFoods());
      if (res.refeicoes.length) { imp.res = res; $('.sh-body') && ($('.sh-body').scrollTop = 0); }
      else imp.erro = res.avisos[0];
    }
    updateSheet(importSheetHtml());
  },
  impVoltar: () => { imp.res = null; updateSheet(importSheetHtml()); },
  impAlts: d => { (imp.abertos ||= new Set()).has(d.k) ? imp.abertos.delete(d.k) : imp.abertos.add(d.k); updateSheet(importSheetHtml()); },
  impModo: d => { imp.modo = d.v; updateSheet(importSheetHtml()); },
  impSalvar: () => {
    const comps = x => (x.mais || []).filter(c => c.f).map(c => ({ f: c.f, g: c.g }));
    const novoItem = it => ({ id: uid(), f: it.f, g: it.g, mais: comps(it), alts: it.alts.filter(a => a.f).map(a => ({ f: a.f, g: a.g, mais: comps(a) })) });
    // todas as opções do plano são guardadas; a escolhida na revisão fica em uso
    const prontos = imp.res.refeicoes.map(m => {
      const ops = (m.opcoes || [{ n: '', itens: m.itens }]).map((o, k) => ({ k, n: o.n, items: o.itens.filter(i => i.f).map(novoItem) })).filter(o => o.items.length);
      const op = Math.max(0, ops.findIndex(o => o.k === (m.op || 0)));
      return { ...m, ops, op };
    }).filter(m => m.ops.length);
    if (!prontos.length) return toast('Nenhum item para importar');
    if (imp.modo === 'substituir' && !confirm('Apagar suas refeições atuais e ficar só com as do plano?')) return;
    if (imp.modo === 'substituir') S.meals = [];
    const chave = s => semAcento(s).trim();
    for (const m of prontos) {
      let alvo = S.meals.find(x => chave(x.n) === chave(m.n));
      if (!alvo) S.meals.push(alvo = { id: uid(), n: m.n.trim() || 'Refeição', e: m.e, hora: m.hora, notif: true, items: [] });
      alvo.hora = m.hora || alvo.hora;
      if (m.ops.length > 1) Object.assign(alvo, { opcoes: m.ops.map((o, k) => ({ id: uid(), n: o.n || `Opção ${k + 1}`, items: o.items })), op: m.op });
      else { delete alvo.opcoes; alvo.items = m.ops[0].items; }
      ligarOpcao(alvo);
    }
    const nOps = prontos.reduce((s, m) => s + m.ops.length, 0);
    save(); closeSheet(); imp = null; irPara({ tab: 'inicio' });
    toast(`📄 Dieta importada: ${prontos.length} refeições, ${nOps} opções`);
  },
  // alimentos próprios
  newCustom: () => openCustomSheet(),
  delCustom: d => {
    if (!confirm('Excluir este alimento?')) return;
    S.custom = S.custom.filter(f => f.id !== d.f); idx = null;
    const limpa = items => items.filter(i => i.f !== d.f).map(i => ({ ...i, mais: (i.mais || []).filter(x => x.f !== d.f), alts: i.alts.filter(a => a.f !== d.f) }));
    S.meals.forEach(m => { if (m.opcoes) m.opcoes.forEach(o => { o.items = limpa(o.items); }); else m.items = limpa(m.items); ligarOpcao(m); });
    save(); render();
  },
  // perfil
  calcMeta: (d, el) => {
    const fm = el.form, p = { sexo: fm.sexo.value, idade: +fm.idade.value, peso: +fm.peso.value, altura: +fm.altura.value, ativ: +fm.ativ.value, obj: +fm.obj.value };
    fm.meta.value = calcMeta(p); toast(`Meta sugerida: ${fm.meta.value} kcal — toque em Salvar`);
  },
  notifPerm: async () => { if (!('Notification' in window)) return toast('Navegador sem suporte a notificações'); await Notification.requestPermission(); render(); },
  notifTest: () => {
    const m = ordenadas().find(x => !feita(x.id) && minutos(x.hora) >= agoraMin()) || ordenadas()[0];
    if (m) dispararLembrete(m); else notificar('NutriDia', 'Lembretes funcionando!');
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(() => route.tab === 'perfil' && render());
  },
  logout: () => sair(),
};

// mantém os substitutos equivalentes quando a quantidade principal muda
// combinações (item ou substituto com "mais") mudam na mesma proporção do principal
function reequivaler(it, antes) {
  const f = food(it.f), k = antes ? it.g / antes : 1, esc5 = g => Math.max(5, Math.round(g * k / 5) * 5);
  it.alts = it.alts.map(a => (a.mais?.length || it.mais?.length) ? { f: a.f, g: esc5(a.g), mais: (a.mais || []).map(x => ({ f: x.f, g: esc5(x.g) })) }
    : { f: a.f, g: equiv(f, it.g, food(a.f)) });
}

const FORMS = {
  auth: async fm => {
    const err = $('#err'), btn = fm.querySelector('[type=submit]');
    err.textContent = ''; btn.disabled = true;
    try {
      if (fm.dataset.mode === 'criar') await registrar(fm.nome.value, fm.email.value, fm.senha.value);
      else await login(fm.email.value, fm.senha.value);
    } catch (e) { err.textContent = typeof e === 'string' ? e : 'Erro inesperado: ' + e.message; btn.disabled = false; }
  },
  perfil: fm => {
    Object.assign(S.perfil, { nome: fm.nome.value.trim(), sexo: fm.sexo.value, idade: +fm.idade.value, peso: +fm.peso.value, altura: +fm.altura.value, ativ: +fm.ativ.value, obj: +fm.obj.value, meta: +fm.meta.value });
    save(); render(); toast('Perfil salvo');
  },
  meal: fm => {
    const v = { n: fm.n.value.trim(), e: fm.e.value, hora: fm.hora.value, notif: fm.notif.checked };
    if (sheet.id) Object.assign(meal(sheet.id), v); else S.meals.push({ id: uid(), items: [], ...v });
    save(); closeSheet(); render(); toast('Refeição salva');
  },
  custom: fm => {
    const num = k => Math.max(0, Number(fm[k].value) || 0);
    const f = { id: 'c_' + uid(), mine: true, n: fm.n.value.trim(), e: fm.e.value.trim() || '🍽️', img: fm.img.value.trim(), g: fm.g.value, k: num('k'), p: num('p'), c: num('c'), f: num('f'), por: Math.max(1, num('por')) };
    S.custom.push(f); idx = null; save(); closeSheet(); render(); toast(`${f.n} cadastrado`);
  },
};

// ---------- lembretes por horário ----------
let timer = null;
function iniciarLembretes() { clearInterval(timer); timer = setInterval(checarLembretes, 20000); checarLembretes(); }
function checarLembretes() {
  if (!user || !S) return;
  const hk = hojeKey(), now = agoraMin(), key = 'nd:notif:' + user, enviados = LS.get(key, {});
  for (const k in enviados) if (!k.startsWith(hk)) delete enviados[k];
  for (const m of S.meals) {
    if (!m.notif || feita(m.id)) continue;
    const atraso = now - minutos(m.hora), id = hk + '|' + m.id;
    if (atraso >= 0 && atraso <= 10 && !enviados[id]) { enviados[id] = 1; dispararLembrete(m); }
  }
  LS.set(key, enviados);
}
function dispararLembrete(m) {
  const t = somar(m.items), nomes = m.items.slice(0, 3).map(nomeCombo).join(', ');
  notificar(`${m.e} Hora do ${m.n.toLowerCase()} — ${m.hora}`,
    m.items.length ? `${r0(t.k)} kcal: ${nomes}${m.items.length > 3 ? '…' : ''}` : 'Nenhum alimento planejado. Toque para montar a refeição.', m.id);
}
async function notificar(titulo, corpo, mealId) {
  toast(`🔔 ${titulo}`);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body: corpo, icon: 'icon.svg', badge: 'icon.svg', tag: mealId || 'nd', data: { mealId } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification(titulo, opts); else new Notification(titulo, opts);
  } catch { try { new Notification(titulo, { body: corpo }); } catch { /* sem suporte */ } }
}

// ---------- toast ----------
let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- eventos ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-a]'); if (!t) return;
  const fn = ACT[t.dataset.a]; if (!fn) return;
  e.preventDefault(); fn(t.dataset, t, e);
});
document.addEventListener('submit', e => { const fm = e.target, fn = FORMS[fm.dataset.form]; if (fn) { e.preventDefault(); fn(fm); } });
document.addEventListener('input', e => {
  if (e.target.id === 'q') { q = e.target.value; renderMenu(); }
  if (e.target.dataset.in === 'impTxt' && imp) imp.texto = e.target.value;
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.in === 'combAlvo' && comb) return openCombinar(comb.m.id, t.value);
  if (imp && sheet?.type === 'import') {
    if (d.in === 'impFile' && t.files[0]) return impArquivo(t.files[0]);
    if (d.in === 'impF') { impItem(d).f = t.value || null; return updateSheet(importSheetHtml()); }
    if (d.in === 'impG') { impItem(d).g = Math.max(1, Math.min(2000, Math.round(+t.value) || impItem(d).g)); return updateSheet(importSheetHtml()); }
    if (d.in === 'impOp') { imp.res.refeicoes[d.r].op = +t.value; [...(imp.abertos || [])].filter(k => k.startsWith(d.r + '-')).forEach(k => imp.abertos.delete(k)); return updateSheet(importSheetHtml()); }
    if (d.in === 'impN') return void (imp.res.refeicoes[d.r].n = t.value);
    if (d.in === 'impH') return void (imp.res.refeicoes[d.r].hora = t.value || imp.res.refeicoes[d.r].hora);
  }
  if (t.dataset.in === 'sheetG' && sheet) { sheet.g = Math.max(1, Math.min(2000, Math.round(+t.value) || sheet.g)); updateSheet(foodSheetHtml()); }
  if (t.dataset.in === 'mealNotif') { meal(t.dataset.m).notif = t.checked; save(); toast(t.checked ? '🔔 Lembrete ligado' : '🔕 Lembrete desligado'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) closeSheet(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checarLembretes(); if (user && !sheet) render(); } });
// clique na notificação abre a refeição
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.abrirRefeicao && user && meal(e.data.abrirRefeicao)) irPara({ meal: e.data.abrirRefeicao }); });

// ---------- boot ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
(() => {
  const sess = LS.get(K_SESS, null);
  if (sess && LS.get(K_USERS, {})[sess]) entrarComo(sess); else renderAuth('entrar');
  const abrir = new URLSearchParams(location.search).get('refeicao');
  if (abrir && user && meal(abrir)) irPara({ meal: abrir });
})();
