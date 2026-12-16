const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const opts = fs.readFileSync("options/options.js","utf8");
const bg = fs.readFileSync("background.js","utf8");
const stored = {careerKey:"fixture",taskModels:{},weeklyUpdates:false,cvData:{skills:["Python"]},savedJobs:[],pendingJobMatch:"temporary"};
const buttons = {};
let file, restored, alarm;
const chrome = {
  storage:{local:{get:async keys=>Object.fromEntries(keys.filter(k=>k in stored).map(k=>[k,stored[k]])),set:async d=>{restored=d;}}},
  runtime:{getManifest:()=>({version:"2.0.10"})},
  alarms:{create:async (_,a)=>{alarm=a;},clear:async()=>{alarm=null;},get:async()=>alarm}
};
const ctx = {
  chrome, Blob, AbortSignal, TEXT_COLOR_BUTTONS:[], setTimeout(){}, flash(){}, confirm:()=>true,
  document:{getElementById:()=>({addEventListener:(k,fn)=>buttons[k]=fn}),createElement:()=>({click(){}})},
  URL:{createObjectURL:f=>{file=f;}}, importBackupInput:{addEventListener:(k,fn)=>buttons[k]=fn}, fileToText:f=>f.text(),
  fetch:async()=>({ok:true,json:async()=>({tag_name:"v2.0.11"})})
};
vm.runInNewContext(opts.slice(opts.indexOf("const exportBackupBtn"),opts.indexOf("// ---- Jobs ----",opts.indexOf("const exportBackupBtn"))) +
  bg.slice(bg.indexOf("const releaseAlarm"),bg.indexOf("chrome.runtime.onMessage",bg.indexOf("const releaseAlarm"))),ctx);
(async()=>{
  await buttons.click();
  ctx.importBackupInput.files=[file];
  await buttons.change();
  const {pendingJobMatch,...expected}=stored;
  assert.deepEqual(JSON.parse(JSON.stringify(restored)),expected);
  await ctx.scheduleReleaseCheck();
  assert.equal(alarm,null);
  stored.weeklyUpdates=true;
  await ctx.scheduleReleaseCheck();
  assert.equal(alarm.periodInMinutes,10080);
  assert.equal((await ctx.checkRelease()).available,true);
  console.log("Settings round trip, weekly schedule and update detection passed");
})();
