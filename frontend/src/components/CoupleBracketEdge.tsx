import { BaseEdge, type EdgeProps } from '@xyflow/react';

/**
 * Vẽ một nửa khung chữ U nông nối từ đáy Cha hoặc đáy Mẹ xuống điểm neo `coupleAnchor`
 * nằm tại trung điểm phía dưới cặp vợ chồng.
 */
export default function CoupleBracketEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
}: EdgeProps) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const radius = Math.min(6, Math.abs(dx) / 2, Math.abs(dy) / 2);

  let edgePath: string;
  if (radius > 1 && dy > 0) {
    const dirX = dx >= 0 ? 1 : -1;
    edgePath = [
      `M ${sourceX} ${sourceY}`,
      `L ${sourceX} ${targetY - radius}`,
      `Q ${sourceX} ${targetY} ${sourceX + dirX * radius} ${targetY}`,
      `L ${targetX} ${targetY}`,
    ].join(' ');
  } else {
    edgePath = `M ${sourceX} ${sourceY} L ${sourceX} ${targetY} L ${targetX} ${targetY}`;
  }

  return (
    <BaseEdge
      id={id}
      path={edgePath}
      style={{
        stroke: '#BE123C',
        strokeWidth: 2,
        ...style,
      }}
    />
  );
}