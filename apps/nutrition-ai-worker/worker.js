export default { async fetch(request, env) { return Response.json({error:"nutrition_ai_disabled"},{status:503,headers:{"Cache-Control":"no-store"}}); } };
