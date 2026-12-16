const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const bg = fs.readFileSync("background.js","utf8");
const popup = fs.readFileSync("popup/popup.js","utf8");
const ctx = {isSensitiveField: label => label === "Password"};
vm.runInNewContext(bg.slice(bg.indexOf("function checkedAnswers"),bg.indexOf("// text/docx-extracted")) +
  bg.slice(bg.indexOf("function newerBuild"),bg.indexOf("async function checkRelease")),ctx);
assert(ctx.newerBuild("2.0.10","2.0.9"));
for (const v of ["2.0.10","1.9.99","2.0.x","2.0.11-beta"]) assert(!ctx.newerBuild(v,"2.0.10"));
const skill = [{index:0,type:"skills"}];
assert.equal(ctx.checkedAnswers(skill,{summary:"Python and C++"},[{index:0,value:["Python","C","Go"]}])[0].value.join(),"python");
(async () => {
  const browser = await require(process.env.PLAYWRIGHT || "playwright")[process.env.ENGINE || "chromium"].launch({executablePath:process.env.BROWSER_PATH});
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <select aria-label="Country"><option value="">Select</option><option value="pt">Portugal</option></select>
      <input aria-label="Name" onchange="this.value=''">
      <input aria-label="Password" type="password">
      <button type="button" aria-label="Degree" aria-haspopup="listbox" aria-controls="degrees"
        onclick="degrees.hidden=false">Choose</button>
      <div id="degrees" role="listbox" hidden><div role="option" onclick="this.parentNode.previousElementSibling.innerText=this.innerText;degrees.hidden=true">Doctorate</div></div>
      <div role="group"><span class="chip">Python</span>
      <input aria-label="Skills" role="combobox" aria-controls="choices">
      <div id="choices" role="listbox" hidden></div></div>
      <script>
      const input = document.querySelector('[aria-label=Skills]');
      input.oninput = () => setTimeout(() => {
        choices.hidden=false;
        const option=document.createElement("div");
        option.role="option"; option.innerText=input.value;
        option.onclick=()=>{option.className="chip";input.before(option);input.value="";choices.hidden=true;};
        choices.replaceChildren(option);
      },240);
      </script>`);
    await page.addScriptTag({content:popup.slice(popup.indexOf("function scanFormsInPage"),popup.indexOf("function scrapeJobContextInPage"))});
    const fields = await page.evaluate(() => scanFormsInPage());
    assert.equal(fields.length,4);
    const values=["portugal","Name","Doctorate",["Python","SQL","SQL","Go","Rust"]];
    const answers=ctx.checkedAnswers(fields,{skills:["Python","SQL","Rust"]},values.map((value,index)=>({index,value})));
    const report=await page.evaluate(a=>fillFormsInPage(a),answers);
    assert.deepEqual(report,{filled:3,skills:2,failed:["Name"]});
    assert.deepEqual(await page.locator(".chip").allTextContents(),["Python","SQL","Rust"]);
    console.log("Autofill and version checks passed");
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
