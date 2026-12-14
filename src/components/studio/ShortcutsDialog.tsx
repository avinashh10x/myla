"use client";

import { Fragment, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { SHORTCUTS, SHORTCUT_GROUPS, shortcutCaps } from "@/lib/shortcuts";
import { useIsMac } from "@/lib/hooks";
import { IconButton, Kbd } from "@/components/ui";

/** The list of keyboard shortcuts. It is drawn from the same table the key handler reads. */
export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const mac = useIsMac();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcuts-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(440px,calc(100vw-24px))] overflow-y-auto rounded-2xl bg-panel p-0 text-ink shadow-pop backdrop:bg-ink/30 backdrop:backdrop-blur-[2px] open:animate-rise"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel px-5 py-3.5">
        <h2 id="shortcuts-title" className="text-[15px] font-semibold">
          Keyboard shortcuts
        </h2>
        <IconButton label="Close" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="space-y-5 p-5">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group} aria-label={group}>
            <h3 className="mb-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{group}</h3>
            <dl>
              {SHORTCUTS.filter((s) => s.group === group).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-4 border-b border-line py-2 last:border-b-0">
                  <dt className="min-w-0 text-[13px] text-ink">{s.label}</dt>
                  <dd className="flex shrink-0 items-center gap-1.5">
                    {shortcutCaps(s, mac).map((caps, i) => (
                      <Fragment key={caps.join("+")}>
                        {i > 0 && <span className="text-xs text-muted">or</span>}
                        <span className="flex items-center gap-0.5">
                          {caps.map((cap) => (
                            <Kbd key={cap}>{cap}</Kbd>
                          ))}
                        </span>
                      </Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </dialog>
  );
}
