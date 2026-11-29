import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ReactFlow,
  Controls,
  Background,
  Panel,
  BackgroundVariant,
  type NodeTypes,
  type NodeMouseHandler,
  type Node,
  type Edge,
  type EdgeMouseHandler,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { TaskNode } from "./TaskNode.tsx";
import { useTheme } from "../../hooks/use-theme.ts";

const nodeTypes: NodeTypes = { task: TaskNode };
const fitViewOptions = { minZoom: 0.5, maxZoom: 1, padding: 0.15 };

interface GraphViewProps {
  nodes: Node[];
  edges: Edge[];
  defaultViewport?: Viewport;
  onViewportChange?: (viewport: Viewport) => void;
  matchedNodeIds?: Set<string>;
  searchActive?: boolean;
  onToggleFold?: (taskId: string) => void;
}

interface TaskPair {
  from: string;
  to: string;
}

const pairsOf = (edge: Edge): TaskPair[] => (edge.data?.pairs as TaskPair[] | undefined) ?? [];

export function GraphView({
  nodes,
  edges,
  defaultViewport,
  onViewportChange,
  matchedNodeIds,
  searchActive,
  onToggleFold,
}: GraphViewProps) {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [inspectedId, setInspectedId] = useState<string>();
  const inspected = edges.find((e) => e.id === inspectedId);
  const combined = edges.filter((e) => pairsOf(e).length > 1);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      navigate(`/tasks/${node.data.taskId}`);
    },
    [navigate],
  );

  const onEdgeClick: EdgeMouseHandler = useCallback((_event, edge) => {
    if (edge.data?.kind === "dependency") setInspectedId(edge.id);
  }, []);

  const decoratedNodes = useMemo(() => {
    const search = searchActive && matchedNodeIds;
    return nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        onToggle: onToggleFold,
        ...(search && {
          highlighted: matchedNodeIds.has(node.id),
          dimmed: !matchedNodeIds.has(node.id),
        }),
      },
    }));
  }, [nodes, matchedNodeIds, searchActive, onToggleFold]);

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-500 dark:text-gray-400">
        No tasks to display
      </div>
    );
  }

  const hasRestoredViewport = defaultViewport !== undefined;
  const dotColor = theme === "dark" ? "#374151" : "#e5e7eb";

  return (
    <ReactFlow
      nodes={decoratedNodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      fitView={!hasRestoredViewport}
      fitViewOptions={fitViewOptions}
      defaultViewport={hasRestoredViewport ? defaultViewport : undefined}
      onViewportChange={onViewportChange}
      minZoom={0.1}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
    >
      {(combined.length > 0 || inspected) && (
        <Panel position="top-right">
          <div className="bg-white/95 border border-gray-200 rounded-lg shadow-sm p-3 text-xs space-y-2 max-w-64 dark:bg-gray-800/95 dark:border-gray-700 dark:text-gray-200">
            {combined.map((e) => (
              <button
                key={e.id}
                type="button"
                aria-pressed={e.id === inspectedId}
                onClick={() => setInspectedId(e.id)}
                className="block text-left underline"
              >
                {`${e.source} → ${e.target} (${pairsOf(e).length} dependencies)`}
              </button>
            ))}
            {inspected && (
              <div>
                <div className="flex items-center justify-between font-medium">
                  <span>{`Task pairs, ${inspected.source} → ${inspected.target}`}</span>
                  <button type="button" aria-label="Close task pairs" onClick={() => setInspectedId(undefined)}>
                    &times;
                  </button>
                </div>
                <ul className="font-mono">
                  {pairsOf(inspected).map((p) => (
                    <li key={`${p.from}>${p.to}`}>{`${p.from} → ${p.to}`}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Panel>
      )}
      <Controls position="bottom-right" />
      <Background variant={BackgroundVariant.Dots} gap={16} size={1} color={dotColor} />
    </ReactFlow>
  );
}
