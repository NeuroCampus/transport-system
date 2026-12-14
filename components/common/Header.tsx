import React, { useEffect, useState, useCallback } from 'react';
import { User as UserIcon, Menu, Bell, Users } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { UserProfile } from '@/src/lib/api';
import { supabase } from '@/lib/supabase/client';
import { useRealtime } from '@/hooks/use-realtime';
import { useAuth } from '@/src/context/AuthContext';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

interface HeaderProps {
  user: UserProfile;
  unreadAlerts?: number;
  onMenuClick?: () => void;
}

const ROLE_BADGE: Record<string, string> = {
  admin: 'bg-blue-100 text-blue-800 border-blue-200',
  transport_head: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  driver: 'bg-sky-100 text-sky-800 border-sky-200',
  student: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  parent: 'bg-purple-100 text-purple-800 border-purple-200',
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'ADMIN',
  transport_head: 'TRANSPORT HEAD',
  driver: 'DRIVER',
  student: 'STUDENT',
  parent: 'PARENT',
};

export const Header: React.FC<HeaderProps> = ({ user, unreadAlerts, onMenuClick }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { switchParentStudent } = useAuth();
  const [liveCount, setLiveCount] = useState<number>(0);

  const isAdmin = user.role === 'admin' || user.role === 'transport_head';
  const isStudentOrParent = user.role === 'student' || user.role === 'parent';

  const fetchUnreadCount = useCallback(async () => {
    if (isAdmin) {
      const { count } = await supabase
        .from('alerts')
        .select('*', { count: 'exact', head: true })
        .eq('is_read', false);
      setLiveCount(count ?? 0);
      return;
    }

    const seenKey = `alerts_seen_at_${user.id}`;
    const lastSeen = localStorage.getItem(seenKey);

    let query = supabase
      .from('alerts')
      .select('*', { count: 'exact', head: true });

    if (isStudentOrParent) {
      query = query.in('type', ['geofence', 'delay', 'info']);
    }
    if (lastSeen) {
      query = query.gt('created_at', lastSeen);
    } else {
      query = query.eq('is_read', false);
    }

    const { count } = await query;
    setLiveCount(count ?? 0);
  }, [isAdmin, isStudentOrParent, user.id]);

  useEffect(() => {
    fetchUnreadCount();
  }, [fetchUnreadCount, location.pathname, location.search]);

  useRealtime({
    table: 'alerts',
    enabled: !!user,
    onData: fetchUnreadCount,
  });

  const displayCount = unreadAlerts !== undefined ? unreadAlerts : liveCount;
  const alertsPath = isAdmin ? '/admin?tab=alerts' : '/alerts';

  return (
    <header className="h-16 px-4 sm:px-6 flex items-center justify-between border-b border-slate-200/80 bg-white sticky top-0 z-30 shrink-0">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Open Sidebar Menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="hidden sm:block text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Campus Transit Portal
        </div>
      </div>

      <div className="flex items-center gap-3">
        {user.isParentReadOnly && (user.linkedStudents?.length ?? 0) > 1 && (
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-600 hidden sm:block shrink-0" />
            <Select value={user.id} onValueChange={switchParentStudent}>
              <SelectTrigger className="h-9 rounded-full border-indigo-200 bg-indigo-50/80 text-indigo-950 text-xs font-semibold px-3 min-w-[140px]">
                <SelectValue placeholder="Switch student" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl bg-white border-slate-200">
                {user.linkedStudents!.map((st) => (
                  <SelectItem key={st.id} value={st.id} className="text-xs font-medium">
                    {st.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <button
          onClick={() => navigate(alertsPath)}
          className="relative p-2 rounded-full bg-slate-50 border border-slate-200/80 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Alerts & Notifications"
          aria-label="Alerts & Notifications"
        >
          <Bell className="w-4 h-4" />
          {displayCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-rose-600 rounded-full text-[10px] flex items-center justify-center text-white font-bold">
              {displayCount > 99 ? '99+' : displayCount}
            </span>
          )}
        </button>

        <button
          onClick={() => navigate('/profile')}
          className="flex items-center gap-2 sm:gap-3 pl-2.5 sm:pl-3 pr-2 py-1.5 bg-slate-50 border border-slate-200/80 rounded-full shadow-xs hover:bg-slate-100/80 transition-colors cursor-pointer"
        >
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center text-slate-600 font-bold text-xs shrink-0">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <UserIcon className="w-4 h-4" />
            )}
          </div>
          <div className="text-left leading-tight pr-1 hidden sm:block">
            <div className="text-xs font-bold text-slate-800">{user.name}</div>
            <div className="text-[10px] text-slate-400 font-medium truncate max-w-[140px]">
              {user.email}
            </div>
          </div>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${ROLE_BADGE[user.role] || 'bg-slate-100 text-slate-800 border-slate-200'}`}>
            {ROLE_LABELS[user.role] || user.role.toUpperCase()}
          </span>
        </button>
      </div>
    </header>
  );
};
