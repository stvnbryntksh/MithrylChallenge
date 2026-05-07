export type VariantType = "SNP" | "ins" | "del";

export type Impact = "benign" | "low" | "moderate" | "pathogenic";

export interface Variant {
  id: number | string;
  position: number;
  type: VariantType;
  allele: string;
  frequency: number;
  impact: Impact;
  disease: boolean;
}

export interface Gene {
  name: string;
  start: number;
  end: number;
}

export interface GenomicRegion {
  chr: string;
  start: number;
  end: number;
}

export interface ExplorerPayload {
  region: GenomicRegion;
  genes: Gene[];
  variants: Variant[];
  /** Shown as the page title when loading from JSON; optional for embedded demos. */
  title?: string;
  /** Short dataset summary (what the variants represent and how to read the track). */
  description?: string;
}

/** Summary shown in the gene hover Card while cursor is over a gene bar. */
export interface GeneHoverPayload {
  gene: Gene;
  mutationCount: number;
  spanBp: number;
  chr: string;
}
