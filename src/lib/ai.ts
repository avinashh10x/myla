/**
 * Bring-your-own AI. Every call runs in the browser with the user's own credentials;
 * keys are stored only in this browser's localStorage.
 */

export type ProviderId = "openrouter" | "gemini" | "puter";

export const PROVIDERS: Record<ProviderId, { name: string; how: string }> = {
  openrouter: { name: "OpenRouter", how: "Sign in — uses free models" },
  gemini: { name: "Google Gemini", how: "Paste a free key from AI Studio" },
  puter: { name: "Puter", how: "Sign in to a free Puter account" },
};

const NS = "lom:ai:";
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
  },
};

export function currentProvider(): ProviderId | null {
  const p = store.get("provider") as ProviderId | null;
  if (p === "openrouter" && store.get("openrouter")) return p;
  if (p === "gemini" && store.get("gemini")) return p;
  if (p === "puter") return p;
  return null;
}

export function disconnect() {
  for (const k of ["provider", "openrouter", "gemini"]) store.set(k, null);
}

export class AiError extends Error {}

// ---------- OpenRouter (OAuth PKCE, in a popup) ----------

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Opens OpenRouter's sign-in in a popup; resolves once the key is stored. */
export async function connectOpenRouter(): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const callback = `${location.origin}${location.pathname}?or_callback=1`;
  const url = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callback)}&code_challenge=${challenge}&code_challenge_method=S256`;
  const popup = window.open(url, "openrouter-auth", "width=520,height=720");
  if (!popup) throw new AiError("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");

  const code = await new Promise<string>((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== "openrouter-code") return;
      cleanup();
      resolve(String(e.data.code));
    };
    const timer = window.setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(new AiError("Sign-in was closed before it finished."));
      }
    }, 500);
    const cleanup = () => {
      window.removeEventListener("message", onMsg);
      window.clearInterval(timer);
    };
    window.addEventListener("message", onMsg);
  });

  const res = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
  });
  if (!res.ok) throw new AiError(`OpenRouter didn't finish the sign-in (${res.status}).`);
  const { key } = (await res.json()) as { key?: string };
  if (!key) throw new AiError("OpenRouter didn't return a key.");
  store.set("openrouter", key);
  store.set("provider", "openrouter");
}

/**
 * Call this on page load. When this window is the OpenRouter callback popup, it hands the code
 * to the opener and closes. Returns true if it handled a callback.
 */
export function handleOpenRouterCallback(): boolean {
  const u = new URL(location.href);
  if (!u.searchParams.has("or_callback")) return false;
  const code = u.searchParams.get("code");
  if (window.opener && code) {
    window.opener.postMessage({ type: "openrouter-code", code }, location.origin);
    window.close();
    return true;
  }
  u.searchParams.delete("or_callback");
  u.searchParams.delete("code");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  return false;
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
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(key)}`);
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
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
  if (p.auth?.isSignedIn && !p.auth.isSignedIn()) await p.auth.signIn?.();
  store.set("provider", "puter");
}

async function askPuter(prompt: string): Promise<Reply> {
  const r = (await (await loadPuter()).ai.chat(prompt)) as { message?: { content?: unknown } } | string;
  const c = typeof r === "object" && r?.message ? r.message.content : r;
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((x: { text?: string }) => x.text ?? "").join("") : String(c ?? "");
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
