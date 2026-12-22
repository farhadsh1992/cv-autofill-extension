const vm = require("node:vm");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const event = {addListener() {}};
const storage = {careerKey:"fixture", grounded:true};
const ctx = vm.createContext({
  chrome:{
    storage:{local:{get:async()=>storage},onChanged:event},
    runtime:{getManifest:()=>({version:"2.0.10"}),onMessage:event,onInstalled:event},
    windows:{onRemoved:event},action:{setPopup(){},onClicked:event}
  },
  console, URL,TextEncoder,TextDecoder, setTimeout, clearTimeout,
  fetch: async (url,opt) => {
    assert.equal(opt.headers.Authorization,"Bearer fixture");
    const result = url.endsWith("/search") ? [{source:"cv",text:"Evidence"}] :
      JSON.stringify({selected:JSON.parse(opt.body).provider});
    return {ok:true,json:async()=>result};
  }
});
ctx.self=ctx;
const load = name => vm.runInContext(fs.readFileSync(name,"utf8"),ctx,{filename:name});
ctx.importScripts = (...files) => files.forEach(load);
load("background.js");
(async()=>{
  for (const id of ["museCli","apple","ollama","claudeSecond","openaiCode","claudeCode"]) {
    const response = await ctx.callAI([{type:"text",text:"test"}],id);
    assert.equal(response.selected,id);
  }
  assert.match(await ctx.buildContextBlock("question"),/Evidence/);
  storage.grounded=false;
  assert.doesNotMatch(await ctx.buildContextBlock("question"),/Evidence/);
  console.log("Provider routing and retrieval consent passed");
})();
