// Posts caption blocks to the PonkiOS receiver on this PC. Nothing goes anywhere else.
function badge(text, color) {
  chrome.action.setBadgeText({ text });
  if (color) chrome.action.setBadgeBackgroundColor({ color });
}

// While PonkiOS is in a class, the browser itself denies Meet the microphone and camera.
// No button on the page can turn them on. The owner's own rules are not touched.
const DEVICES = ["microphone", "camera"];
const MEET = "https://meet.google.com/*";

async function silence() {
  for (const d of DEVICES) {
    await chrome.contentSettings[d].set({ primaryPattern: MEET, setting: "block" });
  }
  for (const d of DEVICES) {
    const now = await chrome.contentSettings[d].get({ primaryUrl: "https://meet.google.com/" });
    if (now.setting !== "block") return false;
  }
  return true;
}

async function release() {
  for (const d of DEVICES) await chrome.contentSettings[d].clear({});
  await chrome.storage.session.remove("classTab");
}

async function session({ meeting, status, inside }, tab, port, token) {
  let wanted = null;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ meeting, status }),
    });
    if (response.status === 200) wanted = await response.json();
  } catch {
    // No class is being followed now.
  }
  const { classTab } = await chrome.storage.session.get("classTab");
  if (wanted?.join === meeting && !wanted.leave) {
    try {
      await chrome.storage.session.set({ classTab: tab });
      return { ...wanted, silent: await silence() };
    } catch {
      return { ...wanted, silent: false }; // not proven: join.js will not enter
    }
  }
  // Lifted only once the tab that was in the class is out of it.
  if (classTab !== undefined && classTab === tab && !inside) await release();
  return wanted;
}

chrome.tabs.onRemoved.addListener(async (tab) => {
  const { classTab } = await chrome.storage.session.get("classTab");
  if (classTab === tab) await release();
});
// A browser that closed during a class must not stay blocked.
chrome.runtime.onStartup.addListener(release);
chrome.runtime.onInstalled.addListener(release);

// The setup page's address on this PC, or null for any other page.
function setupOrigin(url) {
  const page = URL.canParse(url ?? "") ? new URL(url) : null;
  const local = page?.protocol === "http:" && page.hostname === "127.0.0.1";
  return local && page.pathname === "/ponki-meet" ? page.origin : null;
}

async function pair(origin, secret) {
  try {
    const response = await fetch(`${origin}/ponki-meet/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ version: chrome.runtime.getManifest().version }),
    });
    if (response.status !== 200) return false;
    const { token, port } = await response.json();
    if (typeof token !== "string" || token.length < 32) return false;
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
    await chrome.storage.local.set({ token, port });
    badge("");
    return true;
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const origin = sender.id === chrome.runtime.id ? setupOrigin(sender.url) : null;
  if (origin && message.kind === "pair") {
    pair(origin, String(message.secret)).then(reply);
    return true;
  }
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith("https://meet.google.com/")) {
    return false;
  }
  (async () => {
    const { port = 8765, token = "" } = await chrome.storage.local.get(["port", "token"]);
    if (!token) {
      badge("?", "#b45309");
      reply(false);
      return;
    }
    if (message.kind === "session") {
      reply(await session(message, sender.tab?.id, port, token));
      return;
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/captions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(message),
      });
      const ok = response.status === 204;
      badge(ok ? "on" : String(response.status), ok ? "#15803d" : "#b91c1c");
      reply(ok || response.status === 400); // 400 will not get better by resending
    } catch {
      badge("off", "#6b7280"); // `ponki classes live` is not running
      reply(false);
    }
  })();
  return true;
});
