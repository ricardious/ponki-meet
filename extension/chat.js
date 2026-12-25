// Reads the class chat the owner sees. It never writes in it or opens a link.
const PonkiChat = (() => {
  const PANEL = ["Mensajes de la llamada", "Mensajes en la llamada", "Chat", "In-call messages"]
    .map((l) => `[aria-label="${l}"]:not(button):not([role="button"])`)
    .join(",");
  const SPLIT = /https?:\/\/[^\s<>"']+/g;

  // Google wraps the links of a chat in its own redirect.
  function plain(link) {
    try {
      const url = new URL(link);
      const target =
        /(^|\.)google\.com$/.test(url.hostname) && url.pathname === "/url"
          ? (url.searchParams.get("q") ?? url.searchParams.get("url"))
          : null;
      const result = target ? new URL(target) : url;
      return /^https?:$/.test(result.protocol) ? result.href : "";
    } catch {
      return "";
    }
  }

  function links(node, text) {
    const found = [...node.querySelectorAll("a[href]")].map((a) => plain(a.href));
    for (const raw of text.match(SPLIT) ?? []) found.push(plain(raw.replace(/[.,;:)\]]+$/, "")));
    return [...new Set(found.filter((l) => l && l.length <= 2000))].slice(0, 10);
  }

  // Messages not handed over yet. `sent` holds the ids already accepted.
  function read(doc, sent) {
    const out = [];
    const nodes = [...doc.querySelectorAll("[data-message-id]")].filter(
      (n) => !n.parentElement?.closest("[data-message-id]"),
    );
    for (const node of nodes) {
      const id = node.getAttribute("data-message-id");
      const text = (node.innerText ?? node.textContent).replace(/\s+/g, " ").trim();
      if (id && text && !sent.has(id)) out.push({ id: id.slice(0, 200), text, node });
    }
    // If Meet renames its messages, the links in the chat panel are still found.
    if (nodes.length === 0) {
      for (const a of doc.querySelectorAll(PANEL.split(",").map((p) => `${p} a[href]`).join(","))) {
        const link = plain(a.href);
        if (link && !sent.has(link)) out.push({ id: link.slice(0, 200), text: link, node: a });
      }
    }
    return out
      .slice(0, 50)
      .map(({ id, text, node }) => ({ id, text: text.slice(0, 2000), links: links(node, text) }));
  }
  return { read };
})();
globalThis.PonkiChat = PonkiChat;
