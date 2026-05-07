import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { GeneHoverLayer, type GeneHoverAnchor } from "./gene-hover-layer";
import {
  createMutationExplorerChart,
  type MutationExplorerChartHandle,
} from "../lib/mutationExplorerChart";
import {
  defaultExplorerDescription,
  defaultExplorerTitle,
  IMPACTS,
  loadExplorerData,
} from "../lib/explorerData";
import type { GeneHoverPayload, Impact, Variant } from "../lib/explorerTypes";
import { Card, CardContent } from "./ui/card";

const IMPACT_LEGEND_CLASS: Record<Impact, string> = {
  benign: "text-[#5e9a6e]",
  low: "text-[#9db88c]",
  moderate: "text-[#e0a24a]",
  pathogenic: "text-[#d64a4a]",
};

function ExplorerHeatmapToolbar({
  fSnp,
  fIns,
  fDel,
  minFreq,
  disOnly,
  setFSnp,
  setFIns,
  setFDel,
  setMinFreq,
  setDisOnly,
}: {
  fSnp: boolean;
  fIns: boolean;
  fDel: boolean;
  minFreq: number;
  disOnly: boolean;
  setFSnp: (v: boolean) => void;
  setFIns: (v: boolean) => void;
  setFDel: (v: boolean) => void;
  setMinFreq: (v: number) => void;
  setDisOnly: (v: boolean) => void;
}) {
  return (
    <div className="me-explorer-toolbar flex w-full min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-[0.75rem] leading-snug text-me-muted">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
            <input
              type="checkbox"
              checked={fSnp}
              onChange={(e) => setFSnp(e.target.checked)}
            />
            <span>SNP</span>
          </label>
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
            <input
              type="checkbox"
              checked={fIns}
              onChange={(e) => setFIns(e.target.checked)}
            />
            <span>ins</span>
          </label>
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
            <input
              type="checkbox"
              checked={fDel}
              onChange={(e) => setFDel(e.target.checked)}
            />
            <span>del</span>
          </label>
        </div>
        <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
          <span>min freq:</span>
          <input
            type="range"
            className="w-[120px] align-middle accent-me-accent"
            min={0}
            max={0.5}
            step={0.001}
            value={minFreq}
            onChange={(e) => setMinFreq(Number(e.target.value))}
          />
          <span className="min-w-[2.5em] tabular-nums text-me-fg">
            {minFreq.toFixed(2)}
          </span>
        </label>
        <label className="inline-flex cursor-pointer select-none items-center gap-1.5">
          <input
            type="checkbox"
            checked={disOnly}
            onChange={(e) => setDisOnly(e.target.checked)}
          />
          <span>disease-linked only</span>
        </label>
      </div>
    </div>
  );
}

function useJsonParam(): string | null {
  return useMemo(() => {
    const q = new URLSearchParams(window.location.search);
    return q.get("json") === "1" ? "/data/brca17.json" : null;
  }, []);
}

export function MutationExplorer() {
  const dataUrl = useJsonParam();
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Awaited<
    ReturnType<typeof loadExplorerData>
  > | null>(null);

  const [fSnp, setFSnp] = useState(true);
  const [fIns, setFIns] = useState(true);
  const [fDel, setFDel] = useState(true);
  const [minFreq, setMinFreq] = useState(0);
  const [disOnly, setDisOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadErr(null);
    (async () => {
      try {
        const data = await loadExplorerData(dataUrl);
        if (!cancelled) {
          setLoaded(data);
        }
      } catch (e) {
        if (!cancelled) {
          setLoadErr(
            e instanceof Error ? e.message : String(e ?? "Load failed"),
          );
          setLoaded(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataUrl]);

  const filteredVariants = useMemo(() => {
    if (!loaded) {
      return [];
    }
    return loaded.allVariants.filter(
      (d: Variant) =>
        ((d.type === "SNP" && fSnp) ||
          (d.type === "ins" && fIns) ||
          (d.type === "del" && fDel)) &&
        d.frequency >= minFreq &&
        (!disOnly || d.disease),
    );
  }, [loaded, fSnp, fIns, fDel, minFreq, disOnly]);

  const filteredRef = useRef(filteredVariants);
  filteredRef.current = filteredVariants;

  const [geneHover, setGeneHover] = useState<GeneHoverAnchor | null>(null);

  const geneHoverDispatchRef = useRef<
    (payload: GeneHoverPayload | null, cx: number, cy: number) => void
  >((_p, _cx, _cy) => {
    /* replaced each render */
  });
  geneHoverDispatchRef.current = (payload, cx, cy) => {
    setGeneHover(payload ? { ...payload, clientX: cx, clientY: cy } : null);
  };

  const chartMountRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const chartHandleRef = useRef<MutationExplorerChartHandle | null>(null);
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null);
  const [resetButtonHost, setResetButtonHost] = useState<HTMLDivElement | null>(
    null,
  );
  const legendSizerRef = useRef<HTMLDivElement>(null);
  const [legendCaptionWidth, setLegendCaptionWidth] = useState(0);

  useLayoutEffect(() => {
    const el = legendSizerRef.current;
    if (!el) {
      return;
    }
    const apply = () => {
      setLegendCaptionWidth(el.getBoundingClientRect().width);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loaded]);

  useEffect(() => {
    if (!loaded || !chartMountRef.current || !detailsRef.current) {
      return;
    }
    const api = {
      getRegion: () => loaded.region,
      getGenes: () => loaded.genes,
      getVariants: () => filteredRef.current,
      onGeneHover: (
        payload: GeneHoverPayload | null,
        clientX: number,
        clientY: number,
      ) => geneHoverDispatchRef.current(payload, clientX, clientY),
    };
    chartMountRef.current.innerHTML = "";
    const handle = createMutationExplorerChart(
      chartMountRef.current,
      {
        details: detailsRef.current,
      },
      api,
    );
    chartHandleRef.current = handle;
    setControlsHost(handle.controlsMount);
    setResetButtonHost(handle.resetButtonMount);
    return () => {
      flushSync(() => {
        setControlsHost(null);
        setResetButtonHost(null);
      });
      handle.destroy();
      chartHandleRef.current = null;
    };
  }, [loaded]);

  useEffect(() => {
    chartHandleRef.current?.draw();
  }, [filteredVariants, loaded]);

  const resetZoom = useCallback(() => {
    chartHandleRef.current?.resetZoom();
  }, []);

  const explorerTitle = useMemo(() => {
    if (!loaded) {
      return "";
    }
    return loaded.title ?? defaultExplorerTitle(loaded.region, loaded.genes);
  }, [loaded]);

  const explorerDescription = useMemo(() => {
    if (!loaded) {
      return "";
    }
    return (
      loaded.description ??
      defaultExplorerDescription(
        loaded.region,
        loaded.genes,
        loaded.allVariants.length,
      )
    );
  }, [loaded]);

  if (loadErr) {
    return (
      <div className="me-density-default-layout rounded-lg border border-me-border bg-me-panel p-5 text-me-muted">
        Could not load variant data
        {dataUrl ? ` (${dataUrl})` : ""}: {loadErr}
      </div>
    );
  }

  if (!loaded) {
    return (
      <p className="me-density-default-layout text-me-muted" aria-live="polite">
        Loading…
      </p>
    );
  }

  return (
    <div className="me-density-default-layout w-full min-w-0 text-me-fg">
      <div className="me-explorer-top-row flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
        <header className="min-w-0 flex-1">
          <h1 className="text-me-fg">Gene Variance Heatmap</h1>
          <h2 className="me-explorer-subtitle">{explorerTitle}</h2>
          <p className="me-explorer-description w-full max-w-full lg:max-w-[min(65ch,calc(100%-1rem))]">
            {explorerDescription}
          </p>
        </header>

        <div className="me-explorer-legend-stack flex w-full max-w-full shrink-0 flex-col items-start lg:w-fit">
        <div ref={legendSizerRef} className="w-fit max-w-full shrink-0">
          <Card className="me-density-compressed me-explorer-legend-card w-full overflow-hidden border-me-border bg-me-panel p-0 shadow-sm">
            <div className="me-explorer-legend-strip border-b border-me-border text-me-muted">
              Legend
            </div>
            <CardContent className="flex flex-col items-stretch gap-4 px-0 py-0">
              <div className="min-w-0 shrink-0 space-y-1">
                <div className="text-[0.6875rem] leading-snug text-me-muted">
                  Impact
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.75rem]">
                  {IMPACTS.map((impact) => (
                    <span key={impact} className="font-medium">
                      <span className={IMPACT_LEGEND_CLASS[impact]}>
                        {impact}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="min-w-0 shrink-0 space-y-1 border-t border-me-border pt-3">
                <div className="text-[0.6875rem] leading-snug text-me-muted">
                  Variant type
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[0.75rem] text-me-muted">
                  <span className="inline-flex items-center gap-2">
                    <svg
                      className="h-3.5 w-3.5 shrink-0 text-me-fg"
                      viewBox="0 0 12 12"
                      aria-hidden
                    >
                      <circle cx="6" cy="6" r="4.25" fill="currentColor" />
                    </svg>
                    <span>SNP</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <svg
                      className="h-3.5 w-3.5 shrink-0 text-me-fg"
                      viewBox="0 0 12 12"
                      aria-hidden
                    >
                      <path fill="currentColor" d="M6 2L10.33 10H1.67z" />
                    </svg>
                    <span>ins</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <svg
                      className="h-3.5 w-3.5 shrink-0 text-me-fg"
                      viewBox="0 0 12 12"
                      aria-hidden
                    >
                      <rect
                        x="2"
                        y="2"
                        width="8"
                        height="8"
                        fill="currentColor"
                      />
                    </svg>
                    <span>del</span>
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        <p
          className="me-default-legend-footnote mt-2 max-w-full min-w-0 text-me-hint"
          style={
            legendCaptionWidth > 0
              ? { width: legendCaptionWidth }
              : undefined
          }
        >
          {
            "Impact legend applies to resolved variant markers: the heat strip above genes counts variants per slice (density), not pathogenicity tier."
          }
        </p>
        </div>
      </div>

      <GeneHoverLayer state={geneHover} />

      <div ref={chartMountRef} className="me-explorer-chart-gap w-full shrink-0" />
      {resetButtonHost &&
        createPortal(
          <button
            type="button"
            className="rounded-md border border-me-border bg-me-panel px-2.5 py-1 text-[0.75rem] font-medium text-me-fg hover:border-me-muted hover:bg-[#131820]"
            onClick={resetZoom}
          >
            Reset
          </button>,
          resetButtonHost,
        )}
      {controlsHost &&
        createPortal(
          <ExplorerHeatmapToolbar
            fSnp={fSnp}
            fIns={fIns}
            fDel={fDel}
            minFreq={minFreq}
            disOnly={disOnly}
            setFSnp={setFSnp}
            setFIns={setFIns}
            setFDel={setFDel}
            setMinFreq={setMinFreq}
            setDisOnly={setDisOnly}
          />,
          controlsHost,
        )}

      <div
        ref={detailsRef}
        className="me-explorer-details me-explorer-details-wrap w-full text-me-hint"
      />
    </div>
  );
}
