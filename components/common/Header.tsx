import React from 'react';
import { User as UserIcon, Menu, Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { UserProfile } from '@/src/lib/api';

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

export const Header: React.FC<HeaderProps> = ({ user, unreadAlerts = 0, onMenuClick }) => {
  const navigate = useNavigate();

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
        {unreadAlerts > 0 && (
          <button
            onClick={() => navigate('/admin?tab=alerts')}
            className="relative p-2 rounded-full bg-slate-50 border border-slate-200/80 text-slate-600 hover:bg-slate-100 transition-colors"
            title="Unread alerts"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-rose-600 rounded-full text-[9px] flex items-center justify-center text-white font-bold">
              {unreadAlerts > 9 ? '9+' : unreadAlerts}
            </span>
          </button>
        )}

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
