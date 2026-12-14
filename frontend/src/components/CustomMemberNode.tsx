import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { User } from 'lucide-react';
import type { FamilyMemberNode } from '../utils/treeLayout';

function CustomMemberNode({ data, selected }: NodeProps<FamilyMemberNode>) {
  const variant = data.variant || 'horizontal';
  const isHighlighted = Boolean(data.isHighlighted);
  const isAncestorSpine = Boolean(data.isAncestorSpine);
  const isRootFocus = Boolean(data.isRootFocus);

  const statusText = data.is_alive
    ? 'Còn sống'
    : data.birth_year || data.death_year
      ? `${data.birth_year || '?'} - ${data.death_year || '?'}`
      : 'Đã mất';

  const cardStyle = isHighlighted
    ? 'bg-amber-50 border-crimson ring-4 ring-gold shadow-lg scale-[1.03]'
    : isRootFocus
      ? 'bg-amber-50/90 border-crimson ring-2 ring-gold/80 shadow-md'
      : isAncestorSpine
        ? 'bg-parchment/90 border-stone-400 border-dashed opacity-75 hover:opacity-100'
        : selected
          ? 'bg-white border-crimson ring-2 ring-gold/70'
          : 'bg-white border-gold/80 hover:border-crimson';

  const genderDotClass =
    data.gender === 'MALE'
      ? 'bg-sky-600'
      : data.gender === 'FEMALE'
        ? 'bg-rose-600'
        : 'bg-stone-500';

  // BIẾN THỂ 1: THẺ DỌC THU GỌN (64px x 148px — ẩn ảnh đại diện cho các đời dưới / cây lớn)
  if (variant === 'vertical') {
    return (
      <div
        title={`${data.full_name} (Đời ${data.generation} • ${statusText})`}
        className={`w-[64px] h-[148px] rounded-xl px-1.5 py-2 shadow-sm border-2 transition-all flex flex-col items-center justify-between text-center ${cardStyle}`}
      >
        <Handle
          type="target"
          position={Position.Top}
          id="top"
          className="!w-2 !h-2 !bg-wood !border-white"
        />
        <Handle
          type="source"
          position={Position.Right}
          id="right"
          className="!w-1.5 !h-1.5 !opacity-0"
        />
        <Handle
          type="target"
          position={Position.Left}
          id="left"
          className="!w-1.5 !h-1.5 !opacity-0"
        />

        {/* Dải đầu thẻ: chấm giới tính + trạng thái còn sống/đã mất */}
        <div className="flex items-center justify-center gap-1 shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${genderDotClass}`}
            title={data.gender === 'MALE' ? 'Nam' : data.gender === 'FEMALE' ? 'Nữ' : 'Khác'}
          />
          <span
            className={`w-2 h-2 rounded-full ${
              data.is_alive ? 'bg-emerald-500' : 'bg-stone-400'
            }`}
            title={data.is_alive ? 'Còn sống' : 'Đã mất'}
          />
        </div>

        {/* Họ tên xếp gọn nhiều dòng trong khung dọc */}
        <p className="font-serif font-bold text-[11px] leading-[1.2] text-stone-900 break-words line-clamp-5 w-full overflow-hidden">
          {data.full_name}
        </p>

        {/* Nhãn đời gọn ở chân thẻ */}
        <span
          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
            isRootFocus
              ? 'bg-crimson text-white'
              : 'bg-parchment text-wood border border-gold/50'
          }`}
        >
          Đ{data.generation}
        </span>

        <Handle
          type="source"
          position={Position.Bottom}
          id="bottom"
          className="!w-2 !h-2 !bg-wood !border-white"
        />
      </div>
    );
  }

  // BIẾN THỂ 2: THẺ NGANG ĐẦY ĐỦ (220px x 96px — có ảnh đại diện tròn cho các cụ đời trên / cây nhỏ)
  return (
    <div
      className={`w-[220px] min-h-[96px] rounded-xl px-3 py-2.5 shadow-md border-2 transition-all flex items-center ${cardStyle}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!w-2 !h-2 !bg-wood !border-white"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-1.5 !h-1.5 !opacity-0"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-1.5 !h-1.5 !opacity-0"
      />

      <div className="flex items-center gap-3 w-full">
        <div className="w-12 h-12 rounded-full shrink-0 overflow-hidden border-2 border-gold bg-parchment flex items-center justify-center text-wood">
          {data.avatar_url ? (
            <img
              src={data.avatar_url}
              alt={data.full_name}
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-6 h-6 text-crimson/80" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 flex-wrap mb-0.5">
            {isAncestorSpine && (
              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-200 text-stone-700">
                Trục tổ tiên
              </span>
            )}
            {isRootFocus && (
              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-crimson text-white">
                Gốc đang xem
              </span>
            )}
            {!isAncestorSpine && data.branch_name && (
              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-amber-50 text-wood border-gold/50 truncate max-w-full">
                {data.branch_name}
              </span>
            )}
          </div>

          <p className="font-serif font-bold text-sm text-stone-900 truncate leading-snug">
            {data.full_name}
          </p>

          <p className="text-[11px] text-stone-500 mt-0.5 truncate">
            Đời {data.generation} • {statusText}
          </p>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!w-2 !h-2 !bg-wood !border-white"
      />
    </div>
  );
}

export default memo(CustomMemberNode);