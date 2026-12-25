// Enters a class PonkiOS asked for, in the owner's own browser.
// Only the meeting code the receiver on this PC names; never with the microphone or camera on:
// background.js blocks both in the browser, and here Meet's own buttons are kept off.
// It does not talk, write in the chat or answer for the owner.
const PonkiJoin = (() => {
  const LEAVE = /^(salir de la llamada|abandonar (la )?llamada|leave call)/i;
  const CAPTIONS_ON = /^(activar (los )?subt[ií]tulos|turn on captions)/i;
  const CHAT = /^(chatear con todos|chat con todos|abrir (el )?chat|chat with everyone)/i;
  const NO_DEVICES =
    /^(continuar sin (el )?micr[oó]fono (ni|y) (la )?c[aá]mara|continue without microphone and camera)$/i;
  const JOIN =
    /^(unirse ahora|unirme ahora|solicitar unirse|solicitar unirme|pedir unirse|pedir unirme|join now|ask to join)$/i;
  const REGION = ["Subtítulos", "Captions", "Subtitles"]
    .map((l) => `div[role="region"][aria-label="${l}"]`)
    .join(",");
  const RETRY_MS = 60000;

  const buttons = (doc) => [...doc.querySelectorAll('button,[role="button"]')];
  const byLabel = (doc, re) =>
    buttons(doc).find((b) => re.test((b.getAttribute("aria-label") ?? "").trim()));
  const byText = (doc, re) =>
    buttons(doc).find((b) =>
      [b, ...b.querySelectorAll("span")].some((e) => re.test(e.textContent.trim())),
    );
  const device = (doc, re) =>
    buttons(doc).find(
      (b) => b.hasAttribute("data-is-muted") && re.test(b.getAttribute("aria-label") ?? ""),
    );

  // Turns off whatever is on. True when it found something on.
  function hush(doc) {
    const on = [device(doc, /micr/i), device(doc, /c[aá]mara|camera/i)].filter(
      (d) => d?.getAttribute("data-is-muted") === "false",
    );
    for (const d of on) d.click();
    return on.length > 0;
  }

  // In a class PonkiOS entered, also when nobody answers on this PC any more.
  function guard(doc, memory) {
    const inside = Boolean(memory.entered && byLabel(doc, LEAVE));
    if (inside) hush(doc);
    return inside;
  }

  // One look at the page. Returns what is happening, for the receiver.
  function step(doc, code, session, memory, now = Date.now()) {
    if (!session?.join || code !== session.join) return "";
    const leave = byLabel(doc, LEAVE);
    if (leave) {
      if (session.leave) {
        if (!memory.entered) return "left"; // the owner came in alone: the owner decides
        leave.click();
        memory.entered = false;
        return "left";
      }
      if (memory.entered && !memory.chat) {
        // Meet only renders the messages of an open panel. Once: the owner may close it.
        const chat = byLabel(doc, CHAT);
        if (chat) {
          memory.chat = true;
          if (chat.getAttribute("aria-pressed") !== "true") chat.click();
        }
      }
      if (doc.querySelector(REGION)) return "captions";
      byLabel(doc, CAPTIONS_ON)?.click();
      return "joined";
    }
    if (session.leave) return "left";
    const without = byText(doc, NO_DEVICES);
    if (without) {
      without.click();
      return "lobby";
    }
    const enter = byText(doc, JOIN);
    if (!enter) return memory.entered ? "waiting" : "lobby";
    // Entering needs the browser's block confirmed and nothing on in the page.
    if (hush(doc) || session.silent !== true) return "blocked";
    if (memory.clicked && now - memory.clicked < RETRY_MS) return "waiting";
    memory.clicked = now;
    memory.entered = true;
    enter.click();
    return "waiting";
  }
  return { step, guard };
})();
globalThis.PonkiJoin = PonkiJoin;
