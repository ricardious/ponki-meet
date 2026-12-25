import { beforeEach, describe, expect, it } from "vitest";
import background from "../extension/background.js?raw";
import chatSource from "../extension/chat.js?raw";
import source from "../extension/join.js?raw";

type Session = { join: string | null; leave: boolean; silent?: boolean };
type Memory = { entered?: boolean; clicked?: number };
type Step = (d: Document, code: string, s: Session, m: Memory, now?: number) => string;

const CODE = "abc-defg-hij";
const GO: Session = { join: CODE, leave: false, silent: true };
let step: Step;
let guard: (d: Document, m: Memory) => boolean;
let clicks: string[];

function page(html: string) {
  document.body.innerHTML = html;
  clicks = [];
  for (const b of document.querySelectorAll("button")) {
    b.addEventListener("click", () => clicks.push(b.id));
  }
}
const device = (id: string, label: string, muted: string) =>
  `<button id="${id}" aria-label="${label}" data-is-muted="${muted}"></button>`;
const lobby = (mic: string, cam: string) =>
  device("mic", "Desactivar micrófono", mic) +
  device("cam", "Desactivar cámara", cam) +
  `<button id="join"><span>Unirse ahora</span></button>`;

beforeEach(() => {
  new Function(source)();
  ({ step, guard } = (
    globalThis as unknown as { PonkiJoin: { step: Step; guard: typeof guard } }
  ).PonkiJoin);
});

describe("entering a scheduled class", () => {
  it("ignores every other meeting", () => {
    page(lobby("true", "true"));
    expect(step(document, "zzz-zzzz-zzz", GO, {})).toBe("");
    expect(step(document, CODE, { join: null, leave: false }, {})).toBe("");
    expect(clicks).toEqual([]);
  });

  it("turns both devices off and does not enter until it sees them off", () => {
    page(lobby("false", "false"));
    const memory = {};
    expect(step(document, CODE, GO, memory)).toBe("blocked");
    expect(clicks).toEqual(["mic", "cam"]);
    page(lobby("true", "false"));
    expect(step(document, CODE, GO, memory)).toBe("blocked");
    expect(clicks).toEqual(["cam"]);
    page(lobby("true", "true"));
    expect(step(document, CODE, GO, memory)).toBe("waiting");
    expect(clicks).toEqual(["join"]);
  });

  it("does not enter unless the browser confirms its block", () => {
    page(lobby("true", "true"));
    expect(step(document, CODE, { ...GO, silent: false }, {})).toBe("blocked");
    expect(step(document, CODE, { join: CODE, leave: false }, {})).toBe("blocked");
    expect(clicks).toEqual([]);
  });

  it("turns off anything switched on during the class, even with PonkiOS stopped", () => {
    const call = `<button id="leave" aria-label="Salir de la llamada"></button>`;
    page(device("mic", "Desactivar micrófono", "false") + device("cam", "x cámara", "false") + call);
    expect(guard(document, { entered: true })).toBe(true);
    expect(clicks).toEqual(["mic", "cam"]);
    page(device("mic", "Desactivar micrófono", "false") + call);
    expect(guard(document, {})).toBe(false); // a meeting the owner entered alone
    expect(clicks).toEqual([]);
  });

  it("asks to enter once a minute at most", () => {
    page(lobby("true", "true"));
    const memory = {};
    step(document, CODE, GO, memory, 1000);
    step(document, CODE, GO, memory, 4000);
    expect(clicks).toEqual(["join"]);
    step(document, CODE, GO, memory, 62000);
    expect(clicks).toEqual(["join", "join"]);
  });

  it("turns captions on and touches nothing else inside", () => {
    page(
      device("mic", "Desactivar micrófono", "false") +
        `<button id="cc" aria-label="Activar subtítulos"></button>` +
        `<button id="leave" aria-label="Salir de la llamada"></button>`,
    );
    expect(step(document, CODE, GO, { entered: true })).toBe("joined");
    expect(clicks).toEqual(["cc"]);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="region" aria-label="Subtítulos"></div>`,
    );
    expect(step(document, CODE, GO, { entered: true })).toBe("captions");
    expect(clicks).toEqual(["cc"]);
  });

  it("leaves only if it was the one that entered", () => {
    const end: Session = { join: CODE, leave: true };
    page(`<button id="leave" aria-label="Salir de la llamada"></button>`);
    expect(step(document, CODE, end, {})).toBe("left");
    expect(clicks).toEqual([]);
    expect(step(document, CODE, end, { entered: true })).toBe("left");
    expect(clicks).toEqual(["leave"]);
  });

  it("does not enter again after leaving", () => {
    page(`<button id="again">Volver a unirse</button>`);
    expect(step(document, CODE, GO, { entered: true })).toBe("waiting");
    expect(clicks).toEqual([]);
  });
});

describe("the browser's own block", () => {
  type Message = Record<string, unknown>;
  type Listener = (m: Message, s: unknown, reply: (v: unknown) => void) => boolean;
  let settings: Record<string, string>;
  let stored: Record<string, unknown>;
  let answer: Session | null;
  let honoured: boolean;
  let on: Record<string, (value?: unknown) => Promise<void>>;
  let listen: Listener;

  const ask = (tab: number, extra: Message = {}) =>
    new Promise((resolve) => {
      const url = `https://meet.google.com/${CODE}`;
      const message = { kind: "session", meeting: CODE, status: "", inside: false, ...extra };
      listen(message, { id: "me", url, tab: { id: tab } }, resolve);
    });

  beforeEach(() => {
    settings = {};
    stored = {};
    on = {};
    honoured = true;
    answer = { join: CODE, leave: false };
    const rule = (name: string) => ({
      set: async ({ setting }: { setting: string }) => {
        if (honoured) settings[name] = setting;
      },
      get: async () => ({ setting: settings[name] ?? "ask" }),
      clear: async () => {
        delete settings[name];
      },
    });
    const event = (name: string) => ({
      addListener: (f: (value?: unknown) => Promise<void>) => {
        on[name] = f;
      },
    });
    const chrome = {
      contentSettings: { microphone: rule("microphone"), camera: rule("camera") },
      storage: {
        local: { get: async () => ({ token: "t" }) },
        session: {
          get: async () => ({ ...stored }),
          set: async (v: object) => void Object.assign(stored, v),
          remove: async (k: string) => void delete stored[k],
        },
      },
      tabs: { onRemoved: event("removed") },
      action: {},
      runtime: {
        id: "me",
        onStartup: event("startup"),
        onInstalled: event("installed"),
        onMessage: { addListener: (f: Listener) => void (listen = f) },
      },
    };
    const fetch = async () => {
      if (!answer) throw new Error("not running");
      return { status: 200, json: async () => answer };
    };
    new Function("chrome", "fetch", background)(chrome, fetch);
  });

  const BLOCKED = { microphone: "block", camera: "block" };

  it("blocks both during the class and lifts it only after leaving", async () => {
    expect(await ask(1)).toEqual({ join: CODE, leave: false, silent: true });
    expect(settings).toEqual(BLOCKED);
    answer = null; // PonkiOS stopped with the class still open
    await ask(1, { inside: true });
    expect(settings).toEqual(BLOCKED);
    await ask(2); // another Meet tab does not lift it
    expect(settings).toEqual(BLOCKED);
    await ask(1);
    expect(settings).toEqual({});
  });

  it("does not claim silence when the browser keeps another rule", async () => {
    honoured = false;
    expect(await ask(1)).toEqual({ join: CODE, leave: false, silent: false });
  });

  it("leaves the owner's other meetings alone", async () => {
    answer = { join: null, leave: false };
    await ask(1);
    answer = { join: "zzz-zzzz-zzz", leave: false };
    await ask(1);
    expect(settings).toEqual({});
  });

  it("does not stay blocked when the tab or the browser closes", async () => {
    await ask(1);
    await on.removed(5);
    expect(settings).toEqual(BLOCKED);
    await on.removed(1);
    expect(settings).toEqual({});
    await ask(1);
    await on.startup();
    expect(settings).toEqual({});
  });
});

describe("the class chat", () => {
  type Chat = { id: string; text: string; links: string[] };
  let read: (d: Document, sent: Set<string>) => Chat[];

  beforeEach(() => {
    new Function(chatSource)();
    read = (globalThis as unknown as { PonkiChat: { read: typeof read } }).PonkiChat.read;
  });

  it("reads each message once, with the real address of its links", () => {
    const wrapped = "https://www.google.com/url?q=https://forms.gle/abc%3Fx%3D1&sa=D";
    page(
      `<div data-message-id="m1">Lista: <a href="${wrapped}">forms.gle/abc</a></div>` +
        `<div data-message-id="m2">Repo https://github.com/a/b.</div>` +
        `<div data-message-id="m3">presente <a href="javascript:alert(1)">x</a></div>`,
    );
    const found = read(document, new Set());
    expect(found.map((m) => m.links)).toEqual([
      ["https://forms.gle/abc?x=1"],
      ["https://github.com/a/b"],
      [],
    ]);
    expect(read(document, new Set(["m1", "m2", "m3"]))).toEqual([]);
  });

  it("still finds links in the panel if the messages change", () => {
    page(
      `<a href="https://support.google.com/meet">Ayuda</a>` +
        `<div aria-label="Mensajes de la llamada"><a href="https://a.example/x">x</a></div>`,
    );
    expect(read(document, new Set()).map((m) => m.links)).toEqual([["https://a.example/x"]]);
  });

  it("opens the panel once, only in a class PonkiOS entered", () => {
    const call =
      `<button id="leave" aria-label="Salir de la llamada"></button>` +
      `<button id="chat" aria-label="Chatear con todos"></button>` +
      `<div role="region" aria-label="Subtítulos"></div>`;
    page(call);
    step(document, CODE, GO, {});
    expect(clicks).toEqual([]);
    const memory = { entered: true };
    step(document, CODE, GO, memory);
    step(document, CODE, GO, memory);
    expect(clicks).toEqual(["chat"]);
  });
});

describe("connecting from the setup page", () => {
  type Reply = (v: unknown) => void;
  const TOKEN = "t".repeat(43);
  let saved: Record<string, unknown>;
  let calls: { url: string; secret: string }[];
  let given: unknown;
  let listen: (m: object, s: object, reply: Reply) => boolean;

  const pair = (url: string) =>
    new Promise((resolve) => {
      const later = listen({ kind: "pair", secret: "s3" }, { id: "me", url }, resolve);
      if (!later) resolve("ignored");
    });

  beforeEach(() => {
    saved = {};
    calls = [];
    given = { token: TOKEN, port: 8765 };
    const nothing = { addListener: () => undefined };
    const chrome = {
      storage: {
        local: {
          get: async () => ({}),
          set: async (v: object) => void Object.assign(saved, v),
        },
      },
      tabs: { onRemoved: nothing },
      action: { setBadgeText: () => undefined, setBadgeBackgroundColor: () => undefined },
      runtime: {
        id: "me",
        getManifest: () => ({ version: "0.4.0" }),
        onStartup: nothing,
        onInstalled: nothing,
        onMessage: { addListener: (f: typeof listen) => void (listen = f) },
      },
    };
    const fetch = async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, secret: init.headers.Authorization });
      return { status: 200, json: async () => given };
    };
    new Function("chrome", "fetch", background)(chrome, fetch);
  });

  it("saves the token it gets from the page's own server", async () => {
    expect(await pair("http://127.0.0.1:5000/ponki-meet#s3")).toBe(true);
    expect(calls).toEqual([
      { url: "http://127.0.0.1:5000/ponki-meet/pair", secret: "Bearer s3" },
    ]);
    expect(saved).toEqual({ token: TOKEN, port: 8765 });
  });

  it("ignores any other page", async () => {
    for (const url of [
      "https://127.0.0.1:5000/ponki-meet",
      "http://127.0.0.1.evil.example/ponki-meet",
      "http://127.0.0.1:5000/other",
      `https://meet.google.com/${CODE}`,
    ]) {
      const result = await Promise.race([pair(url), new Promise((r) => setTimeout(r, 20, "none"))]);
      expect(result).not.toBe(true);
    }
    expect(saved).toEqual({});
  });

  it("keeps what it had when the answer is not valid", async () => {
    for (given of [{ token: "short", port: 8765 }, { token: TOKEN, port: 80 }, null]) {
      expect(await pair("http://127.0.0.1:5000/ponki-meet")).toBe(false);
    }
    expect(saved).toEqual({});
  });
});
