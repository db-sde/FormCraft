"use client";

import "@xyflow/react/dist/base.css";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useNodesState,
  useReactFlow,
  useViewport,
  type Edge,
  type EdgeProps,
  type FinalConnectionState,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  AlertTriangle,
  Check,
  Flag,
  Maximize,
  ZoomIn,
  ZoomOut,
  X,
  Wand2,
} from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { cn } from "cn";
import { TypeTile } from "../question-meta";
import {
  ASKS_WHICH_ANSWER,
  START_ID,
  answersWithoutRule,
  isForward,
  type FlowGraph,
  type MapEdge,
  type MapNode,
} from "./graph";
import { NODE_SIZE, layoutGraph, type Direction, type Positions } from "./layout";
import { addJump, withPositions, withoutPositions, type JumpTarget } from "./edits";

/**
 * The Build tab's Map view (Formflow features, stage 4): every question,
 * rule and ending at once. Drawn from the form; clicking opens the same
 * panels the list builder uses, and on a computer a question's dot drags
 * out a new jump. On a phone it's view only, top to bottom.
 */

export type MapSelection = { kind: "question" | "ending" | "rule"; id: string };

type MapContextValue = {
  selected: MapSelection | null;
  connectable: boolean;
  direction: Direction;
  open: (selection: MapSelection) => void;
};
const MapContext = createContext<MapContextValue>({
  selected: null,
  connectable: false,
  direction: "RIGHT",
  open: () => {},
});

type FlowNode = Node<{ node: MapNode }, MapNode["kind"]>;
type FlowEdge = Edge<{ edge: MapEdge }, "flow">;

const FORWARD_ONLY = "Jumps go forward, so nobody gets stuck in a loop";

function sides(direction: Direction) {
  return direction === "RIGHT"
    ? { target: Position.Left, source: Position.Right }
    : { target: Position.Top, source: Position.Bottom };
}

// --- nodes ------------------------------------------------------------------
// Kept light (no hooks beyond the context) so 200 of them pan smoothly.

const hiddenHandle = "!size-px !min-w-0 !border-0 !bg-transparent !opacity-0";

const StartNode = memo(function StartNode() {
  const { direction } = useContext(MapContext);
  return (
    <div
      data-map-node={START_ID}
      className="bg-secondary text-secondary-foreground grid h-[28px] w-[70px] place-items-center rounded-full text-[13px] font-bold"
    >
      Start
      <Handle
        type="source"
        position={sides(direction).source}
        isConnectable={false}
        className={hiddenHandle}
      />
    </div>
  );
});

const QuestionNode = memo(function QuestionNode({ data }: NodeProps<FlowNode>) {
  const { selected, connectable, direction, open } = useContext(MapContext);
  const node = data.node;
  if (node.kind !== "question") return null;
  const on = selected?.kind === "question" && selected.id === node.id;
  const side = sides(direction);
  const badge =
    node.ruleCount > 0
      ? `${node.ruleCount} rule${node.ruleCount === 1 ? "" : "s"}${node.broken ? " · issue" : ""}`
      : null;
  return (
    <div
      data-map-node={node.id}
      className={cn(
        "group/node relative h-[62px] w-[176px] rounded-[10px] border",
        node.unreachable
          ? "border-destructive border-dashed bg-[var(--alert-error-bg)]"
          : node.shownSometimes
            ? "border-ink bg-card border-dashed"
            : "border-ink bg-card",
        on && "outline-primary outline-2 outline-offset-1",
      )}
    >
      <Handle
        type="target"
        position={side.target}
        isConnectable={connectable}
        className={hiddenHandle}
      />
      <button
        type="button"
        onClick={() => open({ kind: "question", id: node.id })}
        // A statement has no number, as in the list (round-two retest N-2).
        aria-label={`${node.number ? `Question ${node.number}` : "Screen"}: ${node.title}${badge ? `, ${badge}` : ""}${node.unreachable ? ", can't be reached" : ""}`}
        aria-pressed={on}
        className="fc-focus flex size-full items-center gap-2 rounded-[10px] px-2.5 text-left"
      >
        <span className="text-muted-foreground w-4 shrink-0 text-right text-[11.5px] font-bold">
          {node.number || ""}
        </span>
        <TypeTile type={node.type} size={24} />
        <span className="line-clamp-2 min-w-0 flex-1 text-[12.5px] leading-[1.25] font-semibold">
          {node.title}
        </span>
      </button>
      {badge && (
        <span
          className={cn(
            "pointer-events-none absolute right-2 -bottom-[9px] rounded-full border px-1.5 text-[10px] leading-[16px] font-bold whitespace-nowrap",
            node.broken
              ? "border-destructive text-destructive bg-[var(--alert-error-bg)]"
              : "border-ink bg-background text-[var(--qt-text-fg)]",
          )}
        >
          {badge}
        </span>
      )}
      {node.shownSometimes && (
        <span
          title={node.shownWhen ? `Shown only if ${node.shownWhen}` : undefined}
          className="text-muted-foreground pointer-events-none absolute top-full left-1 mt-[11px] max-w-[176px] truncate text-[10.5px]"
        >
          {node.pageRule ?? "Shown sometimes"}
        </span>
      )}
      <Handle
        type="source"
        position={side.source}
        isConnectable={connectable && on}
        title={
          connectable && on
            ? "Drag to another question or an ending to add a jump"
            : undefined
        }
        className={cn(
          connectable && on
            ? "!border-primary !bg-card !size-3 !cursor-crosshair !border-2"
            : hiddenHandle,
        )}
      />
    </div>
  );
});

const EndingNode = memo(function EndingNode({ data }: NodeProps<FlowNode>) {
  const { selected, connectable, direction, open } = useContext(MapContext);
  const node = data.node;
  if (node.kind !== "ending") return null;
  const on = selected?.kind === "ending" && selected.id === node.id;
  return (
    <div
      data-map-node={node.id}
      className={cn(
        "relative h-[44px] w-[176px] rounded-[10px] border bg-[var(--qt-screens-bg)]",
        node.unused ? "border-warning border-dashed" : "border-[var(--chip-live-dot)]/35",
        on && "outline-primary outline-2 outline-offset-1",
      )}
    >
      <Handle
        type="target"
        position={sides(direction).target}
        isConnectable={connectable}
        className={hiddenHandle}
      />
      <button
        type="button"
        onClick={() => open({ kind: "ending", id: node.id })}
        aria-label={`Ending: ${node.title}${node.isDefault ? " (default)" : ""}${node.unused ? ", never used" : ""}`}
        aria-pressed={on}
        className="fc-focus flex size-full items-center gap-2 rounded-[10px] px-3 text-left"
      >
        <Flag className="size-[13px] shrink-0 text-[var(--qt-screens-fg)]" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
          {node.title}
        </span>
        {/* Said on the node, not only by its border (retest HF-73). */}
        {node.unused && (
          <span
            title="No rule leads here"
            data-testid="map-ending-unused"
            className="grid shrink-0 place-items-center text-[var(--alert-warning-fg)]"
          >
            <AlertTriangle className="size-[14px]" aria-hidden />
          </span>
        )}
      </button>
    </div>
  );
});

const NowhereNode = memo(function NowhereNode() {
  const { direction } = useContext(MapContext);
  return (
    <div
      aria-hidden
      className="border-destructive text-destructive grid size-[18px] place-items-center rounded-full border-[1.5px] bg-[var(--alert-error-bg)]"
    >
      <X className="size-3" strokeWidth={3} />
      <Handle
        type="target"
        position={sides(direction).target}
        isConnectable={false}
        className={hiddenHandle}
      />
    </div>
  );
});

const nodeTypes = {
  start: StartNode,
  question: QuestionNode,
  ending: EndingNode,
  nowhere: NowhereNode,
};

// --- edges ------------------------------------------------------------------

const FlowEdgeView = memo(function FlowEdgeView({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<FlowEdge>) {
  const { selected, open } = useContext(MapContext);
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const edge = data?.edge;
  if (!edge) return null;
  const isRule = edge.kind === "rule";
  const on = isRule && selected?.kind === "rule" && selected.id === edge.ruleId;
  const broken = isRule && edge.broken;
  const stroke = on
    ? "var(--primary)"
    : broken
      ? "var(--destructive)"
      : isRule && !edge.always
        ? "var(--qt-text-fg)"
        : "var(--foreground)";
  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        interactionWidth={16}
        style={{
          stroke,
          strokeWidth: on ? 2 : 1.4,
          strokeDasharray: isRule && !edge.always ? "5 4" : undefined,
        }}
      />
      {isRule && !edge.always && (
        <EdgeLabelRenderer>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => open({ kind: "rule", id: edge.ruleId })}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className={cn(
              "nodrag nopan pointer-events-auto absolute max-w-[190px] truncate rounded-full border px-2 text-[11px] leading-[18px] font-bold whitespace-nowrap",
              on
                ? "border-primary bg-primary text-primary-foreground"
                : broken
                  ? "border-destructive text-destructive bg-[var(--alert-error-bg)]"
                  : "bg-card hover:shadow-raised border-[var(--qt-text-fg)] text-[var(--qt-text-fg)]",
            )}
          >
            {edge.label}
            {broken && " → nowhere"}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

const edgeTypes = { flow: FlowEdgeView };

// --- the map ------------------------------------------------------------------

export type FlowMapProps = {
  schema: FormSchemaV1;
  graph: FlowGraph;
  /** Phones: view only, top to bottom. */
  narrow: boolean;
  selected: MapSelection | null;
  onSelect: (selection: MapSelection | null) => void;
  /** Every edit goes through the builder, so autosave and Undo see it. */
  onSchema: (next: FormSchemaV1) => void;
  /** Left end of the toolbar: the List / Map switch. */
  viewSwitch: ReactNode;
  /** The "Add question" menu, compact. */
  addQuestion?: ReactNode;
  onAddEnding?: () => void;
  onOpenIssues: () => void;
  /** "Show on map": centre this node. `tick` repeats it. */
  focus: { id: string; tick: number } | null;
};

export default function FlowMap(props: FlowMapProps) {
  return (
    <ReactFlowProvider>
      <FlowMapInner {...props} />
    </ReactFlowProvider>
  );
}

function FlowMapInner({
  schema,
  graph,
  narrow,
  selected,
  onSelect,
  onSchema,
  viewSwitch,
  addQuestion,
  onAddEnding,
  onOpenIssues,
  focus,
}: FlowMapProps) {
  const direction: Direction = narrow ? "DOWN" : "RIGHT";
  const flow = useReactFlow<FlowNode, FlowEdge>();
  const wrapRef = useRef<HTMLDivElement>(null);

  // Auto layout: only when the graph's shape changes, not on text edits.
  const [auto, setAuto] = useState<{ key: string; positions: Positions } | null>(null);
  const layoutKey = `${direction}|${graph.shapeKey}`;
  // The graph as of its last change of shape: text edits don't re-run it.
  const shape = useMemo(
    () => ({ nodes: graph.nodes, edges: graph.edges }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph.shapeKey],
  );
  useEffect(() => {
    let live = true;
    void layoutGraph(shape, direction).then((positions) => {
      if (live) setAuto({ key: layoutKey, positions });
    });
    return () => {
      live = false;
    };
  }, [shape, layoutKey, direction]);

  const saved = schema.mapLayout?.positions;
  // Saved spots are for the computer layout; the phone's runs top down.
  const derivedNodes = useMemo<FlowNode[]>(() => {
    if (!auto) return [];
    return graph.nodes.map((node) => ({
      id: node.id,
      type: node.kind,
      position: (!narrow && saved?.[node.id]) ||
        auto.positions[node.id] || { x: 0, y: 0 },
      data: { node },
      draggable: !narrow && node.kind !== "nowhere",
      selectable: false,
      connectable: node.kind === "question",
      width: NODE_SIZE[node.kind].width,
      height: NODE_SIZE[node.kind].height,
    }));
  }, [graph.nodes, auto, saved, narrow]);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  useEffect(() => setNodes(derivedNodes), [derivedNodes, setNodes]);

  // What a line joins, in words: React Flow's own name for it is "Edge
  // from {id} to {id}" (round-three retest).
  const nodeNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const n of graph.nodes) {
      names.set(
        n.id,
        n.kind === "start"
          ? "Start"
          : n.kind === "ending"
            ? `ending “${n.title}”`
            : n.kind === "nowhere"
              ? "nowhere"
              : n.number
                ? `question ${n.number}, “${n.title}”`
                : `screen “${n.title}”`,
      );
    }
    return names;
  }, [graph.nodes]);
  const edges = useMemo<FlowEdge[]>(
    () =>
      graph.edges.map((edge) => {
        const from = nodeNames.get(edge.from) ?? "a question";
        const to = nodeNames.get(edge.to) ?? "a question";
        const on =
          edge.kind === "rule" &&
          selected?.kind === "rule" &&
          selected.id === edge.ruleId;
        const color = on
          ? "var(--primary)"
          : edge.kind === "rule" && edge.broken
            ? "var(--destructive)"
            : edge.kind === "rule" && !edge.always
              ? "var(--qt-text-fg)"
              : "var(--foreground)";
        return {
          id: edge.id,
          ariaLabel:
            edge.kind === "rule"
              ? `Rule “${edge.label}”: ${from} to ${to}`
              : `Next: ${from} to ${to}`,
          source: edge.from,
          target: edge.to,
          type: "flow",
          data: { edge },
          zIndex: on ? 10 : 0,
          markerEnd:
            edge.kind === "rule" && edge.broken
              ? undefined
              : {
                  type: MarkerType.Arrow,
                  color,
                  width: 16,
                  height: 16,
                  strokeWidth: 1.6,
                },
          selectable: false,
          focusable: false,
        };
      }),
    [graph.edges, nodeNames, selected],
  );

  // Fit once the first layout is in, and again on a phone/computer switch.
  const fittedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!auto || nodes.length === 0 || fittedFor.current === direction) return;
    fittedFor.current = direction;
    requestAnimationFrame(() => void flow.fitView({ padding: 0.12, maxZoom: 1 }));
  }, [auto, nodes.length, direction, flow]);

  // "Show on map".
  useEffect(() => {
    if (!focus) return;
    const node = flow.getNode(focus.id);
    if (!node) return;
    const size = NODE_SIZE[node.type ?? "question"];
    void flow.setCenter(
      node.position.x + size.width / 2,
      node.position.y + size.height / 2,
      { zoom: Math.max(flow.getZoom(), 0.9), duration: 300 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.tick]);

  // The phone's one-time tip.
  const [tip, setTip] = useState(() => {
    try {
      return !localStorage.getItem("hf-map-tip");
    } catch {
      return false; // private mode: no tip
    }
  });
  const dismissTip = useCallback(() => {
    setTip(false);
    try {
      localStorage.setItem("hf-map-tip", "1");
    } catch {
      /* ignore */
    }
  }, []);

  const open = useCallback(
    (selection: MapSelection) => {
      if (tip) dismissTip();
      onSelect(selection);
    },
    [onSelect, tip, dismissTip],
  );

  // Drag to connect: what was dropped where.
  const [ask, setAsk] = useState<{
    from: string;
    target: JumpTarget;
    x: number;
    y: number;
  } | null>(null);
  const [refusal, setRefusal] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!refusal) return;
    const t = setTimeout(() => setRefusal(null), 2600);
    return () => clearTimeout(t);
  }, [refusal]);

  function local(event: MouseEvent | TouchEvent) {
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    const rect = wrapRef.current?.getBoundingClientRect();
    return {
      clientX: point?.clientX ?? 0,
      clientY: point?.clientY ?? 0,
      x: (point?.clientX ?? 0) - (rect?.left ?? 0),
      y: (point?.clientY ?? 0) - (rect?.top ?? 0),
    };
  }

  function makeJump(
    from: string,
    target: JumpTarget,
    answer: { value: string | boolean } | null,
  ) {
    const { schema: next, ruleId } = addJump(schema, from, target, answer);
    onSchema(next);
    onSelect({ kind: "rule", id: ruleId });
  }

  // While a line is being drawn: over an earlier question, say why it
  // can't go there before the drop (QA NF26-21).
  const [drawingFrom, setDrawingFrom] = useState<string | null>(null);
  const [backwards, setBackwards] = useState<{ x: number; y: number } | null>(null);
  function onDrawMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drawingFrom) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    const over = (
      document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest("[data-map-node]") as HTMLElement | null
    )?.dataset.mapNode;
    const node = over ? graph.nodes.find((n) => n.id === over) : undefined;
    const refused =
      !!over &&
      over !== drawingFrom &&
      node?.kind === "question" &&
      !isForward(schema, drawingFrom, over);
    setBackwards(
      refused
        ? {
            x: event.clientX - (rect?.left ?? 0),
            y: event.clientY - (rect?.top ?? 0),
          }
        : null,
    );
  }

  const forwardOnlyAt = backwards ?? refusal;

  function onConnectEnd(event: MouseEvent | TouchEvent, state: FinalConnectionState) {
    setDrawingFrom(null);
    setBackwards(null);
    const from = state.fromNode?.id;
    if (!from) return;
    const p = local(event);
    const dropped =
      state.toNode?.id ??
      (
        document
          .elementFromPoint(p.clientX, p.clientY)
          ?.closest("[data-map-node]") as HTMLElement | null
      )?.dataset.mapNode;
    if (!dropped || dropped === from || dropped === START_ID) return;
    const node = graph.nodes.find((n) => n.id === dropped);
    if (!node || (node.kind !== "question" && node.kind !== "ending")) return;
    if (node.kind === "question" && !isForward(schema, from, dropped)) {
      setRefusal({ x: p.x, y: p.y });
      return;
    }
    const target: JumpTarget = { kind: node.kind, id: node.id };
    const source = schema.questions.find((q) => q.id === from);
    if (source && ASKS_WHICH_ANSWER.has(source.type)) {
      setAsk({ from, target, x: p.x, y: p.y });
      return;
    }
    makeJump(from, target, null);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const el = event.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
    const step = 80;
    const v = flow.getViewport();
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (pan[event.key]) {
      event.preventDefault();
      const [dx, dy] = pan[event.key];
      void flow.setViewport({ ...v, x: v.x + dx, y: v.y + dy }, { duration: 120 });
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      void flow.zoomIn({ duration: 120 });
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      void flow.zoomOut({ duration: 120 });
    } else if (event.key === "0") {
      event.preventDefault();
      void flow.fitView({ padding: 0.12, maxZoom: 1, duration: 200 });
    } else if (event.key === "Escape" && (ask || selected)) {
      setAsk(null);
      onSelect(null);
    }
  }

  const issueCount = graph.issues.length;
  const context = useMemo<MapContextValue>(
    () => ({ selected, connectable: !narrow, direction, open }),
    [selected, narrow, direction, open],
  );
  const toolGroup =
    "border-ink bg-card shadow-raised flex h-10 items-center gap-0.5 rounded-[10px] border px-1";
  const toolButton =
    "fc-focus hover:bg-hover-wash grid size-8 place-items-center rounded-[7px] disabled:opacity-40";

  return (
    <MapContext.Provider value={context}>
      <div
        ref={wrapRef}
        onKeyDown={onKeyDown}
        // The phone's tip goes at the first tap anywhere (flow-m1).
        onClickCapture={narrow && tip ? dismissTip : undefined}
        onPointerMove={drawingFrom ? onDrawMove : undefined}
        role="region"
        aria-label="Flow map of the form. Tab moves through the questions and endings in order, Enter opens one, arrow keys pan, + and - zoom and 0 fits the map. The List view is the screen-reader-friendly way to edit questions and rules."
        className="hf-flow-map relative size-full min-h-[420px]"
        data-testid="flow-map"
      >
        <ReactFlow<FlowNode, FlowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_, __, moved) => {
            const out: Positions = {};
            for (const n of moved) out[n.id] = n.position;
            onSchema(withPositions(schema, out));
          }}
          onConnectStart={(_, { nodeId }) => setDrawingFrom(nodeId)}
          onConnectEnd={onConnectEnd}
          // Nodes open from their own buttons; this keeps them clickable
          // when nothing else about them is (a phone's view-only map).
          onNodeClick={() => {}}
          onPaneClick={() => {
            setAsk(null);
            if (selected) onSelect(null);
          }}
          nodesConnectable={!narrow}
          nodesDraggable={!narrow}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          disableKeyboardA11y
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          zoomOnDoubleClick={false}
          connectionRadius={28}
          connectionLineStyle={{
            stroke: "var(--primary)",
            strokeWidth: 2,
            strokeDasharray: "5 4",
          }}
          minZoom={0.2}
          maxZoom={2}
          onlyRenderVisibleElements={graph.nodes.length > 80}
          proOptions={{ hideAttribution: true }}
          className="bg-transparent"
        >
          {!narrow && (
            <MiniMap
              pannable
              zoomable
              ariaLabel="Overview of the map"
              onClick={(_, position) =>
                void flow.setCenter(position.x, position.y, {
                  zoom: flow.getZoom(),
                  duration: 250,
                })
              }
              nodeColor={(n) =>
                n.type === "ending"
                  ? "var(--qt-screens-bg)"
                  : n.type === "start"
                    ? "var(--secondary)"
                    : "var(--ink)"
              }
              nodeStrokeWidth={0}
              maskColor="color-mix(in srgb, var(--board) 70%, transparent)"
              className="border-ink !bg-card rounded-[10px] border"
              style={{ width: 180, height: 110 }}
            />
          )}
        </ReactFlow>

        {/* Toolbar */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
          <div className="pointer-events-auto">{viewSwitch}</div>
          {narrow && (
            <span
              data-testid="map-view-only"
              className="border-ink bg-card text-muted-foreground flex h-10 items-center rounded-[10px] border px-3 text-[13px] font-semibold"
            >
              Map · view only
            </span>
          )}
          <div className={cn(toolGroup, "pointer-events-auto")}>
            <button
              type="button"
              aria-label="Zoom out"
              className={toolButton}
              onClick={() => void flow.zoomOut({ duration: 150 })}
            >
              <ZoomOut className="size-4" />
            </button>
            <ZoomLevel />
            <button
              type="button"
              aria-label="Zoom in"
              className={toolButton}
              onClick={() => void flow.zoomIn({ duration: 150 })}
            >
              <ZoomIn className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Fit to screen"
              title="Fit to screen"
              className={toolButton}
              onClick={() =>
                void flow.fitView({ padding: 0.12, maxZoom: 1, duration: 250 })
              }
            >
              <Maximize className="size-4" />
            </button>
            {!narrow && saved && Object.keys(saved).length > 0 && (
              <button
                type="button"
                title="Tidy up: put every node back in the automatic layout"
                className="fc-focus hover:bg-hover-wash flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[13.5px] font-semibold"
                onClick={() => onSchema(withoutPositions(schema))}
              >
                <Wand2 className="size-4" /> Tidy up
              </button>
            )}
          </div>
          {!narrow && (addQuestion || onAddEnding) && (
            <div className={cn(toolGroup, "pointer-events-auto")}>
              {addQuestion}
              {onAddEnding && (
                <button
                  type="button"
                  onClick={onAddEnding}
                  className="fc-focus hover:bg-hover-wash flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[13.5px] font-semibold"
                >
                  <Flag className="size-4" /> Add ending
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={onOpenIssues}
            data-testid="map-issues-button"
            className={cn(
              "fc-focus shadow-raised pointer-events-auto flex h-10 items-center gap-1.5 rounded-[10px] border px-3 text-[13.5px] font-semibold",
              issueCount > 0
                ? "border-destructive bg-card text-destructive"
                : "border-ink bg-card text-[var(--chip-live-fg)]",
              narrow && "ml-auto",
            )}
          >
            {issueCount > 0 ? (
              <AlertTriangle className="size-4" />
            ) : (
              <Check className="size-4" />
            )}
            {issueCount > 0
              ? `${issueCount} issue${issueCount === 1 ? "" : "s"}`
              : "No issues"}
          </button>
        </div>

        {/* Legend */}
        {!narrow && (
          <div className="border-ink bg-card text-muted-foreground pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-4 rounded-[10px] border px-3.5 py-2 text-[12px]">
            <span className="flex items-center gap-2">
              <span className="border-foreground w-7 border-t-[1.5px]" /> Next question
            </span>
            <span className="flex items-center gap-2">
              <span className="w-7 border-t-[1.5px] border-dashed border-[var(--qt-text-fg)]" />
              Rule (jump or ending)
            </span>
            <span className="flex items-center gap-2">
              <span className="size-3 rounded-full bg-[var(--qt-screens-bg)]" /> Ending
            </span>
          </div>
        )}

        {!auto && (
          <p className="text-muted-foreground absolute inset-0 grid place-items-center text-sm">
            Drawing the map…
          </p>
        )}

        {ask && (
          <WhichAnswer
            schema={schema}
            from={ask.from}
            x={ask.x}
            y={ask.y}
            onPick={(answer) => {
              const { from, target } = ask;
              setAsk(null);
              makeJump(from, target, answer);
            }}
            onClose={() => setAsk(null)}
          />
        )}

        {forwardOnlyAt && (
          <div
            role="status"
            data-testid="map-forward-only"
            style={{ left: forwardOnlyAt.x, top: forwardOnlyAt.y + 14 }}
            className="bg-secondary text-secondary-foreground pointer-events-none absolute z-20 max-w-[240px] -translate-x-1/2 rounded-[8px] px-3 py-2 text-[12.5px] leading-snug font-semibold shadow-lg"
          >
            {FORWARD_ONLY}
          </div>
        )}

        {narrow && tip && (
          <button
            type="button"
            onClick={dismissTip}
            className="bg-secondary text-secondary-foreground absolute inset-x-3 bottom-3 z-10 rounded-[10px] px-4 py-3 text-left text-[14px] leading-snug"
          >
            Pinch to zoom. Tap a question to see its rules. Drag to connect on a computer.
          </button>
        )}
      </div>
    </MapContext.Provider>
  );
}

/** The zoom level, on its own so panning re-renders only this. */
function ZoomLevel() {
  const { zoom } = useViewport();
  return (
    <span className="w-11 text-center text-[13px] font-semibold tabular-nums max-lg:hidden">
      {Math.round(zoom * 100)}%
    </span>
  );
}

/** After a drop from a choice question: which answer is the jump for?
 * Only answers without a rule yet, plus any other answer. */
function WhichAnswer({
  schema,
  from,
  x,
  y,
  onPick,
  onClose,
}: {
  schema: FormSchemaV1;
  from: string;
  x: number;
  y: number;
  onPick: (answer: { value: string | boolean } | null) => void;
  onClose: () => void;
}) {
  const answers = answersWithoutRule(schema, from);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      role="dialog"
      aria-label="Which answer is this jump for?"
      style={{ left: x, top: y + 10 }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="border-ink bg-card absolute z-20 flex w-[230px] -translate-x-1/2 flex-col gap-0.5 rounded-[10px] border p-1.5 shadow-lg"
    >
      <p className="text-muted-foreground px-2 pt-1 pb-1.5 text-[12px] font-bold">
        Which answer is this jump for?
      </p>
      {answers.map((a, i) => (
        <button
          key={a.id}
          ref={i === 0 ? first : undefined}
          type="button"
          onClick={() => onPick({ value: a.value })}
          className="fc-focus hover:bg-hover-wash truncate rounded-[6px] px-2 py-1.5 text-left text-[13.5px] font-semibold"
        >
          {a.label}
        </button>
      ))}
      <button
        ref={answers.length === 0 ? first : undefined}
        type="button"
        onClick={() => onPick(null)}
        className="fc-focus hover:bg-hover-wash rounded-[6px] px-2 py-1.5 text-left text-[13.5px] font-semibold"
      >
        Any other answer
      </button>
      <button
        type="button"
        onClick={onClose}
        className="fc-focus text-muted-foreground hover:bg-hover-wash rounded-[6px] px-2 py-1 text-left text-[12.5px]"
      >
        Cancel
      </button>
    </div>
  );
}
