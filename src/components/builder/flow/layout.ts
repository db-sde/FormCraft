import type { ElkNode } from "elkjs/lib/elk-api";
import type { FlowGraph, MapNode } from "./graph";

/**
 * Auto layout for the flow map: ELK's layered algorithm, left to right
 * on a computer and top to bottom on a phone. Loaded only when the map
 * opens; forms with more than 60 questions lay out in a Web Worker so
 * the builder stays responsive.
 */

export type Direction = "RIGHT" | "DOWN";
export type Positions = Record<string, { x: number; y: number }>;

export const NODE_SIZE: Record<MapNode["kind"], { width: number; height: number }> = {
  question: { width: 176, height: 62 },
  ending: { width: 176, height: 44 },
  start: { width: 70, height: 28 },
  nowhere: { width: 18, height: 18 },
};

/** Room for a rule's label on its line, so labels never sit on a node. */
export function labelSize(text: string) {
  return { width: Math.round(text.length * 6.4 + 20), height: 20 };
}

const WORKER_ABOVE = 60;

type Elk = { layout: (graph: ElkNode) => Promise<ElkNode> };
let mainThread: Promise<Elk> | null = null;
let worker: Promise<Elk> | null = null;

function elkFor(questions: number): Promise<Elk> {
  if (questions > WORKER_ABOVE && typeof Worker !== "undefined") {
    worker ??= import("elkjs/lib/elk-api").then(
      ({ default: ELK }) =>
        new ELK({
          workerFactory: () =>
            new Worker(new URL("elkjs/lib/elk-worker.min.js", import.meta.url)),
        }),
    );
    return worker;
  }
  mainThread ??= import("elkjs/lib/elk.bundled.js").then(({ default: ELK }) => new ELK());
  return mainThread;
}

export async function layoutGraph(
  graph: Pick<FlowGraph, "nodes" | "edges">,
  direction: Direction,
): Promise<Positions> {
  const questions = graph.nodes.filter((n) => n.kind === "question").length;
  const elk = await elkFor(questions);
  const ids = new Set(graph.nodes.map((n) => n.id));
  const edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const reached = new Set(edges.map((e) => e.to));
  // A question nothing leads to sits after the one before it, as in the
  // list, instead of out at the start (QA NF26-20). Layout only: no line
  // is drawn for these.
  const placeholders: typeof edges = [];
  let previous: string | null = null;
  for (const n of graph.nodes) {
    if (n.kind !== "question") continue;
    if (previous && !reached.has(n.id)) {
      placeholders.push({ kind: "next", id: `layout-${n.id}`, from: previous, to: n.id });
    }
    previous = n.id;
  }
  const root: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      "elk.spacing.nodeNode": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": "50",
      "elk.spacing.edgeLabel": "4",
      "elk.edgeLabels.placement": "CENTER",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.crossingMinimization.forceNodeModelOrder": "false",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.separateConnectedComponents": "false",
    },
    children: graph.nodes.map((n) => ({
      id: n.id,
      ...NODE_SIZE[n.kind],
      // An ending nothing leads to stays with the other endings, at the
      // far side, not out at the start (QA NF26-20).
      layoutOptions:
        n.kind === "ending" && !reached.has(n.id)
          ? { "elk.layered.layering.layerConstraint": "LAST" }
          : undefined,
    })),
    edges: [...edges, ...placeholders].map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      labels:
        e.kind === "rule" && !e.always
          ? [{ text: e.label, ...labelSize(e.label) }]
          : undefined,
    })),
  };
  const out = await elk.layout(root);
  const positions: Positions = {};
  for (const child of out.children ?? []) {
    positions[child.id] = { x: Math.round(child.x ?? 0), y: Math.round(child.y ?? 0) };
  }
  return positions;
}
