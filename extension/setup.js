// Runs only on PonkiOS's own setup page (`ponki classes setup`, 127.0.0.1).
// It tells the page that the extension is here and, when the owner clicks, asks the background
// to fetch the token. The page never sees the token.
(() => {
  const root = document.documentElement;
  root.dataset.ponkiMeet = chrome.runtime.getManifest().version;
  document.addEventListener("click", async (event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    if (!event.target.closest("#connect")) return;
    root.dataset.ponkiPair = "working";
    const paired = await chrome.runtime
      .sendMessage({ kind: "pair", secret: location.hash.slice(1) })
      .catch(() => false);
    root.dataset.ponkiPair = paired === true ? "ok" : "failed";
  });
})();
