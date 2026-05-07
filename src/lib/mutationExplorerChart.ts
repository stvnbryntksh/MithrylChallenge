import * as d3 from "d3";
import type {
  Gene,
  GeneHoverPayload,
  GenomicRegion,
  Impact,
  Variant,
} from "./explorerTypes";
import { IMPACTS } from "./explorerData";

const BIN_N = 200;
const MUT_Y = 100;
const GENE_TOP = 56;
const GENE_H = 22;
const POINTS_WHEN_BP_BELOW = 340_000;

/** X-axis group translate Y; ticks + labels sit below this line inside chart coords. */
const AXIS_Y = MUT_Y + 28;
/** Padding below axis path for tick marks and Mb labels (axis uses dy on tick text). */
const AXIS_BOTTOM_PAD = 32;
/** Plot height inside rootG (overlay covers this); avoids tying SVG height to viewport. */
const CHART_INNER_HEIGHT = AXIS_Y + AXIS_BOTTOM_PAD;

function geneAtBp(bp: number, genes: Gene[]): Gene | null {
  const hits = genes.filter((g) => bp >= g.start && bp <= g.end);
  if (hits.length === 0) {
    return null;
  }
  return hits.reduce((a, b) => (b.end - b.start < a.end - a.start ? b : a));
}

function symbolFor(t: Variant["type"]) {
  if (t === "ins") {
    return d3.symbolTriangle;
  }
  if (t === "del") {
    return d3.symbolSquare;
  }
  return d3.symbolCircle;
}

export interface ExplorerChartApi {
  getRegion: () => GenomicRegion;
  getGenes: () => Gene[];
  getVariants: () => Variant[];
  /** Fired while moving over the gene bar band (SVG overlay hit-testing). */
  onGeneHover?: (
    payload: GeneHoverPayload | null,
    clientX: number,
    clientY: number,
  ) => void;
}

export interface ExplorerChartPanels {
  details: HTMLElement;
}

export interface MutationExplorerChartHandle {
  draw: () => void;
  destroy: () => void;
  resetZoom: () => void;
  /** Mount for the Reset control in the heatmap card title strip (right side). */
  resetButtonMount: HTMLDivElement;
  /** Mount point for React filters/toolbar (inside `me-main`, below region caption). */
  controlsMount: HTMLDivElement;
}

export function createMutationExplorerChart(
  chartMount: HTMLElement,
  panels: ExplorerChartPanels,
  api: ExplorerChartApi,
): MutationExplorerChartHandle {
  const detailsEl = panels.details;

  const impactColor = d3
    .scaleOrdinal<Impact, string>()
    .domain(IMPACTS)
    .range(["#5e9a6e", "#9db88c", "#e0a24a", "#d64a4a"]);

  const main = d3
    .select(chartMount)
    .append("div")
    .attr(
      "class",
      "me-main me-density-compressed inline-block w-full max-w-full overflow-hidden rounded-lg border border-me-border bg-linear-to-b from-[#0a0d12] to-[#06080c] shadow-[0_8px_32px_rgba(0,0,0,0.4)] align-middle",
    );

  /** Shown only when the visible span is too wide for per-variant markers (sits below the heatmap card). */
  const chartHintEl = d3
    .select(chartMount)
    .append("div")
    .attr(
      "class",
      "me-chart-hint mt-2 w-full px-1 text-me-hint",
    )
    .node() as HTMLDivElement;

  const captionRow = main
    .append("div")
    .attr(
      "class",
      "me-region-caption-row flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-me-border text-me-muted",
    )
    .node() as HTMLDivElement;

  const regionLabelEl = d3
    .select(captionRow)
    .append("div")
    .attr(
      "class",
      "me-region-caption-text min-w-0 flex-1 text-[0.75rem] leading-snug",
    )
    .node() as HTMLDivElement;

  const resetButtonMount = d3
    .select(captionRow)
    .append("div")
    .attr("class", "me-region-reset flex shrink-0 items-center")
    .node() as HTMLDivElement;

  const controlsMount = main
    .append("div")
    .attr(
      "class",
      "me-controls-host w-full border-b border-me-border bg-[#070a0f]/90",
    )
    .node() as HTMLDivElement;

  const svg = main.append("svg").attr("class", "me-svg block w-full");
  const rootG = svg.append("g").attr("class", "me-root-g");

  const margin = { top: 8, right: 20, bottom: 60, left: 20 };
  const chartG = rootG.append("g").attr("class", "me-chart");

  const trackG = chartG.append("g").attr("class", "me-chr-track");
  const densityG = chartG.append("g").attr("class", "me-density");
  const genesG = chartG.append("g").attr("class", "me-genes");
  const mutG = chartG.append("g").attr("class", "me-mutations");
  const axisG = chartG.append("g").attr("class", "me-axis");
  const overlay = rootG
    .append("rect")
    .attr("class", "me-zoom-overlay cursor-crosshair touch-none")
    .attr("fill", "none")
    .attr("pointer-events", "all");

  let width = 900;
  let height = 400;
  let x = d3
    .scaleLinear()
    .domain([api.getRegion().start, api.getRegion().end])
    .range([0, 0]);
  let kTransform = d3.zoomIdentity;

  const zoom = d3
    .zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.2, 800])
    .filter((event) => {
      if (event.type === "wheel") {
        return true;
      }
      /* No drag-to-pan: pan horizontally with wheel / trackpad scroll instead. */
      if (event.type === "mousedown") {
        return false;
      }
      if (event.type === "touchstart") {
        return (event as TouchEvent).touches.length >= 2;
      }
      return false;
    })
    .on("zoom", (e) => {
      kTransform = e.transform;
      draw();
    });

  function baseX() {
    const region = api.getRegion();
    return d3
      .scaleLinear()
      .domain([region.start, region.end])
      .range([margin.left, width - margin.right]);
  }

  function zx() {
    return kTransform.rescaleX(x);
  }

  function visibleDomainBp() {
    const s = zx();
    return Math.abs(s.invert(width - margin.right) - s.invert(margin.left));
  }

  function showPoints() {
    return visibleDomainBp() < POINTS_WHEN_BP_BELOW;
  }

  function draw() {
    const region = api.getRegion();
    const genes = api.getGenes();
    const variants = api.getVariants();
    const z = zx();
    const bins = d3
      .bin<Variant, number>()
      .domain([region.start, region.end])
      .value((d) => d.position)
      .thresholds(BIN_N)(variants);
    const maxC = d3.max(bins, (b) => b.length) || 1;
    const heatLow = d3.hcl(250, 28, 11).formatHex();
    const heatHigh = d3.hcl(188, 52, 56).formatHex();
    const heatInterp = d3.interpolateRgb(heatLow, heatHigh);
    const heatNorm = d3.scaleLinear().domain([0, maxC]).range([0, 1]);

    densityG
      .selectAll<SVGRectElement, d3.Bin<Variant, number>>("rect")
      .data(bins, (b) => b.x0 as number)
      .join("rect")
      .attr("x", (b) => z(b.x0 as number))
      .attr("width", (b) =>
        Math.max(1, z(b.x1 as number) - z(b.x0 as number)),
      )
      .attr("y", 36)
      .attr("height", 32)
      .attr("fill", (b) =>
        d3.rgb(heatInterp(heatNorm(b.length))).formatHex(),
      )
      .attr("rx", 1)
      .attr("opacity", showPoints() ? 0.15 : 0.92);

    trackG
      .selectAll("line")
      .data([0])
      .join("line")
      .attr("x1", margin.left)
      .attr("x2", width - margin.right)
      .attr("y1", MUT_Y + 8)
      .attr("y2", MUT_Y + 8)
      .attr("stroke", "var(--color-me-track)")
      .attr("stroke-width", 1.5);

    genesG
      .selectAll("rect")
      .data(genes)
      .join("rect")
      .attr("x", (d) => z(d.start))
      .attr("width", (d) => Math.max(1, z(d.end) - z(d.start)))
      .attr("y", GENE_TOP)
      .attr("height", GENE_H)
      .attr("fill", "var(--color-me-gene-bg)")
      .attr("rx", 2);
    const lab = showPoints() || visibleDomainBp() < 2.5e6;
    genesG
      .selectAll<SVGTextElement, Gene>("text")
      .data(genes, (d) => d.name)
      .join("text")
      .attr("x", (d) => 0.5 * (z(d.start) + z(d.end)))
      .attr("y", GENE_TOP - 4)
      .attr("text-anchor", "middle")
      .attr("font-size", 10)
      .attr("fill", "var(--color-me-fg)")
      .attr("opacity", lab ? 1 : 0.35)
      .text((d) => d.name);

    mutG.selectAll("path").remove();
    if (showPoints()) {
      chartHintEl.innerHTML = "";
      mutG
        .selectAll<SVGPathElement, Variant>("path")
        .data(variants, (d) => String(d.id))
        .join("path")
        .attr("d", (d) =>
          d3
            .symbol()
            .type(symbolFor(d.type))
            .size(18 + 520 * d.frequency)(),
        )
        .attr(
          "transform",
          (d) => `translate(${z(d.position)},${MUT_Y})`,
        )
        .attr("fill", (d) => impactColor(d.impact))
        .attr("stroke", (d) => (d.disease ? "var(--color-me-gold)" : "none"))
        .attr("stroke-width", (d) => (d.disease ? 1.4 : 0))
        .attr("class", (d) => `me-mut t-${d.type}`)
        .on("mouseenter", (_e, d) => {
          detailsEl.innerHTML = `<div class="me-details-hover">${[
            `<strong class="me-details-title">${d.allele}</strong>`,
            `locus: chr${region.chr}:${d3.format(",")(Math.round(d.position))}`,
            `type: ${d.type.toUpperCase()} · ${d3.format(".1%")(d.frequency)} freq`,
            `predicted effect: ${d.impact}`,
            d.disease
              ? '<em class="me-disease">Simulated disease association</em>'
              : "",
          ]
            .filter(Boolean)
            .join("<br>")}</div>`;
        })
        .on("mouseleave", () => {
          detailsEl.innerHTML =
            "Hover a variant, or use filters to narrow the set.";
        });
    } else {
      chartHintEl.innerHTML = `Zoom, pan, or tap a gene to focus — impact-colored points need a narrow view (~&lt;${(POINTS_WHEN_BP_BELOW / 1000).toFixed(0)} kb). The strip above is density only.`;
      detailsEl.innerHTML = "";
    }

    axisG.attr("transform", `translate(0,${MUT_Y + 28})`);
    const span = visibleDomainBp();
    const fmt = span > 0.5e6 ? d3.format(".2f") : d3.format(",.0f");
    const axis = d3.axisBottom(z).tickSizeOuter(0);
    if (span > 0.4e6) {
      axis.tickFormat((d) => `${fmt(Number(d) / 1e6)} Mb`);
    } else {
      axis.tickFormat((d) => `${fmt(Number(d))}`);
    }
    axisG.call(axis);
    axisG.selectAll("text").attr("font-size", 10).attr("dy", 10);
    regText(variants.length);
  }

  function regText(filteredCount: number) {
    const region = api.getRegion();
    const s = zx();
    const a = s.invert(margin.left);
    const b = s.invert(width - margin.right);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const span = hi - lo;
    const fmt = span < 0.2e6 ? d3.format(",.0f") : d3.format(".2f");
    const label =
      span < 0.2e6
        ? `chr${region.chr}:${fmt(lo)} – ${fmt(hi)} bp (Δ ${d3.format(".0f")(span)} bp)`
        : `chr${region.chr} · ${fmt(lo / 1e6)} – ${fmt(hi / 1e6)} Mb (Δ ${d3.format(".2f")(span / 1e6 + 1e-8)} Mb)`;
    regionLabelEl.innerHTML = `${label} — <span class="text-me-fg">${filteredCount.toLocaleString()} variants (filtered)</span>`;
  }

  function resetZoom() {
    svg
      .transition()
      .duration(500)
      .call(zoom.transform as never, d3.zoomIdentity);
  }

  /** Zoom so individual variants (impact-colored points) are visible, centered on the gene. */
  function zoomToGene(gene: Gene) {
    const region = api.getRegion();
    const S = region.start;
    const E = region.end;
    const spanR = E - S;
    const geneW = gene.end - gene.start;
    let targetSpanBp = Math.min(
      POINTS_WHEN_BP_BELOW * 0.88,
      Math.max(geneW * 14, 68_000),
    );
    targetSpanBp = Math.min(targetSpanBp, spanR);
    let k = spanR / targetSpanBp;
    k = Math.max(0.2, Math.min(800, k));
    const mid = (gene.start + gene.end) / 2;
    const plotW = width - margin.left - margin.right;
    const xScale = baseX();
    const tx = margin.left + plotW / 2 - k * xScale(mid);
    const next = d3.zoomIdentity.translate(tx, 0).scale(k);
    svg
      .transition()
      .duration(520)
      .ease(d3.easeCubicOut)
      .call(zoom.transform as never, next);
  }

  let lastPointerTravel = 0;
  let zoomPressOrigin: [number, number] | null = null;

  function zoomInAtPointer(event: MouseEvent) {
    const pt = d3.pointer(event, svg.node());
    svg
      .transition()
      .duration(420)
      .ease(d3.easeCubicOut)
      .call(zoom.scaleBy as never, 2.35, pt);
  }

  /** Horizontal wheel / Shift+vertical wheel pans; vertical wheel still zooms via d3-zoom. */
  function wheelPanX(event: WheelEvent) {
    const dominantHorizontal =
      Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const shiftHorizontal = event.shiftKey && Math.abs(event.deltaY) > 0;
    if (!dominantHorizontal && !shiftHorizontal) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    let dx = 0;
    if (dominantHorizontal) {
      dx = -event.deltaX;
    } else {
      dx = -event.deltaY;
    }
    if (event.deltaMode === 1) {
      dx *= 16;
    }
    zoom.translateBy(svg, dx * 0.85, 0);
  }

  let zoomWired = false;
  let wheelPanListener: ((ev: Event) => void) | null = null;
  function layout() {
    const rect = (main.node() as HTMLElement).getBoundingClientRect();
    width = Math.max(300, Math.floor(rect.width) || 900);
    height = margin.top + CHART_INNER_HEIGHT;
    svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("width", "100%")
      .attr("height", height);
    x = baseX();
    const innerH = height - margin.top;
    rootG.attr("transform", `translate(0,${margin.top})`);
    overlay.attr("width", width).attr("height", innerH).attr("y", 0);
    if (!zoomWired) {
      zoomWired = true;
      svg.call(zoom).on("dblclick.zoom", null);
      const svgEl = svg.node();
      if (svgEl) {
        wheelPanListener = (ev: Event) => wheelPanX(ev as WheelEvent);
        svgEl.addEventListener("wheel", wheelPanListener, {
          passive: false,
          capture: true,
        });
      }
      overlay
        .on("pointerdown", (e: PointerEvent) => {
          if (e.button !== 0) {
            return;
          }
          zoomPressOrigin = [e.clientX, e.clientY];
        })
        .on("pointerup", (e: PointerEvent) => {
          if (zoomPressOrigin) {
            lastPointerTravel = Math.hypot(
              e.clientX - zoomPressOrigin[0],
              e.clientY - zoomPressOrigin[1],
            );
            zoomPressOrigin = null;
          }
        })
        .on("pointercancel", () => {
          zoomPressOrigin = null;
        })
        .on("click", (e: MouseEvent) => {
          if (e.button !== 0 || lastPointerTravel > 10) {
            return;
          }
          const [px, py] = d3.pointer(e, svg.node());
          const bandTop = margin.top + GENE_TOP;
          const bandBot = bandTop + GENE_H;
          if (py >= bandTop && py <= bandBot) {
            const bp = zx().invert(px);
            const gene = geneAtBp(bp, api.getGenes());
            if (gene) {
              e.preventDefault();
              zoomToGene(gene);
              return;
            }
          }
          if (e.detail !== 1) {
            return;
          }
          zoomInAtPointer(e);
        });
      overlay.on("dblclick", (e: MouseEvent) => {
        e.preventDefault();
        resetZoom();
      });
      const hoverCb = api.onGeneHover;
      if (hoverCb) {
        overlay
          .on("mousemove.geneHover", (event: MouseEvent) => {
            const [px, py] = d3.pointer(event, svg.node());
            const bandTop = margin.top + GENE_TOP;
            const bandBot = bandTop + GENE_H;
            if (py < bandTop || py > bandBot) {
              hoverCb(null, event.clientX, event.clientY);
              return;
            }
            const bp = zx().invert(px);
            const gene = geneAtBp(bp, api.getGenes());
            if (!gene) {
              hoverCb(null, event.clientX, event.clientY);
              return;
            }
            const variants = api.getVariants();
            const region = api.getRegion();
            const mutationCount = variants.filter(
              (v) => v.position >= gene.start && v.position <= gene.end,
            ).length;
            const spanBp = gene.end - gene.start + 1;
            hoverCb(
              {
                gene,
                mutationCount,
                spanBp,
                chr: region.chr,
              },
              event.clientX,
              event.clientY,
            );
          })
          .on("mouseleave.geneHover", (event: MouseEvent) => {
            hoverCb(null, event.clientX, event.clientY);
          });
      }
    }
    draw();
  }

  const ro = new ResizeObserver(() => layout());
  ro.observe(main.node() as Element);
  requestAnimationFrame(() => layout());

  return {
    draw,
    resetZoom,
    resetButtonMount,
    controlsMount,
    destroy() {
      ro.disconnect();
      svg.on(".zoom", null);
      const svgEl = svg.node();
      if (svgEl && wheelPanListener) {
        svgEl.removeEventListener("wheel", wheelPanListener, {
          capture: true,
        });
        wheelPanListener = null;
      }
      api.onGeneHover?.(null, 0, 0);
      overlay.on("mousemove.geneHover", null).on("mouseleave.geneHover", null);
      d3.select(chartMount).selectAll("*").remove();
    },
  };
}
