import assert from "node:assert/strict";
import test from "node:test";
import * as api from "../src/nutrition-engine.mjs";
function runTests(api, assert) {
  const {nutrientsForGrams:calc,sumNutrients:sum,mealRange:range,measureToGrams:measure,parseVisionResult:parse,buildVisionMessages:prompt}=api;
  const chicken={kcal:165,protein:31,carbs:0,fat:3.6,fiber:0},rice={kcal:130,protein:2.7,carbs:28.2,fat:0.3,fiber:0.4},oil={kcal:884,protein:0,carbs:0,fat:100,fiber:0};
  const eq=(x,y)=>assert(Math.abs(x-y)<1e-9,`${x} != ${y}`);
  const reject=(fn)=>{let threw=false;try{fn()}catch{threw=true}assert(threw,"expected rejection");};
  const cases=[
    ["150g pollo",()=>{const n=calc(chicken,150);eq(n.kcal,247.5);eq(n.protein,46.5);eq(n.fat,5.4);}],
    ["200g arroz",()=>{const n=calc(rice,200);eq(n.kcal,260);eq(n.carbs,56.4);eq(n.fiber,.8);}],
    ["14g aceite",()=>{const n=calc(oil,14);eq(n.kcal,123.76);eq(n.fat,14);}],
    ["total comida",()=>{const n=sum([calc(chicken,150),calc(rice,200),calc(oil,14)]);eq(n.kcal,631.26);eq(n.protein,51.9);eq(n.carbs,56.4);eq(n.fat,20);}],
    ["null no equivale a cero",()=>{const n=sum([calc({...chicken,fiber:null},100),calc(rice,100)]);assert(n.fiber===null,"null lost");eq(n.kcal,295);}],
    ["rangos",()=>{const n=range([{per100g:chicken,min:100,grams:150,max:200}]);eq(n.min.kcal,165);eq(n.estimate.kcal,247.5);eq(n.max.kcal,330);}],
    ["medida casera",()=>{eq(measure({grams:14},.5),7);reject(()=>measure({grams:14},0));}],
    ["gramos invalidos",()=>{for(const g of [0,-1,1501,NaN,Infinity,"100"])reject(()=>calc(chicken,g));}],
    ["nutrientes invalidos",()=>{reject(()=>calc({...chicken,kcal:-1},100));reject(()=>calc({...chicken,protein:undefined},100));}],
    ["rango invertido",()=>reject(()=>range([{per100g:rice,min:200,grams:100,max:250}]))],
    ["JSON valido",()=>{const data={status:"ok",items:[{food_id:"rice",grams:100,min:50,max:150}],questions:[{kind:"portion",text:"¿Tamaño?"},{kind:"oil",text:"¿Usaste aceite?"}],unknown_foods:[]};const x=parse(JSON.stringify(data),["rice"]);assert(x.questions[0].kind==="oil","wrong priority");}],
    ["objeto nativo Cloudflare",()=>assert(parse({status:"no_food",items:[],questions:[],unknown_foods:[]},["rice"]).status==="no_food","status")],
    ["ID inventado",()=>reject(()=>parse({status:"ok",items:[{food_id:"fake",grams:100,min:50,max:150}],questions:[],unknown_foods:[]},["rice"]))],
    ["ID repetido",()=>{const i={food_id:"rice",grams:100,min:50,max:150};reject(()=>parse({status:"ok",items:[i,i],questions:[],unknown_foods:[]},["rice"]));}],
    ["IA no puede aportar kcal",()=>reject(()=>parse({status:"ok",items:[{food_id:"rice",grams:100,min:50,max:150,kcal:200}],questions:[],unknown_foods:[]},["rice"]))],
    ["no comida sin elementos",()=>reject(()=>parse({status:"no_food",items:[{food_id:"rice",grams:100,min:50,max:150}],questions:[],unknown_foods:[]},["rice"]))],
    ["JSON malformado",()=>reject(()=>parse("```json\n{}",["rice"]))],
    ["preguntas duplicadas",()=>reject(()=>parse({status:"uncertain",items:[],questions:[{kind:"oil",text:"¿Aceite?"},{kind:"oil",text:"¿Cuánto aceite?"}],unknown_foods:[]},["rice"]))],
    ["catalogo sin macros en prompt",()=>{const msg=prompt([{id:"rice",name:"Arroz",per100g:rice}]);assert(!msg[1].content.includes("per100g"),"nutrients leaked");assert(msg[1].content.includes("rice"),"missing ID");}],
    ["alimento desconocido admitido",()=>assert(parse({status:"ok",items:[],questions:[],unknown_foods:["milanesa"]},["rice"]).unknown_foods.length===1,"unknown missing")],
  ];
  return cases.map(([name,fn])=>{fn();return name;});
}
test("nutrition engine and vision contract: 20 cases",()=>{const passed=runTests(api,assert.ok);assert.equal(passed.length,20);});

 test("prompt: no muestra un enum unido con barras ni un peso de ejemplo",()=>{const messages=api.buildVisionMessages([{id:"rice",name:"Arroz"}]); const prompt=messages.map(m=>m.content).join("\n"); assert.ok(!prompt.includes("oil|butter"));assert.ok(!prompt.includes('"grams":100'));assert.ok(prompt.includes("Máximo 3"));});
 test("rechaza un JSON truncado con preguntas repetidas",()=>assert.throws(()=>api.parseVisionResult('{"status":"ok","items":[],"questions":[',["rice"])));
 test("rechaza un kind que contiene toda la lista de opciones",()=>assert.throws(()=>api.parseVisionResult({status:"ok",items:[],questions:[{kind:"oil|butter",text:"¿Aceite?"}],unknown_foods:["pollo"]},["rice"])));

test("acepta JSON envuelto en un bloque ```json completo", () => {
  const body = '{"status":"ok","items":[{"food_id":"rice","grams":150,"min":100,"max":200}],"questions":[],"unknown_foods":[]}';
  for (const raw of ["```json\n" + body + "\n```", "```\n" + body + "\n```", "  ```JSON\r\n" + body + "\r\n```  ", "```json " + body + "```"]) {
    const result = api.parseVisionResult(raw, ["rice"]);
    assert.equal(result.items[0].grams, 150);
  }
});
test("sigue rechazando bloques sin cerrar, texto extra o dos bloques", () => {
  const body = '{"status":"ok","items":[],"questions":[],"unknown_foods":["pollo"]}';
  for (const raw of ["```json\n" + body, "Acá está:\n```json\n" + body + "\n```", "```json\n" + body + "\n```\n```json\n" + body + "\n```"]) {
    assert.throws(() => api.parseVisionResult(raw, ["rice"]));
  }
});
test("el bloque limpio pasa por las mismas validaciones (no deja colar calorías)", () => {
  const raw = '```json\n{"status":"ok","items":[{"food_id":"rice","grams":100,"min":50,"max":150,"kcal":200}],"questions":[],"unknown_foods":[]}\n```';
  assert.throws(() => api.parseVisionResult(raw, ["rice"]));
});
