"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, KeyRound, LogOut, Sparkles, Wand2 } from "lucide-react";
import type { Fit, Project } from "@/lib/engine";
import { autoFit, planWithAi } from "@/lib/engine";
import { PROVIDERS, aiMessage, ask, connectGemini, connectOpenRouter, connectPuter, currentProvider, disconnect, subscribeProvider, type ProviderId } from "@/lib/ai";
import { Button, Section, Spinner, cx } from "@/components/ui";

const EXAMPLES = [
  "Start from a circle, punch out the middle, then cut it with one slanted bar.",
  "Two rectangles, slanted like italic type, with the corners rounded.",
  "Each letter starts as a square; cut and round it into shape.",
];

/** What leaves the browser when a plan is requested (see describeLogo and buildPrompt in the engine). */
const SENT_NOTE = "Planning with AI sends your words and a text description of the logo's shapes (their positions and sizes, not the file) to the provider you connect.";

export function DescribePanel({ project, fit, onFit }: { project: Project; fit: (Fit & { model?: string }) | null; onFit: (f: (Fit & { model?: string }) | null) => void }) {
  // The connection lives in storage, so the panel follows it: a sign-in finished by the popup, a key
  // the provider rejected, or a disconnect in another tab all show up here straight away.
  const provider = useSyncExternalStore(subscribeProvider, currentProvider, () => null);
  const [idea, setIdea] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  // An error belongs to the connection state it happened in, so it goes away once that changes
  // (for example when a sign-in that looked abandoned completes after all).
  const [failure, setFailure] = useState<{ message: string; during: ProviderId | null } | null>(null);
  const error = failure && failure.during === provider ? failure.message : null;
  const setError = (message: string | null) => setFailure(message ? { message, during: currentProvider() } : null);
  const [connecting, setConnecting] = useState<ProviderId | null>(null);
  const [geminiKey, setGeminiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const connect = async (id: ProviderId) => {
    setError(null);
    if (id === "gemini" && !showKey) {
      setShowKey(true);
      return;
    }
    setConnecting(id);
    try {
      // Nothing may be awaited before this call: OpenRouter's sign-in window has to open inside the click.
      if (id === "openrouter") await connectOpenRouter();
      else if (id === "gemini") await connectGemini(geminiKey);
      else await connectPuter();
      setShowKey(false);
      setGeminiKey("");
    } catch (e) {
      setError(aiMessage(e));
    } finally {
      setConnecting(null);
    }
  };

  const plan = async () => {
    setError(null);
    try {
      const f = await planWithAi(project, idea, ask, setStatus);
      onFit(f);
    } catch (e) {
      // If the provider rejected the key, the key is already gone and the connect card is back.
      setError(aiMessage(e));
    } finally {
      setStatus(null);
    }
  };

  const automatic = () => {
    setError(null);
    onFit({ ...autoFit(project), model: "automatic" });
  };

  return (
    <Section title="Describe the construction">
      <label className="block">
        <span className="sr-only">How was your logo built?</span>
        <textarea
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          rows={3}
          placeholder="e.g. Start from a circle, punch out the middle, then cut it with a slanted bar."
          className="w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-[13px] leading-relaxed text-ink placeholder:text-muted/80 focus:border-ink/40 focus:outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex, i) => (
          <button key={i} type="button" onClick={() => setIdea(ex)} className="rounded-full bg-sunken px-2.5 py-1 text-left text-xs text-ink-2 ring-1 ring-line ring-inset hover:bg-panel hover:text-ink">
            {ex.split(",")[0]}…
          </button>
        ))}
      </div>

      {provider ? (
        <>
          <Button variant="primary" onClick={plan} disabled={!!status} className="w-full">
            {status ? <Spinner /> : <Sparkles className="size-4" />}
            {status ?? "Plan it with my AI"}
          </Button>
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Check className="size-3.5 text-ok" /> {PROVIDERS[provider].name} connected
            </span>
            <button
              type="button"
              onClick={() => {
                setFailure(null);
                disconnect();
              }}
              className="inline-flex items-center gap-1 hover:text-ink"
            >
              <LogOut className="size-3" /> Disconnect
            </button>
          </div>
          <p className="text-xs leading-snug text-muted">{SENT_NOTE}</p>
        </>
      ) : (
        <div className="rounded-xl border border-line bg-sunken p-3">
          <p className="mb-2 text-xs leading-snug text-ink-2">Connect your own AI to plan from your words. It&apos;s free, and your key stays in this browser.</p>
          <p className="mb-2 text-xs leading-snug text-muted">{SENT_NOTE}</p>
          <div className="space-y-1.5">
            {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => connect(id)}
                disabled={!!connecting}
                className="flex w-full items-center justify-between rounded-lg bg-panel px-3 py-2 text-left ring-1 ring-line transition-colors hover:ring-line-strong disabled:opacity-60"
              >
                <span>
                  <span className="block text-[13px] font-medium text-ink">{PROVIDERS[id].name}</span>
                  <span className="block text-xs text-muted">{PROVIDERS[id].how}</span>
                </span>
                {connecting === id ? <Spinner className="text-muted" /> : <span className="text-xs font-medium text-ink-2">Connect</span>}
              </button>
            ))}
          </div>
          {showKey && (
            <form
              className="mt-2 animate-rise space-y-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                connect("gemini");
              }}
            >
              <div className="flex gap-1.5">
                <span className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" />
                  <input
                    autoFocus
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Paste your Gemini API key"
                    className="h-8 w-full rounded-lg border border-line bg-panel pr-2 pl-8 font-mono text-xs focus:border-ink/40 focus:outline-none"
                  />
                </span>
                <Button size="sm" variant="primary" type="submit" disabled={!geminiKey.trim() || !!connecting}>
                  Save
                </Button>
              </div>
              <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-xs text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
                Get a free key from Google AI Studio ↗
              </a>
            </form>
          )}
        </div>
      )}

      <button type="button" onClick={automatic} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink">
        <Wand2 className="size-3.5" /> No AI? Use an automatic plan
      </button>

      {error && (
        <p role="alert" className="animate-rise rounded-lg bg-accent-soft px-3 py-2 text-xs leading-snug text-accent-ink">
          {error}
        </p>
      )}

      {fit && (
        <div className="animate-rise rounded-xl border border-line p-3">
          <div className="flex items-baseline justify-between">
            <p className="text-[13px] font-semibold text-ink">{fit.title}</p>
            <p className={cx("tabular font-mono text-xs", fit.score >= 0.8 ? "text-ok" : "text-warn")}>{Math.round(fit.score * 100)}% fit</p>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            The shapes reach {Math.round(fit.score * 100)}% of your outline before the final snap
            {fit.model && fit.model !== "automatic" ? ` · planned by ${fit.model}` : fit.model === "automatic" ? " · automatic plan" : ""}.
          </p>
          <ul className="mt-2 space-y-1">
            {fit.parts.map((p) => (
              <li key={p.part} className="flex items-center gap-2 text-xs">
                <span className="w-24 truncate text-ink-2">{p.label}</span>
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                  <span className={cx("block h-full rounded-full", p.score >= 0.8 ? "bg-ok" : "bg-warn")} style={{ width: `${Math.round(p.score * 100)}%` }} />
                </span>
                <span className="tabular w-8 text-right font-mono text-muted">{Math.round(p.score * 100)}%</span>
              </li>
            ))}
          </ul>
          {fit.score < 0.8 && <p className="mt-2 text-xs text-muted">Try another wording. Mention cuts for straight slices and holes for counters.</p>}
        </div>
      )}
    </Section>
  );
}
