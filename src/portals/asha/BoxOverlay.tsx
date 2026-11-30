// Form photo with bounding boxes drawn over it in image-pixel
// coordinates. In draw mode, drag to place a box for `drawLabel`.

import { useRef, useState, type PointerEvent } from 'react';
import { manualBox } from '../../lock/detector';
import { BOX_LABELS, type BoxLabel, type DetectedBox } from '../../lock/types';

interface Props {
  dataUrl: string;
  width: number;
  height: number;
  boxes: DetectedBox[];
  drawLabel?: BoxLabel | null;
  onDraw?: (box: DetectedBox) => void;
  className?: string;
  showLabels?: boolean;
}

const colour = (l: BoxLabel) => BOX_LABELS.find((b) => b.id === l)!.colour;
const short = (l: BoxLabel) => BOX_LABELS.find((b) => b.id === l)!.short;

export function BoxOverlay({ dataUrl, width, height, boxes, drawLabel, onDraw, className, showLabels = true }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drawing = drawLabel != null && onDraw != null;

  const toImage = (e: PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };

  const fontSize = Math.max(14, Math.round(width / 45));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className={`h-auto w-full touch-none select-none ${drawing ? 'cursor-crosshair' : ''} ${className ?? ''}`}
      role="img"
      aria-label={`Form photo with ${boxes.length} detected regions`}
      onPointerDown={(e) => {
        if (!drawing) return;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        const p = toImage(e);
        setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = toImage(e);
        setDrag({ ...drag, x1: p.x, y1: p.y });
      }}
      onPointerUp={() => {
        if (!drag || !drawLabel || !onDraw) return;
        const box = manualBox(drawLabel, drag.x0, drag.y0, drag.x1, drag.y1, width, height);
        setDrag(null);
        if (box.bbox[2] >= 10 && box.bbox[3] >= 10) onDraw(box);
      }}
    >
      <image href={dataUrl} x={0} y={0} width={width} height={height} />
      {boxes.map((b) => {
        const [x, y, w, h] = b.bbox;
        const c = colour(b.label);
        return (
          <g key={b.label}>
            <rect x={x} y={y} width={w} height={h} fill={c} fillOpacity={0.08} stroke={c} strokeWidth={Math.max(3, width / 300)} />
            {showLabels && (
              <>
                <rect x={x} y={Math.max(0, y - fontSize - 8)} width={Math.min(width - x, fontSize * 0.6 * (short(b.label).length + 7))} height={fontSize + 8} fill={c} />
                <text x={x + 6} y={Math.max(fontSize, y - 8)} fill="#fff" fontSize={fontSize} fontFamily="sans-serif" fontWeight="bold">
                  {short(b.label)} · {b.confidence.toFixed(2)}
                </text>
              </>
            )}
          </g>
        );
      })}
      {drag && drawLabel && (
        <rect
          x={Math.min(drag.x0, drag.x1)}
          y={Math.min(drag.y0, drag.y1)}
          width={Math.abs(drag.x1 - drag.x0)}
          height={Math.abs(drag.y1 - drag.y0)}
          fill="none"
          stroke={colour(drawLabel)}
          strokeWidth={4}
          strokeDasharray="12 8"
        />
      )}
    </svg>
  );
}
