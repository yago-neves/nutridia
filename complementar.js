/* NutriDia — lista complementar: alimentos comuns em planos alimentares que a TACO não traz.
   Valores por 100 g. src 'USDA' = USDA FoodData Central (SR Legacy/Foundation);
   src 'Rótulo' = média de rótulos de marcas vendidas no Brasil (varia por marca: confira a embalagem).
   Nomes no padrão da TACO ("Alimento, qualificador") para a busca e o leitor de dieta acharem. */
const COMPLEMENTAR = [
  // suplementos e proteínas em pó
  { id: 'x_whey_conc', n: 'Whey protein, concentrado, pó', e: '🥤', g: 'prot', k: 393, p: 77, c: 9, f: 6, por: 30, src: 'Rótulo' },
  { id: 'x_whey_iso', n: 'Whey protein, isolado, pó', e: '🥤', g: 'prot', k: 370, p: 88, c: 3, f: 1, por: 30, src: 'Rótulo' },
  { id: 'x_albumina', n: 'Albumina, clara de ovo, pó', e: '🥚', g: 'prot', k: 382, p: 81, c: 7.8, f: 0.3, por: 30, src: 'USDA' },
  { id: 'x_colageno', n: 'Colágeno, hidrolisado, pó', e: '🥤', g: 'prot', k: 360, p: 90, c: 0, f: 0, por: 10, src: 'Rótulo' },
  { id: 'x_creatina', n: 'Creatina, monohidratada, pó', e: '💊', g: 'prot', k: 0, p: 0, c: 0, f: 0, por: 3, src: 'Rótulo' },
  { id: 'x_barra_prot', n: 'Barra de proteína', e: '🍫', g: 'prot', k: 370, p: 33, c: 35, f: 12, por: 45, src: 'Rótulo' },
  // peixes, carnes e ovos
  { id: 'x_tilapia_cru', n: 'Tilápia, filé, cru', e: '🐟', g: 'prot', k: 96, p: 20.1, c: 0, f: 1.7, por: 120, src: 'USDA' },
  { id: 'x_tilapia_grel', n: 'Tilápia, filé, grelhado', e: '🐟', g: 'prot', k: 128, p: 26.2, c: 0, f: 2.7, por: 120, src: 'USDA' },
  { id: 'x_moela', n: 'Frango, moela, cozida', e: '🍗', g: 'prot', k: 154, p: 30.4, c: 0, f: 2.7, por: 120, src: 'USDA' },
  // USDA SR Legacy 174491 (pan-fried, na frigideira) e 171061 (simmered, cozido em água). A TACO só tem o cru (t400).
  { id: 'x_figado_frango_grel', n: 'Frango, fígado, grelhado', e: '🍗', g: 'prot', k: 172, p: 25.8, c: 1.1, f: 6.4, por: 100, src: 'USDA' },
  { id: 'x_figado_frango_coz', n: 'Frango, fígado, cozido', e: '🍗', g: 'prot', k: 167, p: 24.5, c: 0.9, f: 6.5, por: 100, src: 'USDA' },
  { id: 'x_peito_peru', n: 'Peito de peru, fatiado, defumado', e: '🦃', g: 'prot', k: 105, p: 18, c: 3, f: 2.5, por: 30, src: 'Rótulo' },
  { id: 'x_ovo_mexido', n: 'Ovo, de galinha, mexido', e: '🍳', g: 'prot', k: 149, p: 10, c: 1.6, f: 11, por: 100, src: 'USDA' },
  { id: 'x_crepioca', n: 'Crepioca, ovo e goma de tapioca', e: '🫓', g: 'prot', k: 171, p: 9, c: 17.7, f: 6.9, por: 70, src: 'Rótulo' },
  // laticínios
  { id: 'x_cottage', n: 'Queijo, cottage', e: '🧀', g: 'lact', k: 98, p: 11.1, c: 3.4, f: 4.3, por: 30, src: 'USDA' },
  { id: 'x_iog_grego', n: 'Iogurte, grego, natural', e: '🥛', g: 'lact', k: 97, p: 9, c: 4, f: 5, por: 100, src: 'USDA' },
  { id: 'x_cream_cheese', n: 'Cream cheese', e: '🧀', g: 'lact', k: 350, p: 6.2, c: 5.5, f: 34, por: 30, src: 'USDA' },
  { id: 'x_requeijao_light', n: 'Queijo, requeijão, light', e: '🧀', g: 'lact', k: 187, p: 11, c: 3, f: 15, por: 30, src: 'Rótulo' },
  { id: 'x_coalho', n: 'Queijo, coalho', e: '🧀', g: 'lact', k: 320, p: 22, c: 2, f: 25, por: 40, src: 'Rótulo' },
  { id: 'x_kefir', n: 'Kefir, natural', e: '🥛', g: 'lact', k: 41, p: 3.8, c: 4.5, f: 1, por: 200, src: 'USDA' },
  { id: 'x_bebida_amendoa', n: 'Bebida vegetal, amêndoa, sem açúcar', e: '🥛', g: 'bebida', k: 15, p: 0.6, c: 0.6, f: 1.1, por: 200, src: 'USDA' },
  // cereais, pães e massas
  { id: 'x_granola', n: 'Granola', e: '🥣', g: 'carbo', k: 420, p: 9, c: 68, f: 13, por: 40, src: 'Rótulo' },
  { id: 'x_aveia_farelo', n: 'Aveia, farelo', e: '🥣', g: 'carbo', k: 246, p: 17.3, c: 66.2, f: 7, por: 15, src: 'USDA' },
  { id: 'x_chia', n: 'Chia, semente', e: '🌱', g: 'gord', k: 486, p: 16.5, c: 42.1, f: 30.7, por: 15, src: 'USDA' },
  { id: 'x_psyllium', n: 'Psyllium, casca, pó', e: '🌱', g: 'carbo', k: 200, p: 2, c: 88, f: 1, por: 5, src: 'Rótulo' },
  { id: 'x_quinoa_coz', n: 'Quinoa, cozida', e: '🍚', g: 'carbo', k: 120, p: 4.4, c: 21.3, f: 1.9, por: 100, src: 'USDA' },
  { id: 'x_quinoa_floc', n: 'Quinoa, flocos', e: '🥣', g: 'carbo', k: 368, p: 14.1, c: 64.2, f: 6.1, por: 20, src: 'USDA' },
  { id: 'x_goma_tapioca', n: 'Tapioca, goma hidratada', e: '🫓', g: 'carbo', k: 240, p: 0, c: 59, f: 0, por: 60, src: 'Rótulo' },
  { id: 'x_arroz_parb', n: 'Arroz, parboilizado, cozido', e: '🍚', g: 'carbo', k: 123, p: 2.9, c: 26, f: 0.4, por: 150, src: 'USDA' },
  { id: 'x_macarrao_coz', n: 'Macarrão, trigo, cozido', e: '🍝', g: 'carbo', k: 158, p: 5.8, c: 30.9, f: 0.9, por: 150, src: 'USDA' },
  { id: 'x_macarrao_int', n: 'Macarrão, integral, cozido', e: '🍝', g: 'carbo', k: 149, p: 6, c: 30.1, f: 1.7, por: 150, src: 'USDA' },
  { id: 'x_pao_sirio', n: 'Pão, sírio', e: '🫓', g: 'carbo', k: 275, p: 9.1, c: 55.7, f: 1.2, por: 50, src: 'USDA' },
  { id: 'x_wrap', n: 'Wrap, tortilha de trigo', e: '🌯', g: 'carbo', k: 300, p: 8, c: 50, f: 7.5, por: 40, src: 'Rótulo' },
  { id: 'x_biscoito_arroz', n: 'Biscoito, de arroz', e: '🍘', g: 'carbo', k: 387, p: 8.2, c: 81.5, f: 2.8, por: 10, src: 'USDA' },
  { id: 'x_barra_cereal', n: 'Barra de cereal', e: '🍫', g: 'doce', k: 380, p: 5, c: 70, f: 9, por: 25, src: 'Rótulo' },
  // gorduras, oleaginosas e doces
  { id: 'x_pasta_amendoim', n: 'Pasta de amendoim, integral', e: '🥜', g: 'gord', k: 588, p: 25, c: 20, f: 50, por: 15, src: 'USDA' },
  { id: 'x_oleo_coco', n: 'Óleo, de coco', e: '🥥', g: 'gord', k: 862, p: 0, c: 0, f: 100, por: 5, src: 'USDA' },
  { id: 'x_choc_70', n: 'Chocolate, amargo, 70% cacau', e: '🍫', g: 'doce', k: 598, p: 7.8, c: 45.9, f: 42.6, por: 20, src: 'USDA' },
  { id: 'x_geleia', n: 'Geleia, de fruta', e: '🍓', g: 'doce', k: 278, p: 0.4, c: 68.9, f: 0.1, por: 15, src: 'USDA' },
  // frutas e bebidas
  { id: 'x_uva_passa', n: 'Uva, passa', e: '🍇', g: 'fruta', k: 299, p: 3.1, c: 79.2, f: 0.5, por: 20, src: 'USDA' },
  { id: 'x_mirtilo', n: 'Mirtilo, cru', e: '🫐', g: 'fruta', k: 57, p: 0.7, c: 14.5, f: 0.3, por: 100, src: 'USDA' },
  { id: 'x_framboesa', n: 'Framboesa, crua', e: '🍓', g: 'fruta', k: 52, p: 1.2, c: 11.9, f: 0.7, por: 100, src: 'USDA' },
  { id: 'x_cha_verde', n: 'Chá, verde, infusão', e: '🍵', g: 'bebida', k: 1, p: 0, c: 0, f: 0, por: 200, src: 'USDA' },
];
