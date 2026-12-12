import { useQuery } from '@tanstack/react-query';
import axiosClient from '../api/axiosClient';

export interface ClanInfo {
  id: number;
  name: string;
  description?: string | null;
  invite_code?: string | null;
  require_approval: boolean;
  is_demo: boolean;
}

export interface CurrentUser {
  id: number;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  role: 'ADMIN' | 'EDITOR' | 'MEMBER';
  clan: number | null;
  clan_info: ClanInfo | null;
  membership_status: 'APPROVED' | 'PENDING' | 'REJECTED';
  join_note?: string | null;
  linked_member: number | null;
  managed_branch: number | null;
}

export const ROLE_LABELS: Record<CurrentUser['role'], string> = {
  ADMIN: 'Quản trị',
  EDITOR: 'Trưởng chi',
  MEMBER: 'Thành viên',
};

export function useCurrentUser(enabled = true) {
  const hasToken = Boolean(localStorage.getItem('access_token'));

  return useQuery<CurrentUser>({
    queryKey: ['current-user'],
    enabled: enabled && hasToken,
    retry: false,
    queryFn: async () => {
      const res = await axiosClient.get('/auth/me/');
      return res.data;
    },
  });
}