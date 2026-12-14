/**
 * Bring-your-own AI. Every call runs in the browser with the user's own credentials;
 * keys are stored only in this browser's localStorage.
 */

export type ProviderId = "openrouter" | "gemini" | "puter";

export const PROVIDERS: Record<ProviderId, { name: string; how: string }> = {
  openrouter: { name: "OpenRouter", how: "Sign in. Uses free models" },
  gemini: { name: "Google Gemini", how: "Paste a free key from AI Studio" },
  puter: { name: "Puter", how: "Sign in to a free Puter account" },
};

const NS = "lom:ai:";
const listeners = new Set<() => void>();
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(NS + k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v == null) localStorage.removeItem(NS + k);
      else localStorage.setItem(NS + k, v);
    } catch {
      /* storage unavailable */
    }
    for (const f of listeners) f();
  },
};

export function currentProvider(): ProviderId | null {
  const p = store.get("provider") as ProviderId | null;
  if (p === "openrouter" && store.get("openrouter")) return p;
  if (p === "gemini" && store.get("gemini")) return p;
  if (p === "puter") return p;
  return null;
}

/**
 * Calls `fn` whenever the connection may have changed: here, or in another window of this site
 * (the sign-in popup stores the key itself, and this window hears about it as a storage event).
 */
export function subscribeProvider(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(NS)) fn();
  };
  listeners.add(fn);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function disconnect() {
  for (const k of ["provider", "openrouter", "gemini"]) store.set(k, null);
}

export class AiError extends Error {}

/** A readable message for anything a provider or the browser throws. */
export function aiMessage(e: unknown, fallback = "Something went wrong. Try again."): string {
  if (e instanceof AiError) return e.message;
  if (e instanceof TypeError) return "Couldn't reach the AI service. Check your connection and try again.";
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

// ---------- OpenRouter (OAuth PKCE, in a popup) ----------

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The sign-in secret waits here until the callback window picks it up. It is single-use and short-lived. */
const PKCE = "openrouter:pkce";
const PKCE_MAX_AGE = 15 * 60 * 1000;

/**
 * Opens OpenRouter's sign-in in a popup; resolves once the key is stored.
 *
 * Call it directly from a click handler: the popup opens before anything is awaited, because
 * Safari blocks windows opened after an `await`. The popup finishes the key exchange itself
 * (see handleOpenRouterCallback), so this works even when the browser cuts the link between
 * the two windows. This window only waits for the key to show up in storage.
 */
export async function connectOpenRouter(): Promise<void> {
  const popup = window.open("", "openrouter-auth", "width=520,height=720");
  if (!popup) throw new AiError("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
  try {
    popup.document.title = "Opening OpenRouter…";
  } catch {
    /* a reused window may already be on another site */
  }

  try {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    store.set("openrouter", null);
    store.set(PKCE, JSON.stringify({ verifier, at: Date.now() }));
    if (!store.get(PKCE)) throw new AiError("This browser is blocking site storage, so the sign-in can't finish. Allow storage for this site and try again.");
    const callback = `${location.origin}${location.pathname}?or_callback=1`;
    popup.location.replace(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(callback)}&code_challenge=${challenge}&code_challenge_method=S256`);
  } catch (e) {
    popup.close();
    store.set(PKCE, null);
    throw e instanceof AiError ? e : new AiError("Couldn't start the OpenRouter sign-in in this browser.");
  }

  await new Promise<void>((resolve, reject) => {
    // `popup.closed` also reads true when the browser has cut the link to a window that is still
    // open. So "closed" only counts once the user is back in this window and no key has arrived.
    let backSince = 0;
    const check = () => {
      if (store.get("openrouter")) {
        cleanup();
        resolve();
      } else if (popup.closed && document.hasFocus()) {
        backSince ||= Date.now();
        if (Date.now() - backSince > 2500) {
          cleanup();
          reject(new AiError("Sign-in was closed before it finished."));
        }
      } else backSince = 0;
    };
    const timer = window.setInterval(check, 400);
    const cleanup = () => {
      window.removeEventListener("storage", check);
      window.clearInterval(timer);
    };
    window.addEventListener("storage", check);
  });
}

export type CallbackResult = { ok: true } | { ok: false; message: string };

/** True when this window is the page OpenRouter sends the user back to after signing in. */
export function isOpenRouterCallback(): boolean {
  return typeof location !== "undefined" && new URLSearchParams(location.search).has("or_callback");
}

let callbackRun: Promise<CallbackResult> | null = null;

/**
 * Call this on page load. In the sign-in window it swaps the code for a key, stores it (the main
 * window notices through storage) and tries to close the window. It never needs `window.opener`.
 * Returns null in any other window.
 */
export function handleOpenRouterCallback(): Promise<CallbackResult> | null {
  if (!isOpenRouterCallback()) return null;
  callbackRun ??= finishOpenRouterSignIn().catch((e) => ({ ok: false as const, message: aiMessage(e, "The sign-in didn't finish. Close this window and try again.") }));
  return callbackRun;
}

async function finishOpenRouterSignIn(): Promise<CallbackResult> {
  const code = new URLSearchParams(location.search).get("code");
  let verifier: string | null = null;
  try {
    const saved = JSON.parse(store.get(PKCE) ?? "null") as { verifier?: unknown; at?: unknown } | null;
    if (saved && typeof saved.verifier === "string" && typeof saved.at === "number" && Date.now() - saved.at < PKCE_MAX_AGE) verifier = saved.verifier;
  } catch {
    /* unreadable: treated as missing */
  }
  store.set(PKCE, null);
  if (!code) return { ok: false, message: "OpenRouter didn't send a sign-in code. Close this window and connect again." };
  if (!verifier) return { ok: false, message: "This sign-in has expired. Close this window and connect again." };

  const res = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
  });
  if (!res.ok) return { ok: false, message: `OpenRouter didn't finish the sign-in (${res.status}). Close this window and connect again.` };
  const { key } = (await res.json()) as { key?: string };
  if (!key) return { ok: false, message: "OpenRouter didn't return a key. Close this window and connect again." };
  // Provider first, so the connection is complete the moment the key appears.
  store.set("provider", "openrouter");
  store.set("openrouter", key);
  if (!store.get("openrouter")) return { ok: false, message: "This browser is blocking site storage, so the key couldn't be saved." };
  window.close();
  return { ok: true };
}

const PREFERRED = [/gemini.*flash/i, /deepseek.*(chat|v3|r1)/i, /qwen.*(235b|max|72b|coder)/i, /gpt-oss/i, /llama.*(3\.3|4)/i, /mistral/i, /./];

async function openRouterModels(): Promise<string[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models");
  if (!res.ok) throw new AiError(`Couldn't list OpenRouter models (${res.status}).`);
  const { data = [] } = (await res.json()) as { data?: { id: string; context_length?: number; pricing?: { prompt?: string; completion?: string } }[] };
  const rank = (id: string) => PREFERRED.findIndex((r) => r.test(id));
  return data
    .filter((m) => /:free$/.test(m.id) || (m.pricing && +(m.pricing.prompt ?? 1) === 0 && +(m.pricing.completion ?? 1) === 0))
    .filter((m) => (m.context_length ?? 0) >= 16000)
    .sort((a, b) => rank(a.id) - rank(b.id) || (b.context_length ?? 0) - (a.context_length ?? 0))
    .map((m) => m.id);
}

async function askOpenRouter(prompt: string): Promise<Reply> {
  const key = store.get("openrouter");
  if (!key) throw new AiError("Connect OpenRouter first.");
  const models = await openRouterModels();
  if (!models.length) throw new AiError("OpenRouter has no free models available right now.");
  let last = "";
  for (const model of models.slice(0, 4)) {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Logo construction animator" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.4 }),
    });
    if (res.status === 401) {
      store.set("openrouter", null);
      throw new AiError("OpenRouter signed you out. Connect again.");
    }
    if (!res.ok) {
      last = `${model} (${res.status})`;
      continue;
    }
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = j.choices?.[0]?.message?.content;
    if (text) return { text, model };
    last = `${model} (empty reply)`;
  }
  throw new AiError(`OpenRouter's free models are busy (${last}). Try again in a minute.`);
}

// ---------- Gemini (user key) ----------

export async function connectGemini(key: string): Promise<void> {
  const k = key.trim();
  if (!/^[\w-]{20,}$/.test(k)) throw new AiError("That doesn't look like a Gemini API key.");
  await geminiModels(k); // validates the key
  store.set("gemini", k);
  store.set("provider", "gemini");
}

async function geminiModels(key: string): Promise<string[]> {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
  if (res.status === 400 || res.status === 403) throw new AiError("Google didn't accept that key. Check it in AI Studio.");
  if (!res.ok) throw new AiError(`Couldn't reach Gemini (${res.status}).`);
  const { models = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const ver = (s: string) => +(s.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const score = (s: string) => (/flash/.test(s) && !/lite/.test(s) ? 3 : /flash-lite/.test(s) ? 2 : /pro/.test(s) ? 1 : 0) * 100 + ver(s) - (/preview|exp/.test(s) ? 0.05 : 0);
  return models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /gemini/.test(m.name) && !/(image|tts|audio|live|embed|vision|robotics|computer)/.test(m.name))
    .map((m) => m.name.replace(/^models\//, ""))
    .sort((a, b) => score(b) - score(a));
}

async function askGemini(prompt: string): Promise<Reply> {
  const key = store.get("gemini");
  if (!key) throw new AiError("Add a Gemini key first.");
  const models = await geminiModels(key);
  if (!models.length) throw new AiError("No Gemini model is available for that key.");
  let last = "";
  for (const model of models.slice(0, 2)) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, responseMimeType: "application/json" } }),
    });
    if (!res.ok) {
      last = `${model} (${res.status}${res.status === 429 ? ", out of free requests for now" : ""})`;
      continue;
    }
    const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (text) return { text, model };
    last = `${model} (empty reply)`;
  }
  throw new AiError(`Gemini couldn't answer: ${last}.`);
}

// ---------- Puter ----------

type PuterApi = {
  auth?: { isSignedIn?: () => boolean; signIn?: () => Promise<unknown> };
  ai: { chat: (p: string) => Promise<unknown> };
};

let puterLoading: Promise<PuterApi> | null = null;
function loadPuter(): Promise<PuterApi> {
  const w = window as unknown as { puter?: PuterApi };
  if (w.puter) return Promise.resolve(w.puter);
  puterLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.puter.com/v2/";
    s.onload = () => (w.puter ? resolve(w.puter) : reject(new AiError("Puter didn't load.")));
    s.onerror = () => {
      puterLoading = null;
      reject(new AiError("Couldn't reach Puter from here."));
    };
    document.head.appendChild(s);
  });
  return puterLoading;
}

export async function connectPuter(): Promise<void> {
  const p = await loadPuter();
  try {
    if (p.auth?.isSignedIn && !p.auth.isSignedIn()) await p.auth.signIn?.();
  } catch {
    throw new AiError("Puter sign-in didn't finish. Try again.");
  }
  store.set("provider", "puter");
}

async function askPuter(prompt: string): Promise<Reply> {
  const puter = await loadPuter();
  let r: { message?: { content?: unknown } } | string;
  try {
    r = (await puter.ai.chat(prompt)) as typeof r;
  } catch (e) {
    // Puter rejects with plain objects, not Errors.
    const detail = (e as { error?: { message?: unknown }; message?: unknown } | null)?.error?.message ?? (e as { message?: unknown } | null)?.message;
    throw new AiError(`Puter couldn't answer${typeof detail === "string" && detail ? ` (${detail.slice(0, 120)})` : ""}. Check that you're signed in to Puter and try again.`);
  }
  const c = typeof r === "object" && r?.message ? r.message.content : r;
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((x: { text?: string }) => x.text ?? "").join("") : "";
  if (!text.trim()) throw new AiError("Puter sent back an empty reply. Try again.");
  return { text, model: "Puter" };
}

// ---------- entry point ----------

export type Reply = { text: string; model: string };

export async function ask(prompt: string): Promise<Reply> {
  const p = currentProvider();
  if (!p) throw new AiError("Connect an AI first.");
  if (!navigator.onLine) throw new AiError("You're offline. Reconnect and try again.");
  return p === "openrouter" ? askOpenRouter(prompt) : p === "gemini" ? askGemini(prompt) : askPuter(prompt);
}
