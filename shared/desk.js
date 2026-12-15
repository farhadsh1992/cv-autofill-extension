async function careerRequest(action, data = {}, key) {
  key ||= (await chrome.storage.local.get("careerKey")).careerKey;
  if (!key) throw Error("Pair with T-802 in Settings → AI first.");
  const res = await fetch("http://127.0.0.1:18764/" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (res.status === 403) throw Error("Check the pairing code from T-802.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
