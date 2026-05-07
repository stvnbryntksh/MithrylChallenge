import { useLayoutEffect, useRef } from "react";

import { GeneDetailsCard } from "@/components/gene-details-card";
import type { GeneHoverPayload } from "@/lib/explorerTypes";

export interface GeneHoverAnchor extends GeneHoverPayload {
  clientX: number;
  clientY: number;
}

export function GeneHoverLayer({ state }: { state: GeneHoverAnchor | null }) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = wrapRef.current;
    if (!state || !node) {
      return;
    }
    const pad = 14;
    node.style.left = "0px";
    node.style.top = "0px";
    let left = state.clientX + pad;
    let top = state.clientY + pad;
    const r = node.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (left + r.width > vw - 12) {
      left = Math.max(12, vw - r.width - 12);
    }
    if (top + r.height > vh - 12) {
      top = Math.max(12, vh - r.height - 12);
    }
    if (left < 12) {
      left = 12;
    }
    if (top < 12) {
      top = 12;
    }
    node.style.left = `${left}px`;
    node.style.top = `${top}px`;
  }, [state]);

  if (!state) {
    return null;
  }

  return (
    <div
      ref={wrapRef}
      className="fixed z-[80]"
      role="tooltip"
      aria-hidden={false}
    >
      <GeneDetailsCard
        gene={state.gene}
        chr={state.chr}
        mutationCount={state.mutationCount}
        spanBp={state.spanBp}
      />
    </div>
  );
}
