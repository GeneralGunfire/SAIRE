import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical, Trash2 } from 'lucide-react';
import { hitTestAnnotation, renderAnnotationsToContext } from '../lib/renderAnnotations';
import type { AnnotationItem, AnnotationTool, NormalizedPoint } from '../types/session';

interface AnnotationLayerProps {
  sessionId: string;
  currentUserId: string;
  currentUserName: string;
  enabled: boolean;
  canAnnotate: boolean;
  activeTool: AnnotationTool;
  color: string;
  strokeWidth: number;
  annotations: AnnotationItem[];
  remoteStroke: AnnotationItem | null;
  onAddAnnotation: (item: AnnotationItem) => void;
  onUpdateAnnotation: (item: AnnotationItem) => void;
  onDeleteAnnotation: (id: string) => void;
  onStrokeProgress: (item: AnnotationItem | null) => void;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  sessionId,
  currentUserId,
  currentUserName,
  enabled,
  canAnnotate,
  activeTool,
  color,
  strokeWidth,
  annotations,
  remoteStroke,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onStrokeProgress,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [size, setSize] = useState({ width: 1280, height: 720 });
  const [draftItem, setDraftItem] = useState<AnnotationItem | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const dragOriginRef = useRef<{ pt: NormalizedPoint; item: AnnotationItem } | null>(null);
  const isErasingRef = useRef(false);
  const lastProgressSentRef = useRef(0);

  // Track exact rendered media container dimensions so annotations never drift on resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Redraw canvas whenever annotations, draft, remoteStroke, or dimensions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(size.width * dpr));
    canvas.height = Math.max(1, Math.round(size.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const toDraw = [...annotations];
    if (remoteStroke) toDraw.push(remoteStroke);
    if (draftItem) toDraw.push(draftItem);

    // Text boxes are rendered as interactive DOM nodes below while in AnnotationLayer
    // (and composited into Canvas 2D on Capture / Recording).
    renderAnnotationsToContext(ctx, size.width, size.height, toDraw, {
      includeTextBoxes: false,
    });
  }, [annotations, draftItem, remoteStroke, size]);

  const toNormalized = useCallback((clientX: number, clientY: number): NormalizedPoint => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  }, []);

  const eraseAtPoint = useCallback(
    (pt: NormalizedPoint) => {
      for (let i = annotations.length - 1; i >= 0; i--) {
        if (hitTestAnnotation(annotations[i], pt)) {
          onDeleteAnnotation(annotations[i].id);
          break;
        }
      }
    },
    [annotations, onDeleteAnnotation]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!enabled || !canAnnotate) return;
    if (e.button !== 0) return;

    const pt = toNormalized(e.clientX, e.clientY);

    if (activeTool === 'text') {
      const id = crypto.randomUUID();
      const textItem: AnnotationItem = {
        id,
        sessionId,
        authorId: currentUserId,
        authorName: currentUserName,
        type: 'text',
        color,
        strokeWidth,
        start: pt,
        text: '',
        createdAt: Date.now(),
      };
      onAddAnnotation(textItem);
      setEditingTextId(id);
      return;
    }

    if (activeTool === 'select') {
      // Find topmost non-text shape to drag if clicked
      for (let i = annotations.length - 1; i >= 0; i--) {
        const item = annotations[i];
        if (item.type !== 'text' && hitTestAnnotation(item, pt, 0.028)) {
          setDraggingItemId(item.id);
          dragOriginRef.current = { pt, item: structuredClone(item) };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
      setEditingTextId(null);
      return;
    }

    if (activeTool === 'eraser') {
      isErasingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      eraseAtPoint(pt);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      const item: AnnotationItem = {
        id: crypto.randomUUID(),
        sessionId,
        authorId: currentUserId,
        authorName: currentUserName,
        type: activeTool,
        color,
        strokeWidth,
        points: [pt],
        createdAt: Date.now(),
      };
      setDraftItem(item);
      onStrokeProgress(item);
    } else if (activeTool === 'arrow' || activeTool === 'circle' || activeTool === 'rect') {
      const item: AnnotationItem = {
        id: crypto.randomUUID(),
        sessionId,
        authorId: currentUserId,
        authorName: currentUserName,
        type: activeTool,
        color,
        strokeWidth,
        start: pt,
        end: pt,
        createdAt: Date.now(),
      };
      setDraftItem(item);
      onStrokeProgress(item);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!enabled || !canAnnotate) return;
    const pt = toNormalized(e.clientX, e.clientY);

    if (activeTool === 'select' && draggingItemId && dragOriginRef.current) {
      const dx = pt.x - dragOriginRef.current.pt.x;
      const dy = pt.y - dragOriginRef.current.pt.y;
      const orig = dragOriginRef.current.item;
      const moved: AnnotationItem = {
        ...orig,
        points: orig.points?.map((p) => ({
          x: Math.max(0, Math.min(1, p.x + dx)),
          y: Math.max(0, Math.min(1, p.y + dy)),
        })),
        start: orig.start
          ? {
              x: Math.max(0, Math.min(1, orig.start.x + dx)),
              y: Math.max(0, Math.min(1, orig.start.y + dy)),
            }
          : undefined,
        end: orig.end
          ? {
              x: Math.max(0, Math.min(1, orig.end.x + dx)),
              y: Math.max(0, Math.min(1, orig.end.y + dy)),
            }
          : undefined,
      };
      onUpdateAnnotation(moved);
      return;
    }

    if (activeTool === 'eraser' && isErasingRef.current) {
      eraseAtPoint(pt);
      return;
    }

    if (!draftItem) return;

    let updated: AnnotationItem;
    if (draftItem.type === 'pen' || draftItem.type === 'highlighter') {
      const pts = draftItem.points || [];
      const prev = pts[pts.length - 1];
      if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.002) {
        return;
      }
      updated = {
        ...draftItem,
        points: [...pts, pt],
      };
    } else {
      updated = {
        ...draftItem,
        end: pt,
      };
    }
    setDraftItem(updated);

    const now = Date.now();
    if (now - lastProgressSentRef.current > 40) {
      lastProgressSentRef.current = now;
      onStrokeProgress(updated);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingItemId) {
      setDraggingItemId(null);
      dragOriginRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!draftItem) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const finished = draftItem;
    setDraftItem(null);
    onStrokeProgress(null);

    if (
      (finished.type === 'arrow' || finished.type === 'circle' || finished.type === 'rect') &&
      finished.start &&
      finished.end &&
      Math.hypot(finished.end.x - finished.start.x, finished.end.y - finished.start.y) < 0.008
    ) {
      return;
    }

    onAddAnnotation(finished);
  };

  // Dragging text box via handle
  const handleTextDragStart = (e: React.PointerEvent, item: AnnotationItem) => {
    if (!enabled || !canAnnotate) return;
    e.stopPropagation();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startNormX = item.start?.x ?? 0.1;
    const startNormY = item.start?.y ?? 0.1;

    const onMove = (moveEvt: PointerEvent) => {
      const dx = (moveEvt.clientX - startClientX) / Math.max(1, size.width);
      const dy = (moveEvt.clientY - startClientY) / Math.max(1, size.height);
      onUpdateAnnotation({
        ...item,
        start: {
          x: Math.max(0.01, Math.min(0.88, startNormX + dx)),
          y: Math.max(0.01, Math.min(0.92, startNormY + dy)),
        },
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const textItems = annotations.filter((a) => a.type === 'text' && a.start);
  const cursorClass = !enabled || !canAnnotate
    ? 'pointer-events-none'
    : activeTool === 'select'
    ? 'cursor-default'
    : activeTool === 'text'
    ? 'cursor-text'
    : activeTool === 'eraser'
    ? 'cursor-cell'
    : 'cursor-crosshair';

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 w-full h-full touch-none ${cursorClass}`}
      />

      {/* Interactive Text Boxes layer */}
      {textItems.map((item) => {
        const isEditing = editingTextId === item.id;
        const leftPct = (item.start!.x * 100).toFixed(3);
        const topPct = (item.start!.y * 100).toFixed(3);

        return (
          <div
            key={item.id}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              borderColor: item.color,
            }}
            className={`absolute z-10 min-w-[140px] max-w-[320px] bg-white/95 border-2 rounded-lg shadow-sm ${
              enabled && canAnnotate ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {enabled && canAnnotate && (
              <div className="flex items-center justify-between px-1.5 py-0.5 bg-slate-50 border-b border-slate-200 rounded-t-md">
                <button
                  type="button"
                  onPointerDown={(e) => handleTextDragStart(e, item)}
                  className="p-0.5 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing"
                  title="Drag text box"
                  aria-label="Drag text box"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] text-slate-400 font-medium truncate px-1">
                  {item.authorName}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteAnnotation(item.id)}
                  className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  title="Delete text box"
                  aria-label="Delete text box"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}

            {isEditing && enabled && canAnnotate ? (
              <textarea
                value={item.text || ''}
                onChange={(e) =>
                  onUpdateAnnotation({
                    ...item,
                    text: e.target.value,
                  })
                }
                onBlur={() => {
                  setEditingTextId(null);
                  if (!item.text || !item.text.trim()) {
                    onDeleteAnnotation(item.id);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingTextId(null);
                  }
                }}
                placeholder="Type annotation..."
                autoFocus
                rows={2}
                style={{ color: item.color }}
                className="w-full px-2.5 py-1.5 text-sm font-semibold bg-transparent focus:outline-none resize-none"
              />
            ) : (
              <div
                onClick={() => {
                  if (enabled && canAnnotate) setEditingTextId(item.id);
                }}
                style={{ color: item.color }}
                className="px-2.5 py-1.5 text-sm font-semibold whitespace-pre-wrap break-words cursor-text min-h-[28px]"
              >
                {item.text || 'Empty note'}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
