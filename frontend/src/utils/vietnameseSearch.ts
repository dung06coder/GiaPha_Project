/**
 * Chuẩn hóa chuỗi tiếng Việt về dạng chữ thường không dấu để tìm kiếm linh hoạt.
 * VD: "Nguyễn Văn Tổ (Đời 1)" -> "nguyen van to (doi 1)"
 */
export function normalizeVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

/**
 * Kiểm tra từ khóa tìm kiếm có khớp với bất kỳ trường văn bản nào không
 * (hỗ trợ cả có dấu, không dấu và tách nhiều từ rời).
 */
export function matchesVietnameseQuery(
  query: string,
  ...targets: Array<string | null | undefined>
): boolean {
  const normalizedQuery = normalizeVietnamese(query);
  if (!normalizedQuery) return false;

  const combinedTarget = targets
    .filter((item): item is string => Boolean(item && item.trim()))
    .map((item) => normalizeVietnamese(item))
    .join(' ');

  if (!combinedTarget) return false;

  if (combinedTarget.includes(normalizedQuery)) {
    return true;
  }

  // Hỗ trợ gõ rời từng từ (VD: "nguyen to" khớp "Nguyễn Văn Tổ")
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  return tokens.every((token) => combinedTarget.includes(token));
}