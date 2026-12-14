"""Gera ../taco.js a partir da TACO 4ª ed. (NEPA/UNICAMP) publicada em JSON por brolesi/taco (MIT).

Uso:  python scripts/gerar-taco.py
Fonte: https://brolesi.github.io/taco/  (foods.json + foods/{id}.json, valores por 100 g)
"""
import json
import re
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = 'https://brolesi.github.io/taco/'
SAIDA = Path(__file__).resolve().parent.parent / 'taco.js'

# categoria TACO -> grupo do app
GRUPO = {
    'Cereais e derivados': 'carbo', 'Leguminosas e derivados': 'legum', 'Frutas e derivados': 'fruta',
    'Carnes e derivados': 'prot', 'Pescados e frutos do mar': 'prot', 'Ovos e derivados': 'prot',
    'Leite e derivados': 'lact', 'Verduras, hortaliças e derivados': 'veg',
    'Gorduras e óleos': 'gord', 'Nozes e sementes': 'gord', 'Bebidas (alcoólicas e não alcoólicas)': 'bebida',
    'Produtos açucarados': 'doce', 'Miscelâneas': 'doce', 'Outros alimentos industrializados': 'pratos',
    'Alimentos preparados': 'pratos',
}
PORCAO = {'carbo': 100, 'legum': 100, 'fruta': 120, 'prot': 100, 'lact': 100, 'veg': 80,
          'gord': 15, 'bebida': 200, 'doce': 30, 'pratos': 150}

# palavra-chave no nome -> (emoji, porção em g ou None). Ordem importa: o primeiro que casar vence.
CHAVES = [
    ('arroz', '🍚', 150), ('feijao', '🫘', 100), ('macarrao', '🍝', 150), ('pao', '🍞', 50), ('biscoito', '🍪', 30),
    ('bolo', '🍰', 60), ('aveia', '🥣', 30), ('granola', '🥣', 30), ('milho', '🌽', None), ('pipoca', '🍿', 25),
    ('tapioca', '🫓', None), ('cuscuz', '🌽', None), ('farinha', '🌾', 30), ('pizza', '🍕', 120), ('lasanha', '🍝', 200),
    ('batata, doce', '🍠', 150), ('batata', '🥔', 150), ('mandioca', '🍠', 100), ('inhame', '🍠', 100),
    ('banana', '🍌', 100), ('maca', '🍎', 130), ('laranja', '🍊', 150), ('tangerina', '🍊', 130), ('limao', '🍋', None),
    ('mamao', '🥭', 150), ('manga', '🥭', 150), ('morango', '🍓', 100), ('uva', '🍇', 100), ('abacate', '🥑', 80),
    ('melancia', '🍉', 200), ('melao', '🍈', 150), ('abacaxi', '🍍', 120), ('kiwi', '🥝', 75), ('pera', '🍐', 130),
    ('pessego', '🍑', 120), ('cereja', '🍒', 80), ('coco', '🥥', 30), ('acai', '🫐', 150), ('goiaba', '🍈', 120),
    ('frango', '🍗', 120), ('peru', '🦃', 100), ('ovo', '🥚', 50), ('peixe', '🐟', 120), ('atum', '🐟', 80),
    ('sardinha', '🐟', 80), ('salmao', '🍣', 120), ('camarao', '🦐', 100), ('bacalhau', '🐟', 120),
    ('lingui', '🌭', 60), ('salsicha', '🌭', 50), ('presunto', '🥓', 30), ('bacon', '🥓', 20), ('porco', '🥩', 100),
    ('carne', '🥩', 120), ('boi', '🥩', 120), ('hamburguer', '🍔', 100),
    ('leite', '🥛', 200), ('iogurte', '🍶', 170), ('queijo', '🧀', 30), ('requeijao', '🫙', 20), ('manteiga', '🧈', 10),
    ('margarina', '🧈', 10), ('creme de leite', '🥛', 20),
    ('alface', '🥬', 50), ('couve', '🥬', 60), ('repolho', '🥬', 60), ('rucula', '🥬', 40), ('espinafre', '🌿', 60),
    ('tomate', '🍅', 80), ('brocolis', '🥦', 80), ('couve-flor', '🥦', 80), ('cenoura', '🥕', 80), ('pepino', '🥒', 80),
    ('abobrinha', '🥒', 100), ('abobora', '🎃', 100), ('berinjela', '🍆', 100), ('pimentao', '🫑', 60),
    ('cebola', '🧅', 30), ('alho', '🧄', 5), ('cogumelo', '🍄', 60), ('beterraba', '🫜', 80), ('chuchu', '🥒', 100),
    ('azeite', '🫒', 10), ('oleo', '🫗', 10), ('amendoim', '🥜', 20), ('castanha', '🌰', 15), ('noz', '🌰', 15),
    ('amendoa', '🌰', 15), ('gergelim', '🌰', 10), ('linhaca', '🌰', 10), ('chia', '🌰', 10),
    ('cafe', '☕', 100), ('cha', '🍵', 200), ('suco', '🧃', 200), ('refrigerante', '🥤', 350), ('cerveja', '🍺', 350),
    ('vinho', '🍷', 150), ('agua de coco', '🥥', 300),
    ('chocolate', '🍫', 20), ('achocolatado', '🍫', 20), ('mel', '🍯', 15), ('acucar', '🧂', 5), ('doce', '🍬', 30),
    ('sorvete', '🍨', 60), ('gelatina', '🍮', 100), ('pudim', '🍮', 100), ('geleia', '🍯', 20),
    ('soja', '🫘', 100), ('lentilha', '🫘', 100), ('grao-de-bico', '🫘', 100), ('ervilha', '🫛', 80), ('tofu', '🧊', 100),
]
EMOJI_GRUPO = {'carbo': '🍚', 'legum': '🫘', 'fruta': '🍎', 'prot': '🍗', 'lact': '🧀', 'veg': '🥬',
               'gord': '🥜', 'bebida': '🥤', 'doce': '🍬', 'pratos': '🍲'}


# A TACO publica estes itens básicos sem nenhum valor; completados com USDA FoodData Central (aprox.).
SUPLEMENTO = [
    {'id': 'u_leite_int', 'n': 'Leite, de vaca, integral', 'e': '🥛', 'g': 'lact', 'k': 61, 'p': 3.2, 'c': 4.8, 'f': 3.3, 'fib': 0, 'por': 200, 'src': 'USDA'},
    {'id': 'u_leite_desn', 'n': 'Leite, de vaca, desnatado', 'e': '🥛', 'g': 'lact', 'k': 34, 'p': 3.4, 'c': 5, 'f': 0.1, 'fib': 0, 'por': 200, 'src': 'USDA'},
]


def sem_acento(s):
    return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()


def baixar(caminho):
    req = urllib.request.Request(BASE + caminho, headers={'User-Agent': 'nutridia-build/1.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8'))


def num(v):
    return round(float(v), 1) if isinstance(v, (int, float)) and v > 0.01 else 0


def converter(d):
    g = GRUPO.get(d['category'], 'pratos')
    nome = re.sub(r'\s+', ' ', d['description']).strip()
    chave = sem_acento(nome)
    emoji, por = EMOJI_GRUPO[g], PORCAO[g]
    for k, e, p in CHAVES:
        if re.search(r'\b' + re.escape(k), chave):
            emoji, por = e, p or por
            break
    return {'id': f"t{d['id']}", 'n': nome, 'e': emoji, 'g': g, 'k': num(d['energy_kcal']),
            'p': num(d['protein_g']), 'c': num(d['carbohydrate_g']), 'f': num(d['lipids_g']),
            'fib': num(d.get('dietary_fiber_g')), 'por': por}


def main():
    lista = baixar('foods.json')['foods']
    with ThreadPoolExecutor(max_workers=12) as ex:
        detalhes = list(ex.map(lambda f: baixar(f"foods/{f['id']}.json"), lista))
    foods = [converter(d) for d in detalhes if isinstance(d.get('energy_kcal'), (int, float))]
    foods += SUPLEMENTO
    foods.sort(key=lambda f: sem_acento(f['n']))
    corpo = ',\n'.join(json.dumps(f, ensure_ascii=False, separators=(',', ':')) for f in foods)
    SAIDA.write_text(
        '// GERADO por scripts/gerar-taco.py — não editar à mão.\n'
        '// TACO 4ª ed. (NEPA/UNICAMP) via brolesi/taco (MIT). Valores por 100 g.\n'
        f'const TACO = [\n{corpo}\n];\n', encoding='utf-8')
    print(f'{len(foods)} de {len(lista)} alimentos -> {SAIDA}')
    sem = [d['description'] for d in detalhes if not isinstance(d.get('energy_kcal'), (int, float))]
    if sem:
        print('sem kcal (ignorados):', sem)


if __name__ == '__main__':
    main()
