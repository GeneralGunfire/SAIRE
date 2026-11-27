import React, { useState } from 'react';
import {
  MousePointer,
  Pen,
  Highlighter,
  ArrowUpRight,
  Circle,
  Square,
  Type,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Camera,
  X,
} from 'lucide-react';
import { ANNOTATION_COLORS, STROKE_WEIGHTS } from '../lib/renderAnnotations';
import type { AnnotationTool } from '../types/session';

interface AnnotationToolbarProps {
  activeTool: AnnotationTool;
  color: string;
  strokeWidth: number;
  canUndo: boolean;
  canRedo: boolean;
  annotationCount: number;
  onSelectTool: (tool: AnnotationTool) => void;
  onSelectColor: (hex: string) => void;
  onSelectStrokeWidth: (val: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearAll: () => void;
  onCapture: () => void;
  onExit: () => void;
}

const TOOL_ITEMS: Array<{ id: AnnotationTool; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'select', label: 'Cursor / Select', icon: MousePointer },
  { id: 'pen', label: 'Pen', icon: Pen },
  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'text', label: 'Text Box', icon: Type },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
];

export const AnnotationToolbar: React.FC<AnnotationToolbarProps> = ({
  activeTool,
  color,
  strokeWidth,
  canUndo,
  canRedo,
  annotationCount,
  onSelectTool,
  onSelectColor,
  onSelectStrokeWidth,
  onUndo,
  onRedo,
  onClearAll,
  onCapture,
  onExit,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="relative flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-md">
      {/* Drawing tools 1..8 */}
      <div className="flex items-center gap-0.5 pr-2 border-r border-slate-200">
        {TOOL_ITEMS.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={isActive}
              onClick={() => onSelectTool(tool.id)}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Color palette */}
      <div className="flex items-center gap-1.5 px-1.5 pr-2.5 border-r border-slate-200" role="group" aria-label="Annotation color">
        {ANNOTATION_COLORS.map((c) => {
          const selected = color === c.hex;
          return (
            <button
              key={c.hex}
              type="button"
              title={c.name}
              aria-label={`Color ${c.name}`}
              onClick={() => onSelectColor(c.hex)}
              className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                selected ? 'ring-2 ring-offset-2 ring-blue-600 scale-110' : 'hover:scale-105'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          );
        })}
      </div>

      {/* Thickness presets */}
      <div className="flex items-center gap-1 pr-2 border-r border-slate-200" role="group" aria-label="Stroke thickness">
        {STROKE_WEIGHTS.map((w, idx) => {
          const selected = Math.abs(strokeWidth - w.value) < 0.0005;
          const dotSize = idx === 0 ? 4 : idx === 1 ? 7 : 10;
          return (
            <button
              key={w.label}
              type="button"
              title={`${w.label} stroke`}
              aria-label={`${w.label} stroke`}
              onClick={() => onSelectStrokeWidth(w.value)}
              className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                selected ? 'bg-slate-200' : 'hover:bg-slate-100'
              }`}
            >
              <span
                className="rounded-full bg-slate-800 block"
                style={{ width: dotSize, height: dotSize }}
              />
            </button>
          );
        })}
      </div>

      {/* Undo / Redo / Clear / Capture / Exit */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          disabled={!canUndo}
          onClick={onUndo}
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          disabled={!canRedo}
          onClick={onRedo}
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            title="Clear all annotations"
            aria-label="Clear all annotations"
            disabled={annotationCount === 0}
            onClick={() => setConfirmClear(true)}
            className="p-2 rounded-lg text-slate-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          {confirmClear && (
            <div className="absolute bottom-full mb-2 right-0 w-60 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-50">
              <p className="text-xs font-medium text-slate-800 mb-2">
                Clear all current annotations for both participants?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          title="Capture Screenshot"
          aria-label="Capture Screenshot"
          onClick={onCapture}
          className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Capture</span>
        </button>

        <button
          type="button"
          title="Exit annotation mode (Esc)"
          aria-label="Exit annotation mode"
          onClick={onExit}
          className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
};
