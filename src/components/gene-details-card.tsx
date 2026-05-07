import type { ComponentProps } from "react";
import * as d3 from "d3";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Gene } from "@/lib/explorerTypes";

export interface GeneDetailsCardProps
  extends Omit<ComponentProps<typeof Card>, "title"> {
  gene: Gene;
  chr: string;
  mutationCount: number;
  spanBp: number;
}

/**
 * shadcn/ui Card composition for gene intervals — extends base Card with fixed stats layout.
 */
export function GeneDetailsCard({
  gene,
  chr,
  mutationCount,
  spanBp,
  className,
  ...props
}: GeneDetailsCardProps) {
  const fmt = d3.format(",");
  return (
    <Card
      className={cn(
        "me-explorer-gene-details-card me-density-compressed pointer-events-none min-w-56 max-w-[min(22rem,calc(100vw-1.5rem))] gap-0 py-0 shadow-lg",
        className,
      )}
      {...props}
    >
      <CardHeader className="pb-2 pt-2.5">
        <CardTitle>{gene.name}</CardTitle>
        <CardDescription className="leading-snug">
          chr{chr}:{fmt(gene.start)}–{fmt(gene.end)}
        </CardDescription>
      </CardHeader>
      <CardContent className="pb-3 pt-0">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          <dt className="font-medium text-muted-foreground">
            Mutations (filtered)
          </dt>
          <dd className="text-right tabular-nums">{mutationCount.toLocaleString()}</dd>
          <dt className="font-medium text-muted-foreground">Interval length</dt>
          <dd className="text-right tabular-nums">{fmt(spanBp)} bp</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
