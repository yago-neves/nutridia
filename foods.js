// Categorias do app. Os alimentos vêm de taco.js (TACO 4ª ed., gerado por scripts/gerar-taco.py);
// produtos de mercado vêm do Open Food Facts em tempo real (app.js → buscarOFF).
const GRUPOS = {
  fruta:  { nome: 'Frutas',        e: '🍎', cor: '#ffe4e6' },
  carbo:  { nome: 'Cereais e pães',e: '🍚', cor: '#fef3c7' },
  legum:  { nome: 'Leguminosas',   e: '🫘', cor: '#fde7d4' },
  prot:   { nome: 'Carnes e ovos', e: '🍗', cor: '#fee2e2' },
  lact:   { nome: 'Laticínios',    e: '🧀', cor: '#e0f2fe' },
  veg:    { nome: 'Verduras',      e: '🥦', cor: '#dcfce7' },
  gord:   { nome: 'Óleos e nozes', e: '🥜', cor: '#fae8ff' },
  bebida: { nome: 'Bebidas',       e: '☕', cor: '#ede9fe' },
  doce:   { nome: 'Doces',         e: '🍫', cor: '#fce7f3' },
  pratos: { nome: 'Pratos prontos',e: '🍲', cor: '#fef9c3' },
  mercado:{ nome: 'Mercado',       e: '🛒', cor: '#f1f5f9' },
  meus:   { nome: 'Meus',          e: '⭐', cor: '#f1f5f9' },
};

const FOODS = TACO.concat(typeof COMPLEMENTAR !== 'undefined' ? COMPLEMENTAR : []);
