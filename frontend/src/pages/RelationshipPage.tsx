import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Users, Sparkles, AlertCircle, GitFork } from 'lucide-react';
import axiosClient from '../api/axiosClient';

interface MemberOption {
  id: number;
  full_name: string;
  generation: number;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
}

interface RelationshipResponse {
  person_a_id?: number;
  person_b_id?: number;
  person_a: string;
  person_b: string;
  lca_logic: {
    person_a_calls_b: string;
    person_b_calls_a: string;
    message: string;
    lca_id?: number | null;
    lca_name?: string | null;
    path_node_ids?: number[];
    path_edge_pairs?: Array<[number, number]>;
  };
}

export default function RelationshipPage() {
  const navigate = useNavigate();
  const [personA, setPersonA] = useState<string>('');
  const [personB, setPersonB] = useState<string>('');
  const [submittedPair, setSubmittedPair] = useState<{ a: string; b: string } | null>(null);

  const { data: members = [], isLoading: isLoadingMembers } = useQuery<MemberOption[]>({
    queryKey: ['members-options'],
    queryFn: async () => {
      const res = await axiosClient.get('/members/');
      return Array.isArray(res.data) ? res.data : res.data?.results || [];
    },
  });

  const {
    data: result,
    isLoading: isCalculating,
    isError,
  } = useQuery<RelationshipResponse>({
    queryKey: ['member-relationship', submittedPair?.a, submittedPair?.b],
    enabled: Boolean(submittedPair?.a && submittedPair?.b),
    queryFn: async () => {
      const res = await axiosClient.get('/members/relationship/', {
        params: {
          person_a: submittedPair?.a,
          person_b: submittedPair?.b,
        },
      });
      return res.data;
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personA || !personB) return;
    setSubmittedPair({ a: personA, b: personB });
  };

  const handleSwap = () => {
    setPersonA(personB);
    setPersonB(personA);
    if (personA && personB) {
      setSubmittedPair({ a: personB, b: personA });
    }
  };

  const handleViewOnTree = () => {
    if (!submittedPair) return;
    navigate(
      `/tree?compare_a=${encodeURIComponent(submittedPair.a)}&compare_b=${encodeURIComponent(
        submittedPair.b
      )}`
    );
  };

  const pathLength = result?.lca_logic.path_node_ids?.length || 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Tiêu đề trang */}
      <div className="bg-white p-5 rounded-xl shadow-sm border border-gold/50 flex items-center gap-3">
        <div className="p-2.5 bg-crimson/10 rounded-lg border border-gold/40">
          <Users className="w-6 h-6 text-crimson" />
        </div>
        <div>
          <h2 className="text-2xl font-serif font-bold text-wood">
            Tra Cứu Quan Hệ &amp; Xưng Hô
          </h2>
          <p className="text-sm text-stone-500 italic">
            Tìm Tổ tiên chung gần nhất (LCA), xác định vai vế và xem trực tiếp đường nối trên Phả Đồ
          </p>
        </div>
      </div>

      {/* Form chọn 2 thành viên */}
      <form
        onSubmit={handleSubmit}
        className="bg-white p-6 rounded-xl shadow-sm border-2 border-gold/60 space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-wood mb-1.5">
              Chọn Thành viên A
            </label>
            <select
              value={personA}
              onChange={(e) => setPersonA(e.target.value)}
              disabled={isLoadingMembers}
              className="w-full px-3 py-2.5 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
            >
              <option value="">-- Chọn người thứ nhất --</option>
              {members.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.full_name} (Đời {m.generation})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            title="Đảo chiều A và B"
            className="mx-auto p-2.5 rounded-full border border-gold bg-parchment text-crimson hover:bg-amber-50 transition-colors"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div>
            <label className="block text-xs font-semibold text-wood mb-1.5">
              Chọn Thành viên B
            </label>
            <select
              value={personB}
              onChange={(e) => setPersonB(e.target.value)}
              disabled={isLoadingMembers}
              className="w-full px-3 py-2.5 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
            >
              <option value="">-- Chọn người thứ hai --</option>
              {members.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.full_name} (Đời {m.generation})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-center pt-1">
          <button
            type="submit"
            disabled={!personA || !personB || isCalculating}
            className="inline-flex items-center gap-2 bg-crimson hover:bg-crimson/90 text-white px-6 py-2.5 rounded-lg text-sm font-semibold shadow transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-gold" />
            <span>{isCalculating ? 'Đang tính toán vai vế...' : 'Tra cứu xưng hô'}</span>
          </button>
        </div>
      </form>

      {/* Kết quả */}
      {isError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>Không thể tra cứu quan hệ. Vui lòng kiểm tra kết nối Backend API.</span>
        </div>
      )}

      {result && !isCalculating && (
        <div className="bg-white rounded-xl border-2 border-gold shadow-md overflow-hidden">
          <div className="bg-crimson text-parchment px-5 py-3 border-b-2 border-gold flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-serif font-bold text-base">Kết Quả Phân Tích Vai Vế</h3>
            {result.lca_logic.lca_name && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/15 border border-gold/60 text-gold font-medium">
                Tổ tiên chung (LCA): {result.lca_logic.lca_name}
              </span>
            )}
          </div>

          <div className="p-6 space-y-5">
            <p className="text-center font-serif text-lg text-wood font-semibold bg-parchment py-3 px-4 rounded-lg border border-gold/40">
              {result.lca_logic.message}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-parchment border border-gold/50 text-center">
                <p className="text-xs text-stone-500 mb-1">
                  <span className="font-semibold text-stone-800">{result.person_a}</span> gọi{' '}
                  <span className="font-semibold text-stone-800">{result.person_b}</span> là:
                </p>
                <p className="text-2xl font-serif font-bold text-crimson mt-1">
                  {result.lca_logic.person_a_calls_b}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-parchment border border-gold/50 text-center">
                <p className="text-xs text-stone-500 mb-1">
                  <span className="font-semibold text-stone-800">{result.person_b}</span> gọi{' '}
                  <span className="font-semibold text-stone-800">{result.person_a}</span> là:
                </p>
                <p className="text-2xl font-serif font-bold text-wood mt-1">
                  {result.lca_logic.person_b_calls_a}
                </p>
              </div>
            </div>

            {/* Nút Xem trực tiếp đường nối trên Phả Đồ (Task 6.3) */}
            {pathLength > 0 && submittedPair && (
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-stone-100">
                <p className="text-xs text-stone-500">
                  Tìm thấy tuyến kết nối qua <strong className="text-wood">{pathLength}</strong>{' '}
                  thành viên trên phả hệ.
                </p>
                <button
                  type="button"
                  onClick={handleViewOnTree}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-wood hover:bg-wood/90 text-parchment px-5 py-2.5 rounded-lg text-sm font-semibold shadow-sm border border-gold transition-colors"
                >
                  <GitFork className="w-4 h-4 text-gold" />
                  <span>Xem đường nối trên Phả Đồ</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}