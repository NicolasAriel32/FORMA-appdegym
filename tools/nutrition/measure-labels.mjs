// Traduce al español las medidas caseras que vienen de USDA (en inglés y en pulgadas/onzas).
// Los gramos no se tocan: solo cambia el texto que ve el usuario. El texto original se conserva
// en `label_en` para poder rastrear cada medida hasta USDA.

const INCH_CM = 2.54;

// Frases completas o difíciles de traducir palabra por palabra.
const PHRASES = [
  ["NLEA serving", "porción estándar EE.UU."],
  ["NLEA Serving", "porción estándar EE.UU."],
  ["unit (yield from 1 lb ready-to-cook chicken)", "presa (rinde de 450 g de pollo listo para cocinar)"],
  ["breast, bone and skin removed", "pechuga, sin hueso ni piel"],
  ["thigh without skin", "muslo sin piel"],
  ["thigh with skin", "muslo con piel"],
  ["drumstick without skin", "pata sin piel"],
  ["drumstick with skin", "pata con piel"],
  ["steak, excluding refuse (yield from 1 raw steak, with refuse, weighing 154 g)", "bife cocido sin desperdicio (de un bife crudo de 154 g)"],
  ["piece, cooked, excluding refuse (yield from 1 lb raw meat with refuse)", "pieza cocida sin desperdicio (de 450 g de carne cruda)"],
  ["steak (yield from 475 g raw meat)", "bife (de 475 g de carne cruda)"],
  ["chop, excluding refuse (yield from 1 raw chop, with refuse, weighing 151 g)", "chuleta sin desperdicio (de una chuleta cruda de 151 g)"],
  ["cup, solid or chunks", "taza, en trozos"],
  ["cup (4.86 large eggs)", "taza (unos 5 huevos grandes)"],
  ["cup, fluid (yields 2 cups whipped)", "taza líquida (rinde 2 tazas batida)"],
  ["pat (1\" sq, 1/3\" high)", "porción individual (cubito de 2,5 cm)"],
  ["small or thin/very thin slice", "rebanada fina"],
  ["medium or regular slice", "rebanada mediana"],
  ["large or thick slice", "rebanada gruesa"],
  ["slice, crust not eaten", "rebanada sin corteza"],
  ["slice, snack-size", "rebanada chica"],
  ["crackers square (1 serving)", "galletitas cuadradas (1 porción)"],
  ["cracker square", "galletita cuadrada"],
  ["cracker, round large", "galletita redonda grande"],
  ["cracker, oyster", "galletita chica tipo ostra"],
  ["cracker, rectangle", "galletita rectangular"],
  ["cup oyster crackers", "taza de galletitas chicas"],
  ["mini croissant", "medialuna mini"],
  ["small croissant", "medialuna chica"],
  ["medium croissant", "medialuna mediana"],
  ["large croissant", "medialuna grande"],
  ["crescent roll", "medialuna de manteca"],
  ["prepackaged single serving", "porción individual envasada"],
  ["can drained, rinsed", "lata escurrida y enjuagada"],
  ["cup drained, rinsed", "taza escurrida y enjuagada"],
  ["fry, NS as to shape", "papa frita (bastón)"],
  ["shoestring", "papa frita pay"],
  ["straight cut", "papa frita bastón"],
  ["spiral or curly", "papa frita en espiral"],
  ["crinkle cut", "papa frita ondulada"],
  ["sweetpotato", "batata"],
  ["Italian tomato", "tomate perita"],
  ["plum tomato", "tomate perita"],
  ["cup cherry tomatoes", "taza de tomates cherry"],
  ["cherry tomatoes", "tomates cherry"],
  ["wedge (1/4 of medium tomato)", "gajo (1/4 de tomate mediano)"],
  ["eggplant, peeled (yield from 1-1/4 lb)", "berenjena pelada (de una de 570 g)"],
  ["eggplant, unpeeled (approx 1-1/4 lb)", "berenjena con piel (unos 570 g)"],
  ["large (2-1/4 per pound, approx 3-3/4\" long, 3\" dia.)", "grande (unos 200 g, 9,5 cm de largo)"],
  ["medium (approx 2-3/4\" long, 2-1/2 dia.)", "mediano (7 cm de largo)"],
  ["avocado, NS as to Florida or California", "palta"],
  ["pint as purchased, yields", "caja de 1/2 litro, rinde"],
  ["melon (15\" long x 7-1/2\" dia)", "sandía entera (38 cm de largo)"],
  ["wedge (approx 1/16 of melon)", "tajada (1/16 de sandía)"],
  ["wedge or slice (1/8 of one 2-1/8\" dia lemon)", "rodaja (1/8 de limón)"],
  ["cup arils (seed/juice sacs)", "taza de granos"],
  ["miniature box (.5 oz)", "cajita mini (14 g)"],
  ["small box (1.5 oz)", "cajita chica (43 g)"],
  ["oz (60 raisins)", "onza (60 pasas)"],
  ["oz (23 whole kernels)", "onza (23 almendras)"],
  ["oz (14 halves)", "onza (14 mitades)"],
  ["cup, in shell, edible yield (7 nuts)", "taza con cáscara, parte comestible (7 nueces)"],
  ["cup shelled (50 halves)", "taza pelada (50 mitades)"],
  ["cup, with hulls, edible yield", "taza con cáscara, parte comestible"],
  ["tsp or 1 packet", "cucharadita o 1 sobre"],
  ["serving packet", "sobre individual"],
  ["serving 1 cube", "cubito"],
  ["drink box (8.45 fl oz)", "cajita de bebida (250 ml)"],
  ["fl oz (no ice)", "onza líquida, sin hielo (30 ml)"],
  ["fl oz (with ice)", "onza líquida, con hielo (30 ml)"],
  ["fl oz (NFS)", "onza líquida (30 ml)"],
  ["can (12 fl oz)", "lata (355 ml)"],
  ["bottle (16.9 fl oz or 500 ml)", "botella (500 ml)"],
  ["bottle (20 fl oz)", "botella (591 ml)"],
  ["child/senior drink", "vaso infantil"],
  ["small drink", "vaso chico"],
  ["medium drink", "vaso mediano"],
  ["large drink", "vaso grande"],
  ["extra large drink", "vaso extra grande"],
  ["bar, miniature", "barrita mini"],
  ["bar (1.55 oz)", "barra (44 g)"],
  ["cup chips", "taza de chips"],
  ["grams 1 serving", "gramos (1 porción)"],
  ["slice, NFS", "feta"],
  ["oz, boneless", "onza sin hueso"],
  ["surface inch", "trozo de 2,5 × 2,5 cm"],
  ["cubic inch", "cubo de 2,5 cm"],
  ["can (12.5 oz), drained", "lata (354 g), escurrida"],
  ["can (3.75 oz)", "lata (106 g)"],
  ["small (2-2/3\" x 1/2\" x 1/4\")", "chica (7 cm)"],
  ["sardines", "sardinas"],
  ["container (6 oz)", "pote (170 g)"],
  ["container (8 oz)", "pote (227 g)"],
  ["container (4 oz)", "pote (113 g)"],
  ["package, small (3 oz)", "paquete chico (85 g)"],
  ["package (5 oz)", "paquete (142 g)"],
  ["package (6 oz)", "paquete (170 g)"],
  ["package (7 oz)", "paquete (198 g)"],
  ["package (10 oz)", "paquete (284 g)"],
  ["slice (1 oz)", "feta (28 g)"],
  ["cup (8 fl oz)", "taza (240 ml)"],
  ["cup (not packed)", "taza (sin apretar)"],
  ["cup, packed", "taza (apretada)"],
  ["cup, with pits, yields", "taza con carozo, rinde"],
  ["cup, without pits", "taza sin carozo"],
  ["fruit without refuse", "fruta sin cáscara ni semillas"],
  ["fruit yields", "fruta, rinde"],
  ["Potato large", "papa grande"],
  ["Potato medium", "papa mediana"],
  ["Potato small", "papa chica"],
  ["potato large", "papa grande"],
  ["potato medium", "papa mediana"],
  ["potato small", "papa chica"],
  ["small, raw, yields", "chica cruda, rinde"],
  ["medium, raw, yields", "mediana cruda, rinde"],
  ["large, raw, yields", "grande cruda, rinde"],
  ["oz, raw, yields", "onza cruda, rinde"],
  ["head large", "planta grande"],
  ["head medium", "planta mediana"],
  ["head small", "planta chica"],
  ["head, large", "planta grande"],
  ["head, medium", "planta mediana"],
  ["head, small", "planta chica"],
  ["leaf inner", "hoja interior"],
  ["leaf outer", "hoja exterior"],
  ["leaf, large", "hoja grande"],
  ["leaf, medium", "hoja mediana"],
  ["stalk, large", "tallo grande"],
  ["stalk, medium", "tallo mediano"],
  ["stalk, small", "tallo chico"],
  ["strip large", "tira grande"],
  ["strip medium", "tira mediana"],
  ["spear (about", "tallo (unos"],
  ["thin slice", "rebanada fina"],
  ["packet (0.5 oz)", "sobre (14 g)"],
  ["large whole", "grande"],
  ["medium whole", "mediana"],
  ["small whole", "chica"],
  ["watermelon balls", "bolitas de sandía"],
  ["cantaloupe balls", "bolitas de melón"],
  ["melon, large", "melón grande"],
  ["melon, medium", "melón mediano"],
  ["melon, small", "melón chico"],
  ["wedge, large (1/8 of large melon)", "tajada grande (1/8 de melón grande)"],
  ["wedge, medium (1/8 of medium melon)", "tajada mediana (1/8 de melón mediano)"],
  ["wedge, small (1/8 of small melon)", "tajada chica (1/8 de melón chico)"],
  ["prune, pitted", "ciruela pasa sin carozo"],
  ["tbsp, whipped", "cucharada, batida"],
  ["cup, whipped", "taza, batida"],
  ["extra large", "extra grande"],
  ["extra small", "extra chica"],
  ["chopped or diced", "picada o en cubos"],
  ["chopped or sliced", "picada o en rodajas"],
  ["pieces or slices", "en trozos o rodajas"],
  ["pieces or chips", "en trozos o chips"],
  ["quartered or chopped", "en cuartos o picada"],
  ["strips or slices", "en tiras o rodajas"],
  ["(1\" cubes)", "(cubos de 2,5 cm)"],
  ["1/2\" pieces", "en trozos de 1 cm"],
  ["(1/2\" pieces)", "(trozos de 1 cm)"],
  ["(1\" pieces)", "(trozos de 2,5 cm)"],
  ["less than", "menos de"],
  ["or longer", "o más"],
  ["ring (", "aro ("],
  ["raw)", "crudo)"],
  ["thick/large", "gruesa"],
  ["thin/small", "fina"],
  ["not packed", "sin apretar"],
  ["packed", "apretada"],
];

// Palabras sueltas (después de las frases).
const WORDS = {
  cup: "taza", cups: "tazas", tablespoon: "cucharada", tbsp: "cucharada", tsp: "cucharadita",
  oz: "onza", "fl oz": "onza líquida", quart: "cuarto de galón (946 ml)", piece: "pieza", pieces: "en trozos",
  package: "paquete", large: "grande", medium: "mediana", small: "chica", slice: "rebanada", slices: "en rodajas",
  sliced: "en rodajas", chopped: "picada", diced: "en cubos", cubes: "en cubos", shredded: "rallada", grated: "rallada",
  whole: "enteros", mashed: "pisada", pureed: "en puré", halves: "en mitades", sections: "en gajos", balls: "en bolitas",
  ground: "molida", crushed: "triturada", slivered: "fileteada", pitted: "sin carozo", chunks: "en trozos",
  fillet: "filet", can: "lata", drained: "escurrida", liver: "hígado", roast: "pieza asada", chop: "chuleta",
  stick: "barra", leaf: "hoja", head: "planta", bunch: "atado", stalk: "tallo", floweret: "ramito", flowerets: "ramitos",
  clove: "diente", cloves: "dientes", rings: "aros", wedge: "gajo", strip: "tira", beet: "remolacha", beans: "chauchas",
  mushroom: "champiñón", carrot: "zanahoria", cherry: "cereza", fruit: "fruta", apricot: "damasco", almond: "almendra",
  peanut: "maní", grapes: "uvas", berries: "frutos", raisins: "pasas", melon: "melón", pomegranate: "granada",
  cucumber: "pepino", crackers: "galletitas", bar: "barra", packet: "sobre", container: "pote", serving: "porción",
  thin: "fina", thick: "gruesa", long: "de largo", dia: "de diámetro", "dia.": "de diámetro", about: "unos",
  approx: "aprox.", inner: "interior", outer: "exterior", in: "en", or: "o", with: "con", without: "sin", of: "de",
  penne: "de penne", farfalle: "de moñitos", rotini: "de tirabuzones", shells: "de caracoles", elbows: "de codito",
  lasagne: "de lasaña", lasagna: "de lasaña", spaghetti: "de spaghetti", eggs: "huevos", waffle: "papa frita waffle",
  arils: "granos", "NS": "", yields: "rinde", extra: "extra", jumbo: "jumbo", sweetpotato: "batata",
};

const FRACTIONS = { "0.5": "½", "0.75": "¾", "0.25": "¼" };

function cm(value) {
  return String(Math.round(value * INCH_CM * 2) / 2).replace(".", ",");
}

function inchesToCm(text) {
  // Rangos sin fracción: 6-7"  5-6"
  text = text.replace(/(\d+)-(\d+)"/g, (_, a, b) => cm(Number(a)) + "-" + cm(Number(b)) + " cm");
  // 2-1/2"  3"  1/4"  8-/1/2" (errata de USDA)  4-2/3"
  return text.replace(/(?:(\d+)-\/?(?=\d+\/))?(\d+(?:\.\d+)?)(?:\/(\d+))?"/g, (match, whole, num, den) => {
    let value = den ? Number(num) / Number(den) : Number(num);
    if (whole) value += Number(whole);
    if (!Number.isFinite(value) || value <= 0) return match;
    return cm(value) + " cm";
  });
}

const SIZES = { "grande": "grandes", "mediana": "medianas", "mediano": "medianas", "chica": "chicas", "extra grande": "extra grandes", "extra chica": "extra chicas", "jumbo": "jumbo" };
const PLURALS = { taza: "tazas", cucharada: "cucharadas", cucharadita: "cucharaditas", onza: "onzas", paquete: "paquetes", rebanada: "rebanadas", lata: "latas", pote: "potes", pieza: "piezas", sobre: "sobres", barra: "barras", hoja: "hojas" };
const SORTED_PHRASES = [...PHRASES].sort((a, b) => b[0].length - a[0].length);

// Correcciones que dependen del alimento (por ejemplo "1 cherry" en el tomate).
const FOOD_OVERRIDES = { tomato: { "1 cherry": "1 tomate cherry" } };

export function translateMeasureLabel(label, foodId) {
  const override = FOOD_OVERRIDES[foodId]?.[label.trim()];
  if (override) return override;
  let text = label.trim();
  const qty = /^(\d+(?:\.\d+)?)\s+(.*)$/.exec(text);
  let amount = null, prefix = "";
  if (qty) {
    amount = Number(qty[1]);
    prefix = FRACTIONS[qty[1]] ?? qty[1].replace(".", ",");
    text = qty[2];
  }
  if (text === "slices") return prefix + " rebanadas";
  if (text === "oz") return prefix + (amount <= 1 ? " onza" : " onzas") + " (" + Math.round(amount * 28.35) + " g)";
  if (text === "fl oz") return prefix + (amount <= 1 ? " onza líquida" : " onzas líquidas") + " (" + Math.round(amount * 29.57) + " ml)";
  // Las frases traducidas se protegen para que el paso de palabras sueltas no las vuelva a tocar.
  const kept = [];
  for (const [en, es] of SORTED_PHRASES) {
    if (text.includes(en)) text = text.split(en).join("\u0001" + (kept.push(es) - 1) + "\u0001");
  }
  text = inchesToCm(text);
  text = text.replace(/\bfl oz\b/g, "onza líquida");
  text = text.replace(/[A-Za-z][A-Za-z.]*/g, (word) => (word in WORDS ? WORDS[word] : word));
  text = text.replace(/\u0001(\d+)\u0001/g, (_, i) => kept[Number(i)]);
  text = text.replace(/ to /g, " a ").replace(/(\d) cm a (\d)/g, "$1 a $2").replace(/cm gruesa/g, "cm de espesor").replace(/(\d) cm ?- ?(\d)/g, "$1-$2");
  text = text.replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
  const plural = amount !== null && amount > 1;
  const size = Object.keys(SIZES).sort((a, b) => b.length - a.length).find((s) => text === s || text.startsWith(s + " ") || text.startsWith(s + ","));
  if (size) {
    const rest = text.slice(size.length);
    const sizeText = plural ? SIZES[size] : size.replace("mediano", "mediana");
    text = (plural ? "unidades " : "unidad ") + sizeText + rest;
  } else if (plural) {
    text = text.replace(/^([a-záéíóúñ]+)/, (w) => PLURALS[w] ?? w);
  }
  return prefix ? prefix + " " + text : text;
}
