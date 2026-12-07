import { useCallback, useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import {
  ArrowUpRight,
  Circle as CircleIcon,
  CopyPlus,
  Diamond,
  Download,
  Eraser,
  Grid3X3,
  Hand,
  Highlighter,
  Maximize2,
  Minus,
  MousePointer2,
  PaintBucket,
  Pen,
  Plus,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import type {
  RemoteCursor,
  WhiteboardBackground,
  WhiteboardItem,
  WhiteboardTool,
} from '../../lib/studyGroupTypes';

type StudyWhiteboardPanelProps = {
  items: WhiteboardItem[];
  remoteCursors: RemoteCursor[];
  currentUid: string;
  isStaff: boolean;
  onAddItem: (item: WhiteboardItem) => void;
  onUpdateItem: (itemId: string, patch: Partial<WhiteboardItem>) => void;
  onDeleteItem: (itemId: string) => void;
  onClearBoard: () => void;
  onCursorMove: (x: number, y: number, color: string) => void;
};

const SWATCHES = [
  '#0F172A',
  '#2563EB',
  '#059669',
  '#D97706',
  '#E11D48',
  '#7C3AED',
  '#0891B2',
  '#FFFFFF',
];
const STICKY_FILLS = ['#FEF08A', '#BFDBFE', '#BBF7D0', '#FECDD3', '#E9D5FF'];
const STROKE_WIDTHS = [2, 4, 7, 12];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;

const TOOLS: {
  id: WhiteboardTool;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'select', label: 'Select & multi-select', shortcut: 'V', icon: MousePointer2 },
  { id: 'hand', label: 'Pan canvas', shortcut: 'H', icon: Hand },
  { id: 'pen', label: 'Pen', shortcut: 'P', icon: Pen },
  { id: 'highlighter', label: 'Highlighter', shortcut: 'M', icon: Highlighter },
  { id: 'eraser', label: 'Eraser (click or drag)', shortcut: 'E', icon: Eraser },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: ArrowUpRight },
  { id: 'line', label: 'Line', shortcut: 'L', icon: Minus },
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'circle', label: 'Circle', shortcut: 'O', icon: CircleIcon },
  { id: 'diamond', label: 'Diamond', shortcut: 'D', icon: Diamond },
  { id: 'sticky', label: 'Sticky note', shortcut: 'S', icon: StickyNote },
  { id: 'text', label: 'Text label', shortcut: 'T', icon: Type },
];

type PendingTextEditor = {
  mode: 'create' | 'edit';
  editingId?: string;
  kind: 'sticky' | 'text';
  worldX: number;
  worldY: number;
  value: string;
  stickyFill: string;
};

function makeId(): string {
  return `wb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function hexToSoftFill(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'rgba(37, 99, 235, 0.14)';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return 'rgba(37, 99, 235, 0.14)';
  return `rgba(${r}, ${g}, ${b}, 0.16)`;
}

function getWorldPoint(stage: Konva.Stage): { x: number; y: number } | null {
  const ptr = stage.getPointerPosition();
  if (!ptr) return null;
  const scale = stage.scaleX() || 1;
  return {
    x: (ptr.x - stage.x()) / scale,
    y: (ptr.y - stage.y()) / scale,
  };
}

export function StudyWhiteboardPanel({
  items,
  remoteCursors,
  currentUid,
  isStaff,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onClearBoard,
  onCursorMove,
}: StudyWhiteboardPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const layerRef = useRef<Konva.Layer | null>(null);
  const previewLayerRef = useRef<Konva.Layer | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);

  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState('#2563EB');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [background, setBackground] = useState<WhiteboardBackground>('dots');
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingText, setPendingText] = useState<PendingTextEditor | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewport, setViewport] = useState({ scale: 1, x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  // Local undo/redo stack for own added items
  const [undoStack, setUndoStack] = useState<WhiteboardItem[]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardItem[]>([]);

  // Live refs for Konva listeners
  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const strokeRef = useRef(strokeWidth);
  const filledRef = useRef(shapeFilled);
  const itemsRef = useRef(items);
  const selectedIdsRef = useRef(selectedIds);
  const spaceHeldRef = useRef(false);
  const drawingRef = useRef<WhiteboardItem | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{ ptrX: number; ptrY: number; stageX: number; stageY: number } | null>(
    null,
  );
  const erasingRef = useRef(false);
  const lastCursorEmitRef = useRef(0);
  const callbacksRef = useRef({ onAddItem, onUpdateItem, onDeleteItem, onCursorMove });

  toolRef.current = tool;
  colorRef.current = color;
  strokeRef.current = strokeWidth;
  filledRef.current = shapeFilled;
  itemsRef.current = items;
  selectedIdsRef.current = selectedIds;
  callbacksRef.current = { onAddItem, onUpdateItem, onDeleteItem, onCursorMove };

  // Drop selected IDs that were deleted remotely
  useEffect(() => {
    const existing = new Set(items.map((w) => w.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [items]);

  // Clear selection when switching away from select tool
  useEffect(() => {
    if (tool !== 'select') {
      setSelectedIds([]);
    }
  }, [tool]);

  const commitNewItem = useCallback((item: WhiteboardItem) => {
    setUndoStack((prev) => [...prev.slice(-49), item]);
    setRedoStack([]);
    callbacksRef.current.onAddItem(item);
  }, []);

  const syncNodeTransform = useCallback((node: Konva.Node) => {
    const id = node.id();
    if (!id) return;
    const patch: Partial<WhiteboardItem> = {
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      rotation: Math.round(node.rotation() * 10) / 10,
      scaleX: Math.round(node.scaleX() * 1000) / 1000,
      scaleY: Math.round(node.scaleY() * 1000) / 1000,
    };
    callbacksRef.current.onUpdateItem(id, patch);
  }, []);

  const createNodeForItem = useCallback(
    (item: WhiteboardItem, interactive: boolean): Konva.Shape | Konva.Group | null => {
      const isSelect = interactive && toolRef.current === 'select';

      const handleSelectOrErase = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (!interactive) return;
        if (toolRef.current === 'eraser') {
          e.cancelBubble = true;
          callbacksRef.current.onDeleteItem(item.id);
          return;
        }
        if (toolRef.current !== 'select') return;
        e.cancelBubble = true;
        const shift = 'shiftKey' in e.evt && e.evt.shiftKey;
        setSelectedIds((prev) => {
          if (shift) {
            return prev.includes(item.id)
              ? prev.filter((id) => id !== item.id)
              : [...prev, item.id];
          }
          if (prev.includes(item.id) && prev.length > 1) {
            return prev;
          }
          return [item.id];
        });
      };

      const attachCommon = (node: Konva.Node) => {
        if (typeof item.rotation === 'number') node.rotation(item.rotation);
        if (typeof item.scaleX === 'number') node.scaleX(item.scaleX);
        if (typeof item.scaleY === 'number') node.scaleY(item.scaleY);
        if (!interactive) return;

        node.on('click tap', handleSelectOrErase);
        node.on('pointerenter', () => {
          if (toolRef.current === 'eraser' && erasingRef.current) {
            callbacksRef.current.onDeleteItem(item.id);
          }
        });
        node.on('dragend', () => {
          syncNodeTransform(node);
        });
        node.on('transformend', () => {
          syncNodeTransform(node);
        });
      };

      if (item.kind === 'pen' || item.kind === 'highlighter' || item.kind === 'line') {
        const line = new Konva.Line({
          id: item.id,
          name: 'wb-item',
          points: item.points ?? [],
          stroke: item.color,
          strokeWidth:
            item.kind === 'highlighter' ? Math.max(14, item.strokeWidth * 3.5) : item.strokeWidth,
          opacity: item.kind === 'highlighter' ? 0.34 : 1,
          lineCap: 'round',
          lineJoin: 'round',
          tension: item.kind === 'line' ? 0 : 0.35,
          hitStrokeWidth: 16,
          draggable: isSelect,
          x: item.x ?? 0,
          y: item.y ?? 0,
        });
        attachCommon(line);
        return line;
      }

      if (item.kind === 'arrow') {
        const arrow = new Konva.Arrow({
          id: item.id,
          name: 'wb-item',
          points: item.points ?? [],
          stroke: item.color,
          fill: item.color,
          strokeWidth: item.strokeWidth,
          pointerLength: Math.max(10, item.strokeWidth * 2.8),
          pointerWidth: Math.max(8, item.strokeWidth * 2.4),
          lineCap: 'round',
          lineJoin: 'round',
          hitStrokeWidth: 16,
          draggable: isSelect,
          x: item.x ?? 0,
          y: item.y ?? 0,
        });
        attachCommon(arrow);
        return arrow;
      }

      if (item.kind === 'rect') {
        const rect = new Konva.Rect({
          id: item.id,
          name: 'wb-item',
          x: item.x ?? 0,
          y: item.y ?? 0,
          width: item.width ?? 0,
          height: item.height ?? 0,
          stroke: item.color,
          fill: item.fill || undefined,
          strokeWidth: item.strokeWidth,
          cornerRadius: 6,
          hitStrokeWidth: 14,
          draggable: isSelect,
        });
        attachCommon(rect);
        return rect;
      }

      if (item.kind === 'circle') {
        const circle = new Konva.Circle({
          id: item.id,
          name: 'wb-item',
          x: item.x ?? 0,
          y: item.y ?? 0,
          radius: Math.max(2, item.radius ?? 2),
          stroke: item.color,
          fill: item.fill || undefined,
          strokeWidth: item.strokeWidth,
          hitStrokeWidth: 14,
          draggable: isSelect,
        });
        attachCommon(circle);
        return circle;
      }

      if (item.kind === 'diamond') {
        const w = item.width ?? 0;
        const h = item.height ?? 0;
        const diamond = new Konva.Line({
          id: item.id,
          name: 'wb-item',
          x: item.x ?? 0,
          y: item.y ?? 0,
          points: [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2],
          closed: true,
          stroke: item.color,
          fill: item.fill || undefined,
          strokeWidth: item.strokeWidth,
          lineJoin: 'round',
          hitStrokeWidth: 14,
          draggable: isSelect,
        });
        attachCommon(diamond);
        return diamond;
      }

      if (item.kind === 'sticky') {
        const group = new Konva.Group({
          id: item.id,
          name: 'wb-item',
          x: item.x ?? 40,
          y: item.y ?? 40,
          draggable: isSelect,
        });
        const w = item.width ?? 184;
        const h = item.height ?? 120;
        group.add(
          new Konva.Rect({
            width: w,
            height: h,
            fill: item.fill ?? '#FEF08A',
            cornerRadius: 8,
            shadowColor: 'rgba(15, 23, 42, 0.16)',
            shadowBlur: 10,
            shadowOffsetY: 3,
          }),
        );
        group.add(
          new Konva.Text({
            x: 12,
            y: 12,
            width: w - 24,
            height: h - 24,
            text: item.text ?? '',
            fontSize: 13,
            fontFamily: 'DM Sans, system-ui, sans-serif',
            fill: '#0F172A',
            lineHeight: 1.35,
            wrap: 'word',
          }),
        );
        attachCommon(group);
        if (interactive) {
          group.on('dblclick dbltap', (e) => {
            e.cancelBubble = true;
            setPendingText({
              mode: 'edit',
              editingId: item.id,
              kind: 'sticky',
              worldX: Math.round(group.x()),
              worldY: Math.round(group.y()),
              value: item.text ?? '',
              stickyFill: item.fill ?? '#FEF08A',
            });
          });
        }
        return group;
      }

      if (item.kind === 'text') {
        const text = new Konva.Text({
          id: item.id,
          name: 'wb-item',
          x: item.x ?? 40,
          y: item.y ?? 40,
          text: item.text ?? '',
          fontSize: 17,
          fontStyle: '600',
          fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
          fill: item.color,
          draggable: isSelect,
        });
        attachCommon(text);
        if (interactive) {
          text.on('dblclick dbltap', (e) => {
            e.cancelBubble = true;
            setPendingText({
              mode: 'edit',
              editingId: item.id,
              kind: 'text',
              worldX: Math.round(text.x()),
              worldY: Math.round(text.y()),
              value: item.text ?? '',
              stickyFill: STICKY_FILLS[0],
            });
          });
        }
        return text;
      }

      return null;
    },
    [syncNodeTransform],
  );

  // Mount imperative Konva stage once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const stage = new Konva.Stage({
      container,
      width: Math.max(300, container.clientWidth),
      height: Math.max(260, container.clientHeight),
    });

    const mainLayer = new Konva.Layer();
    const previewLayer = new Konva.Layer({ listening: false });
    const transformer = new Konva.Transformer({
      borderStroke: '#2563EB',
      borderStrokeWidth: 1.5,
      anchorStroke: '#2563EB',
      anchorFill: '#FFFFFF',
      anchorSize: 8,
      anchorCornerRadius: 2,
      rotateAnchorOffset: 22,
      ignoreStroke: true,
      padding: 4,
    });

    // When multi-dragging via Transformer box itself, commit all transformed nodes
    transformer.on('dragend transformend', () => {
      for (const n of transformer.nodes()) {
        syncNodeTransform(n);
      }
    });

    mainLayer.add(transformer);
    stage.add(mainLayer);
    stage.add(previewLayer);

    stageRef.current = stage;
    layerRef.current = mainLayer;
    previewLayerRef.current = previewLayer;
    transformerRef.current = transformer;

    const drawPreviewItem = (item: WhiteboardItem | null) => {
      previewLayer.destroyChildren();
      if (item) {
        const node = createNodeForItem(item, false);
        if (node) previewLayer.add(node);
      }
      previewLayer.batchDraw();
    };

    const drawMarquee = (x1: number, y1: number, x2: number, y2: number) => {
      previewLayer.destroyChildren();
      previewLayer.add(
        new Konva.Rect({
          x: Math.min(x1, x2),
          y: Math.min(y1, y2),
          width: Math.abs(x2 - x1),
          height: Math.abs(y2 - y1),
          fill: 'rgba(37, 99, 235, 0.1)',
          stroke: '#2563EB',
          strokeWidth: 1 / (stage.scaleX() || 1),
          dash: [5, 4],
        }),
      );
      previewLayer.batchDraw();
    };

    stage.on('wheel', (e) => {
      e.evt.preventDefault();
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      // Zoom on pinch/Ctrl+wheel, pan otherwise for natural trackpad feel
      if (e.evt.ctrlKey || e.evt.metaKey || Math.abs(e.evt.deltaX) === 0) {
        const oldScale = stage.scaleX() || 1;
        const direction = e.evt.deltaY > 0 ? -1 : 1;
        const factor = 1.08;
        const nextScale = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, direction > 0 ? oldScale * factor : oldScale / factor),
        );
        const mousePointTo = {
          x: (pointer.x - stage.x()) / oldScale,
          y: (pointer.y - stage.y()) / oldScale,
        };
        const nextPos = {
          x: pointer.x - mousePointTo.x * nextScale,
          y: pointer.y - mousePointTo.y * nextScale,
        };
        stage.scale({ x: nextScale, y: nextScale });
        stage.position(nextPos);
        setViewport({ scale: nextScale, x: nextPos.x, y: nextPos.y });
      } else {
        const nextPos = {
          x: stage.x() - e.evt.deltaX,
          y: stage.y() - e.evt.deltaY,
        };
        stage.position(nextPos);
        setViewport({ scale: stage.scaleX() || 1, x: nextPos.x, y: nextPos.y });
      }
    });

    stage.on('pointerdown', (e) => {
      const screenPtr = stage.getPointerPosition();
      const world = getWorldPoint(stage);
      if (!screenPtr || !world) return;

      const isMiddleBtn = 'button' in e.evt && e.evt.button === 1;
      const activeTool = toolRef.current;

      // Pan mode (hand tool, spacebar-held, or middle mouse button)
      if (activeTool === 'hand' || spaceHeldRef.current || isMiddleBtn) {
        panStartRef.current = {
          ptrX: screenPtr.x,
          ptrY: screenPtr.y,
          stageX: stage.x(),
          stageY: stage.y(),
        };
        setIsPanning(true);
        return;
      }

      if (activeTool === 'eraser') {
        erasingRef.current = true;
        return;
      }

      if (activeTool === 'select') {
        // Clicked empty canvas -> start marquee multi-select box
        if (e.target === stage) {
          const shift = 'shiftKey' in e.evt && e.evt.shiftKey;
          if (!shift) setSelectedIds([]);
          marqueeStartRef.current = { x: world.x, y: world.y };
        }
        return;
      }

      if (activeTool === 'sticky' || activeTool === 'text') {
        if (e.target !== stage && activeTool === 'sticky') return;
        setPendingText({
          mode: 'create',
          kind: activeTool,
          worldX: Math.round(world.x),
          worldY: Math.round(world.y),
          value: '',
          stickyFill: STICKY_FILLS[0],
        });
        return;
      }

      const rx = Math.round(world.x);
      const ry = Math.round(world.y);
      const fillVal =
        filledRef.current &&
        (activeTool === 'rect' || activeTool === 'circle' || activeTool === 'diamond')
          ? hexToSoftFill(colorRef.current)
          : undefined;

      const base: WhiteboardItem = {
        id: makeId(),
        kind: activeTool,
        authorUid: currentUid,
        color: colorRef.current,
        strokeWidth: strokeRef.current,
        fill: fillVal,
        createdAt: Date.now(),
      };

      if (activeTool === 'pen' || activeTool === 'highlighter') {
        base.points = [rx, ry];
      } else if (activeTool === 'line' || activeTool === 'arrow') {
        base.points = [rx, ry, rx, ry];
      } else if (activeTool === 'rect' || activeTool === 'diamond') {
        base.x = rx;
        base.y = ry;
        base.width = 0;
        base.height = 0;
      } else if (activeTool === 'circle') {
        base.x = rx;
        base.y = ry;
        base.radius = 2;
      }

      drawingRef.current = base;
      drawPreviewItem(base);
    });

    stage.on('pointermove', () => {
      const screenPtr = stage.getPointerPosition();
      const world = getWorldPoint(stage);
      if (!screenPtr || !world) return;

      if (panStartRef.current) {
        const nextPos = {
          x: panStartRef.current.stageX + (screenPtr.x - panStartRef.current.ptrX),
          y: panStartRef.current.stageY + (screenPtr.y - panStartRef.current.ptrY),
        };
        stage.position(nextPos);
        setViewport({ scale: stage.scaleX() || 1, x: nextPos.x, y: nextPos.y });
        return;
      }

      // Emit world-space cursor coordinates throttled (~18 Hz)
      const now = Date.now();
      if (now - lastCursorEmitRef.current > 58) {
        lastCursorEmitRef.current = now;
        callbacksRef.current.onCursorMove(world.x, world.y, colorRef.current);
      }

      // Active marquee selection box
      if (marqueeStartRef.current) {
        drawMarquee(marqueeStartRef.current.x, marqueeStartRef.current.y, world.x, world.y);
        return;
      }

      const current = drawingRef.current;
      if (!current) return;

      const rx = Math.round(world.x);
      const ry = Math.round(world.y);

      if (current.kind === 'pen' || current.kind === 'highlighter') {
        const pts = current.points ?? [];
        const lx = pts[pts.length - 2] ?? rx;
        const ly = pts[pts.length - 1] ?? ry;
        if (Math.hypot(rx - lx, ry - ly) >= 2 && pts.length < 1190) {
          current.points = [...pts, rx, ry];
          drawPreviewItem(current);
        }
      } else if (current.kind === 'line' || current.kind === 'arrow') {
        const pts = current.points ?? [rx, ry, rx, ry];
        current.points = [pts[0], pts[1], rx, ry];
        drawPreviewItem(current);
      } else if (current.kind === 'rect' || current.kind === 'diamond') {
        current.width = rx - (current.x ?? rx);
        current.height = ry - (current.y ?? ry);
        drawPreviewItem(current);
      } else if (current.kind === 'circle') {
        current.radius = Math.round(Math.hypot(rx - (current.x ?? rx), ry - (current.y ?? ry)));
        drawPreviewItem(current);
      }
    });

    const finishPointer = (e?: Konva.KonvaEventObject<PointerEvent>) => {
      erasingRef.current = false;

      if (panStartRef.current) {
        panStartRef.current = null;
        setIsPanning(false);
        return;
      }

      if (marqueeStartRef.current) {
        const start = marqueeStartRef.current;
        marqueeStartRef.current = null;
        const end = getWorldPoint(stage) ?? start;
        previewLayer.destroyChildren();
        previewLayer.batchDraw();

        const scale = stage.scaleX() || 1;
        const box = {
          x: Math.min(start.x, end.x) * scale + stage.x(),
          y: Math.min(start.y, end.y) * scale + stage.y(),
          width: Math.abs(end.x - start.x) * scale,
          height: Math.abs(end.y - start.y) * scale,
        };
        if (box.width > 4 || box.height > 4) {
          const hitIds: string[] = [];
          for (const node of mainLayer.find('.wb-item')) {
            if (Konva.Util.haveIntersection(box, node.getClientRect())) {
              hitIds.push(node.id());
            }
          }
          const shift = Boolean(e && 'shiftKey' in e.evt && e.evt.shiftKey);
          setSelectedIds((prev) =>
            shift ? Array.from(new Set([...prev, ...hitIds])) : hitIds,
          );
        }
        return;
      }

      const current = drawingRef.current;
      if (!current) return;
      drawingRef.current = null;
      drawPreviewItem(null);

      if (current.kind === 'rect' || current.kind === 'diamond') {
        const w = current.width ?? 0;
        const h = current.height ?? 0;
        if (Math.abs(w) < 5 && Math.abs(h) < 5) return;
        if (w < 0) {
          current.x = (current.x ?? 0) + w;
          current.width = Math.abs(w);
        }
        if (h < 0) {
          current.y = (current.y ?? 0) + h;
          current.height = Math.abs(h);
        }
      } else if (current.kind === 'circle' && (current.radius ?? 0) < 5) {
        return;
      } else if (current.kind === 'line' || current.kind === 'arrow') {
        const p = current.points ?? [];
        if (Math.hypot((p[2] ?? 0) - (p[0] ?? 0), (p[3] ?? 0) - (p[1] ?? 0)) < 5) return;
      } else if (
        (current.kind === 'pen' || current.kind === 'highlighter') &&
        (current.points?.length ?? 0) < 4
      ) {
        const p = current.points ?? [0, 0];
        current.points = [p[0], p[1], p[0] + 1, p[1] + 1];
      }

      commitNewItem(current);
    };

    stage.on('pointerup pointercancel', finishPointer);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          stage.size({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      stage.destroy();
      stageRef.current = null;
      layerRef.current = null;
      previewLayerRef.current = null;
      transformerRef.current = null;
    };
  }, [commitNewItem, createNodeForItem, currentUid, syncNodeTransform]);

  // Re-render vector items when `items` or `tool` changes (preserving Transformer node)
  useEffect(() => {
    const layer = layerRef.current;
    const tr = transformerRef.current;
    if (!layer || !tr) return;

    for (const child of [...layer.getChildren()]) {
      if (child !== tr) child.destroy();
    }

    for (const item of items) {
      const node = createNodeForItem(item, true);
      if (node) layer.add(node);
    }

    tr.moveToTop();
    layer.batchDraw();
  }, [items, tool, createNodeForItem]);

  // Attach Konva.Transformer to currently selected nodes
  useEffect(() => {
    const layer = layerRef.current;
    const tr = transformerRef.current;
    if (!layer || !tr) return;

    if (tool !== 'select' || selectedIds.length === 0) {
      tr.nodes([]);
      layer.batchDraw();
      return;
    }

    const idSet = new Set(selectedIds);
    const nodes = layer.find('.wb-item').filter((n) => idSet.has(n.id()));
    tr.nodes(nodes);
    tr.moveToTop();
    layer.batchDraw();
  }, [selectedIds, items, tool]);

  const handleUndo = useCallback(() => {
    for (let i = undoStack.length - 1; i >= 0; i--) {
      const candidate = undoStack[i];
      if (itemsRef.current.some((w) => w.id === candidate.id)) {
        setUndoStack((prev) => prev.slice(0, i));
        setRedoStack((prev) => [...prev.slice(-49), candidate]);
        callbacksRef.current.onDeleteItem(candidate.id);
        return;
      }
    }
  }, [undoStack]);

  const handleRedo = useCallback(() => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-49), last]);
    callbacksRef.current.onAddItem(last);
  }, [redoStack]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    for (const id of ids) {
      callbacksRef.current.onDeleteItem(id);
    }
    setSelectedIds([]);
  }, []);

  const handleDuplicateSelected = useCallback(() => {
    const idSet = new Set(selectedIdsRef.current);
    const toClone = itemsRef.current.filter((w) => idSet.has(w.id));
    if (toClone.length === 0) return;
    const nextIds: string[] = [];
    for (const src of toClone) {
      const clone: WhiteboardItem = {
        ...src,
        id: makeId(),
        authorUid: currentUid,
        x: (src.x ?? 0) + 24,
        y: (src.y ?? 0) + 24,
        createdAt: Date.now(),
      };
      nextIds.push(clone.id);
      commitNewItem(clone);
    }
    setSelectedIds(nextIds);
  }, [commitNewItem, currentUid]);

  const handleRecolorSelected = (nextColor: string) => {
    setColor(nextColor);
    for (const id of selectedIds) {
      const existing = items.find((w) => w.id === id);
      if (!existing) continue;
      if (existing.kind === 'sticky') {
        onUpdateItem(id, { fill: nextColor });
      } else {
        onUpdateItem(id, {
          color: nextColor,
          fill: existing.fill ? hexToSoftFill(nextColor) : undefined,
        });
      }
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable),
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;

      if (e.code === 'Space' && !spaceHeldRef.current) {
        spaceHeldRef.current = true;
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const lower = e.key.toLowerCase();

      if (mod && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && lower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && lower === 'a') {
        e.preventDefault();
        setTool('select');
        setSelectedIds(itemsRef.current.map((w) => w.id));
        return;
      }
      if (mod && lower === 'd' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedIds([]);
        setPendingText(null);
        return;
      }

      if (mod || e.altKey) return;
      const matched = TOOLS.find((t) => t.shortcut.toLowerCase() === lower);
      if (matched) setTool(matched.id);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo]);

  const applyZoom = (nextScale: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextScale * 100) / 100));
    const cx = stage.width() / 2;
    const cy = stage.height() / 2;
    const oldScale = stage.scaleX() || 1;
    const worldCenter = { x: (cx - stage.x()) / oldScale, y: (cy - stage.y()) / oldScale };
    const nextPos = { x: cx - worldCenter.x * clamped, y: cy - worldCenter.y * clamped };
    stage.scale({ x: clamped, y: clamped });
    stage.position(nextPos);
    setViewport({ scale: clamped, x: nextPos.x, y: nextPos.y });
  };

  const resetView = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.scale({ x: 1, y: 1 });
    stage.position({ x: 0, y: 0 });
    setViewport({ scale: 1, x: 0, y: 0 });
  };

  const handleExportPng = () => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (!stage) return;
    const prevNodes = tr ? tr.nodes() : [];
    if (tr) tr.nodes([]);
    const dataUrl = stage.toDataURL({ pixelRatio: 2 });
    if (tr) tr.nodes(prevNodes);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `vynlo-whiteboard-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const submitPendingText = () => {
    if (!pendingText) return;
    const cleaned = pendingText.value.trim();
    if (pendingText.mode === 'edit' && pendingText.editingId) {
      if (cleaned) {
        onUpdateItem(pendingText.editingId, {
          text: cleaned.slice(0, 280),
          fill: pendingText.kind === 'sticky' ? pendingText.stickyFill : undefined,
        });
      }
    } else if (cleaned) {
      commitNewItem({
        id: makeId(),
        kind: pendingText.kind,
        authorUid: currentUid,
        color,
        strokeWidth: 2,
        x: pendingText.worldX,
        y: pendingText.worldY,
        width: pendingText.kind === 'sticky' ? 184 : undefined,
        height: pendingText.kind === 'sticky' ? 120 : undefined,
        fill: pendingText.kind === 'sticky' ? pendingText.stickyFill : undefined,
        text: cleaned.slice(0, 280),
        createdAt: Date.now(),
      });
    }
    setPendingText(null);
  };

  const cycleBackground = () => {
    setBackground((prev) => (prev === 'dots' ? 'grid' : prev === 'grid' ? 'blank' : 'dots'));
  };

  const gridSize = Math.max(12, Math.round(22 * viewport.scale));
  const bgStyle: React.CSSProperties | undefined =
    background === 'dots'
      ? {
          backgroundImage: 'radial-gradient(rgba(148,163,184,0.45) 1px, transparent 1px)',
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
        }
      : background === 'grid'
        ? {
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
            backgroundSize: `${gridSize}px ${gridSize}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          }
        : undefined;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : tool === 'hand'
      ? 'cursor-grab'
      : tool === 'select'
        ? 'cursor-default'
        : tool === 'eraser'
          ? 'cursor-pointer'
          : tool === 'text'
            ? 'cursor-text'
            : 'cursor-crosshair';

  const supportsFill = tool === 'rect' || tool === 'circle' || tool === 'diamond';

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
      {/* Horizontally scrollable, touch-friendly toolbar */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-2.5 py-2 dark:border-slate-800">
        {/* Drawing & shape tools */}
        <div className="flex shrink-0 items-center gap-0.5">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                title={`${t.label} (${t.shortcut})`}
                aria-label={t.label}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? 'bg-cobalt-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>

        <span className="h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />

        {/* Color swatches */}
        <div className="flex shrink-0 items-center gap-1">
          {SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setColor(swatch)}
              title={`Color ${swatch}`}
              aria-label={`Select color ${swatch}`}
              className={`h-5 w-5 shrink-0 rounded-full border transition-transform ${
                color === swatch
                  ? 'scale-110 border-cobalt-600 ring-2 ring-cobalt-500/40'
                  : 'border-slate-300 dark:border-slate-600'
              }`}
              style={{ backgroundColor: swatch }}
            />
          ))}
        </div>

        <span className="h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />

        {/* Stroke widths + Shape fill toggle */}
        <div className="flex shrink-0 items-center gap-0.5">
          {STROKE_WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setStrokeWidth(w)}
              title={`Stroke ${w}px`}
              aria-label={`Stroke ${w}px`}
              className={`flex h-8 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                strokeWidth === w
                  ? 'bg-slate-200 dark:bg-slate-700'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className="rounded-full bg-slate-800 dark:bg-slate-100"
                style={{ width: Math.min(13, w + 2), height: Math.min(13, w + 2) }}
              />
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShapeFilled((f) => !f)}
            title={shapeFilled ? 'Shape fill: soft tint' : 'Shape fill: outline only'}
            aria-label="Toggle shape fill"
            className={`ml-0.5 flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              shapeFilled
                ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-950/60 dark:text-cobalt-300'
                : supportsFill
                  ? 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  : 'text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800'
            }`}
          >
            <PaintBucket className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{shapeFilled ? 'Filled' : 'Outline'}</span>
          </button>
        </div>

        <span className="ml-auto h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />

        {/* History, grid, export, clear */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={cycleBackground}
            title={`Canvas background: ${background}`}
            className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden capitalize xl:inline">{background}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            title="Export whiteboard PNG"
            className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>

          {isStaff && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={items.length === 0}
              title="Clear whiteboard"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {isStaff && confirmClear && (
            <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] dark:border-rose-900 dark:bg-rose-950/50">
              <span className="font-medium text-rose-700 dark:text-rose-300">Clear?</span>
              <button
                type="button"
                onClick={() => {
                  onClearBoard();
                  setSelectedIds([]);
                  setUndoStack([]);
                  setRedoStack([]);
                  setConfirmClear(false);
                }}
                className="font-semibold text-rose-700 underline dark:text-rose-300"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-slate-600 dark:text-slate-300"
              >
                No
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Canvas stage */}
      <div
        className={`relative min-h-0 flex-1 overflow-hidden bg-slate-50 dark:bg-[#0B101D] ${cursorClass}`}
        style={bgStyle}
      >
        <div ref={containerRef} className="h-full w-full touch-none" />

        {/* Floating multi-select action bar */}
        {selectedIds.length > 0 && (
          <div className="absolute top-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
            <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
              {selectedIds.length} selected
            </span>
            <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />
            <div className="flex shrink-0 items-center gap-1">
              {SWATCHES.slice(0, 6).map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => handleRecolorSelected(sw)}
                  title="Recolor selected"
                  className="h-4 w-4 rounded-full border border-slate-300 transition-transform hover:scale-110 dark:border-slate-600"
                  style={{ backgroundColor: sw }}
                />
              ))}
            </div>
            <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />
            <button
              type="button"
              onClick={handleDuplicateSelected}
              title="Duplicate (Ctrl+D)"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Delete (Del)"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              aria-label="Clear selection"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live remote pointer cursors (tiny SVG arrow cursors + @username tag) */}
        {remoteCursors.map((c) => {
          const sx = c.x * viewport.scale + viewport.x;
          const sy = c.y * viewport.scale + viewport.y;
          const tint = c.color && c.color !== '#FFFFFF' ? c.color : '#2563EB';
          return (
            <div
              key={c.uid}
              className="pointer-events-none absolute top-0 left-0 z-10 transition-transform duration-75 ease-out will-change-transform"
              style={{ transform: `translate(${sx}px, ${sy}px)` }}
            >
              <svg
                width="16"
                height="18"
                viewBox="0 0 16 18"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="-translate-x-[1px] -translate-y-[1px] drop-shadow-[0_1px_2px_rgba(15,23,42,0.35)]"
                aria-hidden="true"
              >
                <path
                  d="M1.5 1.5L14 9.2L8.3 10.4L5.6 15.8L1.5 1.5Z"
                  fill={tint}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                className="ml-3 -mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-xs"
                style={{ backgroundColor: tint }}
              >
                @{c.username}
              </span>
            </div>
          );
        })}

        {/* Inline sticky/text create & double-click edit overlay */}
        {pendingText && (
          <div
            className="absolute z-20 w-60 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            style={{
              left: Math.min(
                Math.max(12, pendingText.worldX * viewport.scale + viewport.x),
                Math.max(12, (containerRef.current?.clientWidth ?? 360) - 252),
              ),
              top: Math.min(
                Math.max(12, pendingText.worldY * viewport.scale + viewport.y),
                Math.max(12, (containerRef.current?.clientHeight ?? 280) - 170),
              ),
            }}
          >
            <p className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {pendingText.mode === 'edit'
                ? pendingText.kind === 'sticky'
                  ? 'Edit sticky note'
                  : 'Edit text label'
                : pendingText.kind === 'sticky'
                  ? 'New sticky note'
                  : 'Add text label'}
            </p>
            {pendingText.kind === 'sticky' && (
              <div className="mb-2 flex items-center gap-1.5">
                {STICKY_FILLS.map((fill) => (
                  <button
                    key={fill}
                    type="button"
                    onClick={() => setPendingText((p) => (p ? { ...p, stickyFill: fill } : null))}
                    className={`h-4 w-4 rounded-full border ${
                      pendingText.stickyFill === fill
                        ? 'border-slate-900 ring-1 ring-slate-900'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: fill }}
                  />
                ))}
              </div>
            )}
            <textarea
              autoFocus
              rows={pendingText.kind === 'sticky' ? 3 : 2}
              maxLength={280}
              value={pendingText.value}
              onChange={(e) =>
                setPendingText((p) => (p ? { ...p, value: e.target.value } : null))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitPendingText();
                } else if (e.key === 'Escape') {
                  setPendingText(null);
                }
              }}
              placeholder={pendingText.kind === 'sticky' ? 'Write a note…' : 'Type text…'}
              className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-900 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setPendingText(null)}
                className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitPendingText}
                className="rounded-md bg-cobalt-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cobalt-700"
              >
                {pendingText.mode === 'edit' ? 'Save' : 'Place'}
              </button>
            </div>
          </div>
        )}

        {/* Bottom-right Zoom & Pan HUD */}
        <div className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white/90 p-0.5 text-[11px] shadow-xs backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => applyZoom(viewport.scale - 0.15)}
            aria-label="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Reset zoom and position"
            className="min-w-[44px] rounded-md px-1.5 py-1 font-mono font-medium text-slate-700 tabular-nums hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {Math.round(viewport.scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => applyZoom(viewport.scale + 0.15)}
            aria-label="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {(viewport.scale !== 1 || viewport.x !== 0 || viewport.y !== 0) && (
            <button
              type="button"
              onClick={resetView}
              title="Reset view"
              aria-label="Reset view"
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Subtle empty-state tip (desktop) */}
        {items.length === 0 && !pendingText && (
          <div className="pointer-events-none absolute inset-x-3 bottom-14 hidden justify-center sm:flex">
            <span className="rounded-lg border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs text-slate-500 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
              Drag with Select (V) to multi-select · Hold Space to pan · Double-click stickies or
              text to edit
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
