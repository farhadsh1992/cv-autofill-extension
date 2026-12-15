(() => {
  const el = id => document.getElementById(id);
  const connect = (id, action) => {
    el(id).onclick = async () => {
      el(id).disabled = true;
      el("deskMessage").textContent = "Working…";
      try { el("deskMessage").textContent = await action(); }
      catch (err) { el("deskMessage").textContent = err.message; }
      finally { el(id).disabled = false; }
    };
  };
  async function models() {
    const list = await careerRequest("models");
    const { localModel } = await chrome.storage.local.get("localModel");
    el("localModel").replaceChildren(new Option("Configured default", "default"),
      ...list.map(name => new Option(name, name)));
    el("localModel").value = list.includes(localModel) ? localModel : "default";
    return "Connected · " + list.length + " Ollama models";
  }
  el("localModel").onchange = () => chrome.storage.local.set({localModel: el("localModel").value});
  el("grounded").onchange = () => chrome.storage.local.set({grounded: el("grounded").checked});
  chrome.storage.local.get(["careerKey","grounded"]).then(async s => {
    el("grounded").checked = !!s.grounded;
    if (s.careerKey) {
      try { el("deskMessage").textContent = await models(); }
      catch { el("deskMessage").textContent = "Paired · Ollama unavailable"; }
    }
  });
  connect("pairDesk", async () => {
    const careerKey = el("pairCode").value.trim();
    const cvData = await careerRequest("profile", {}, careerKey);
    const old = await chrome.storage.local.get(["cvData","aboutMeNotes","resources","coverLetterText"]);
    const {cvData: previousCv, ...notes} = old;
    await chrome.storage.local.set({careerKey,cvData,...(previousCv ? {previousCv} : {})});
    el("cvJson").value = JSON.stringify(cvData,null,2);
    el("pairCode").value = "";
    if (Object.keys(notes).length) await careerRequest("import",{source:"Extension notes",text:JSON.stringify(notes)});
    return "CV imported. " + await models();
  });
  connect("syncSite", async () => { await careerRequest("sync"); return "Website indexed"; });
  connect("pullModel", async () => {
    await careerRequest("pull",{model:el("modelTag").value.trim()});
    return models();
  });
  connect("addProfile", async () => {
    const text = el("profileText").value.trim();
    if (!text) throw Error("Paste your LinkedIn profile first.");
    await careerRequest("import",{source:"LinkedIn",text});
    el("profileText").value = "";
    return "LinkedIn indexed";
  });
  connect("unpairDesk", async () => {
    await chrome.storage.local.remove(["careerKey","grounded"]);
    el("grounded").checked = false;
    return "Disconnected. Saved CV retained.";
  });
})();
