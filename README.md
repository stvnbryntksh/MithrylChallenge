# Genome Mutation Explorer

Interactive browser UI for exploring synthetic variants along a genomic interval: a D3-driven heatmap and gene track with filters, plus an optional assistant panel.

## Stack

- **React 19** and **TypeScript**, bundled with **Vite 6**.
- **Tailwind CSS v4** via `@tailwindcss/vite`, with design tokens defined in `src/index.css`:
  - **shadcn-aligned CSS variables** on `:root` (`--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--border`, `--ring`, etc.) mapped into Tailwind’s `@theme inline` as `--color-*` utilities (`bg-background`, `text-muted-foreground`, `border-border`, …).
  - **Explorer-specific tokens** (`--color-me-bg`, `--color-me-fg`, `--color-me-muted`, `--color-me-border`, `--color-me-panel`, `--color-me-accent`, `--color-me-track`, `--color-me-gene-bg`, `--color-me-gold`, `--color-me-hint`, …) used for the chart chrome, genes, and hints (`text-me-muted`, `border-me-border`, `accent-me-accent`, etc.).
  - **Fonts**: Montserrat for the main page shell, Roboto Mono for dense data panels, Domine for the long-form intro paragraph.
- **D3** for scales, zoom, bins, axes, and SVG rendering (`createMutationExplorerChart` in `src/lib/mutationExplorerChart.ts`).
- **Radix Slot** and **class-variance-authority** / **tailwind-merge** / **clsx** for the small `Card` UI primitive under `src/components/ui/`.

## Two display densities

The layout deliberately mixes two display styles, one for reading paragraph style text and one for higher information density:

1. **Default layout density** (`.me-density-default-layout`) wraps the page chrome: titles, subtitle, description, loading/error states, and spacing between major blocks. It uses the sans stack, slightly larger body type, and wider section gaps for reading comfort. Favors whitespace & serifs to create main visual blocks.

2. **Compressed density** (`.me-density-compressed`) applies to the heatmap shell, legend card, and gene hover card: monospace-forward typography, smaller UI type, and tighter card header/content padding so more data fits in the same footprint. Favors lines & mono spaced fonts when whitespace collapses.

*Headers are universally sans-serif


The chart’s inner DOM is created by D3 but applies the same Tailwind utility classes and density hooks so it visually matches the React cards.

## Interactions (how to use the chart)

- **Zoom**: Scroll the **mouse wheel** or use a **trackpad pinch** (two-finger pinch zooms the chart; the zoom behavior is handled by D3’s zoom transform).
- **Pan horizontally**: **Two-finger horizontal scroll** on a trackpad, or hold **Shift** and scroll vertically to pan along the chromosome. Plain vertical wheel motion zooms rather than pans.
- **Click on the gene bar** (the blue gene rectangles): **Centers and zooms** into that gene so individual variant markers can appear when the visible span is narrow enough.
- **Single click** on the plot **outside** the gene band: **Zooms in** toward the pointer.
- **Double-click** anywhere on the overlay: **Resets** the zoom/pan to the full region. A **Reset view** control is also mounted in the region caption row.
- **Hover** over the gene band: floating **gene summary** (variant count in that gene). **Hover** variant markers when they are shown (narrow zoom): HTML detail blurb updates with allele, locus, type, frequency, and impact tier.
- **Filters** (SNP / ins / del, minimum frequency slider, disease-linked only) live in the toolbar mounted above the SVG; they re-filter the displayed set and update counts in the region caption.

When the visible window is still very wide, the chart shows a **binned density heat strip** (counts per slice, not pathogenicity). Per-variant glyphs appear once the visible span is below about **340 kb**; a short hint under the chart explains that.

## Data (demonstration only)

- **Variants and genes** are **not** a live clinical or research feed. By default the app uses **deterministic synthetic variants** generated in the browser (`makeVariants` in `src/lib/explorerData.ts`) over a fixed chr17 interval around BRCA1-style coordinates.
- Append **`?json=1`** to the URL to load **`/data/brca17.json`** instead: still a **static bundled JSON** payload for demonstration, not a streaming API.
- Copy in the default explorer description states explicitly that coordinates and annotations follow GRCh-style numbering but the **measurements are synthetic**, not diagnostic.
- The **side chat** is a separate **general genomics / explorer assistant**. It does **not** receive live variant rows or chart state from the app; answers are based on what you type (and the system prompt in `ClaudeChat.tsx`). In dev, Vite **proxies** `/api/claude` to `http://127.0.0.1:3334` (see `vite.config.ts`), so run **`npm run dev:api`** alongside **`npm run dev`** if you want live model replies locally. **`npm run start`** serves the built app and implements the same API when `ANTHROPIC_API_KEY` is set—still unrelated to the static demo dataset.

## Scripts

- **`npm run dev`** — Vite dev server for the frontend.
- **`npm run build`** — Typecheck and production build to `dist/`.
- **`npm run preview`** — Preview the production build locally.
- **`npm run start`** — Static file server (from `dist/` if present) plus optional `/api/claude` when configured.
- **`npm run dev:api`** — API-only server mode (see `server.mjs`) for local chat testing.
