import * as d3 from "d3";
import type {
  ExplorerPayload,
  Gene,
  GenomicRegion,
  Impact,
  Variant,
  VariantType,
} from "./explorerTypes";

export const DEFAULT_REGION: GenomicRegion = {
  chr: "17",
  start: 42_800_000,
  end: 44_200_000,
};

export const DEFAULT_GENES: Gene[] = [
  { name: "RND2", start: 42_850_000, end: 42_900_000 },
  { name: "NBR1", start: 42_960_000, end: 43_020_000 },
  { name: "BRCA1", start: 43_044_000, end: 43_125_000 },
  { name: "NBR2", start: 43_130_000, end: 43_200_000 },
  { name: "TMEM256", start: 43_250_000, end: 43_320_000 },
];

export const IMPACTS: Impact[] = ["benign", "low", "moderate", "pathogenic"];
const TYPES: VariantType[] = ["SNP", "ins", "del"];

export function makeVariants(region: GenomicRegion, n = 4_200): Variant[] {
  const rng = d3.randomLcg(0.7);
  const u = () => rng();
  const out: Variant[] = [];
  for (let i = 0; i < n; i++) {
    const position =
      region.start + u() * (region.end - region.start) + (u() - 0.5) * 2e3;
    const t = TYPES[Math.min(2, Math.floor(u() * 3.2))];
    out.push({
      id: i,
      position,
      type: t,
      allele: t === "SNP" ? "A→G" : t === "ins" ? "+2bp" : "-1bp",
      frequency: 0.001 + u() * u() * 0.45,
      impact: IMPACTS[(Math.floor(u() * 4) % 4) as 0 | 1 | 2 | 3],
      disease: u() < 0.12,
    });
  }
  return out;
}

export function normalizeImpact(raw: unknown): Impact {
  const s = String(raw ?? "benign")
    .toLowerCase()
    .replace(/\s+/g, "_");
  if ((IMPACTS as readonly string[]).includes(s)) {
    return s as Impact;
  }
  if (s.includes("pathogenic") || s === "p" || s === "4") {
    return "pathogenic";
  }
  if (s.includes("moderate") || s === "m" || s === "3") {
    return "moderate";
  }
  if (
    s.includes("low") ||
    s.includes("likely_benign") ||
    s === "l" ||
    s === "2"
  ) {
    return "low";
  }
  return "benign";
}

export function normalizeVariantRow(
  d: Record<string, unknown>,
  i: number,
): Variant {
  const t0 = String(d.type ?? "SNP").toLowerCase();
  const type: VariantType =
    t0 === "ins" || t0 === "insertion"
      ? "ins"
      : t0 === "del" || t0 === "deletion"
        ? "del"
        : "SNP";
  const freq = Number(d.frequency);
  return {
    id: d.id != null ? (d.id as number | string) : i,
    position: +Number(d.position),
    type,
    allele: d.allele != null ? String(d.allele) : "—",
    frequency: Number.isFinite(freq) ? Math.min(1, Math.max(0, freq)) : 0,
    impact: normalizeImpact(d.impact),
    disease: !!d.disease,
  };
}

export async function loadExplorerJson(url: string): Promise<ExplorerPayload> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<ExplorerPayload>;
}

export async function loadExplorerData(dataUrl?: string | null): Promise<{
  region: GenomicRegion;
  genes: Gene[];
  allVariants: Variant[];
  title?: string;
  description?: string;
}> {
  let region: GenomicRegion = { ...DEFAULT_REGION };
  let genes = DEFAULT_GENES.map((g) => ({ ...g }));
  let payloadTitle: string | undefined;
  let payloadDescription: string | undefined;

  if (!dataUrl) {
    return {
      region,
      genes,
      allVariants: makeVariants(region),
      title: undefined,
      description: undefined,
    };
  }

  const payload = await loadExplorerJson(dataUrl);
  payloadTitle =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : undefined;
  payloadDescription =
    typeof payload.description === "string" && payload.description.trim()
      ? payload.description.trim()
      : undefined;
  if (payload.region && typeof payload.region === "object") {
    region = {
      chr: String(payload.region.chr ?? region.chr),
      start: +payload.region.start || region.start,
      end: +payload.region.end || region.end,
    };
  }
  if (Array.isArray(payload.genes) && payload.genes.length > 0) {
    genes = payload.genes.map((g) => ({
      name: String(g.name),
      start: +g.start,
      end: +g.end,
    }));
  }
  const rows = Array.isArray(payload.variants) ? payload.variants : [];
  const allVariants = rows
    .map((row, i) =>
      normalizeVariantRow(row as unknown as Record<string, unknown>, i),
    )
    .filter(
      (v) =>
        Number.isFinite(v.position) &&
        v.position >= region.start &&
        v.position <= region.end,
    );

  return {
    region,
    genes,
    allVariants,
    title: payloadTitle,
    description: payloadDescription,
  };
}

const MB = 1e6;

/** Region formatted as e.g. "42.80–44.20 Mb" */
export function formatRegionMegabases(r: GenomicRegion): string {
  const a = r.start / MB;
  const b = r.end / MB;
  const digits = b - a >= 10 ? 1 : 2;
  const fmt = (x: number) =>
    x.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  return `${fmt(a)}–${fmt(b)} Mb`;
}

/** Title line when JSON does not supply `title`. */
export function defaultExplorerTitle(region: GenomicRegion, genes: Gene[]): string {
  const mb = formatRegionMegabases(region);
  const names = genes.map((g) => g.name);
  if (names.includes("BRCA1")) {
    return `Chromosome ${region.chr} · BRCA1 neighborhood (${mb})`;
  }
  if (names.length > 0) {
    const head =
      names.length <= 3
        ? names.join(", ")
        : `${names.slice(0, 2).join(", ")}, +${names.length - 2} genes`;
    return `Chromosome ${region.chr} · ${head} (${mb})`;
  }
  return `Chromosome ${region.chr} (${mb})`;
}

/** Data-focused blurb when JSON does not supply `description`. */
export function defaultExplorerDescription(
  region: GenomicRegion,
  genes: Gene[],
  variantCount: number,
): string {
  const spanMb = ((region.end - region.start) / MB).toFixed(2);
  const geneClause =
    genes.length === 0
      ? "No gene annotations are loaded for this interval."
      : genes.length <= 5
        ? `Gene models (${genes.map((g) => g.name).join(", ")}) mark coding intervals along the axis.`
        : `${genes.length} gene models—including ${genes
            .slice(0, 4)
            .map((g) => g.name)
            .join(", ")}, and others—mark coding intervals along the axis.`;

  return `${variantCount.toLocaleString()} variants are recorded between chr${region.chr}:${region.start.toLocaleString("en-US")} and ${region.end.toLocaleString("en-US")} (~${spanMb} Mb). ${geneClause} Each record lists variant type (SNP or indel), allele change, cohort frequency, predicted impact tier, and an illustrative disease flag for cohort-style filtering; bundled coordinates and annotations follow GRCh-style numbering but the measurements themselves are synthetic rather than diagnostic.`;
}
