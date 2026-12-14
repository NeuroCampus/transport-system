import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Bus, Bell, Users, Navigation, QrCode,
  User, LogOut, X, MapPin, Clock, UserCog
} from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { signOutUser, type UserProfile } from '@/src/lib/api';

interface SidebarProps {
  user: UserProfile;
  unreadAlerts?: number;
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ user, unreadAlerts = 0, isOpen = false, onClose }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const navByRole: Record<string, { path: string; name: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[]> = {
    admin: [
      { path: '/admin?tab=overview', name: 'Overview', icon: LayoutDashboard },
      { path: '/admin?tab=fleet', name: 'Fleet & Buses', icon: Bus },
      { path: '/admin?tab=routes', name: 'Routes & Stops', icon: MapPin },
      { path: '/admin?tab=users', name: 'Users & Drivers', icon: UserCog },
      { path: '/admin?tab=alerts', name: 'Alerts & SOS', icon: Bell, badge: unreadAlerts },
      { path: '/admin?tab=trips', name: 'Trip History', icon: Clock },
      { path: '/profile', name: 'Account & Security', icon: User },
    ],
    transport_head: [
      { path: '/admin?tab=overview', name: 'Overview', icon: LayoutDashboard },
      { path: '/admin?tab=fleet', name: 'Fleet & Buses', icon: Bus },
      { path: '/admin?tab=routes', name: 'Routes & Stops', icon: MapPin },
      { path: '/admin?tab=users', name: 'Users & Drivers', icon: UserCog },
      { path: '/admin?tab=alerts', name: 'Alerts & SOS', icon: Bell, badge: unreadAlerts },
      { path: '/admin?tab=trips', name: 'Trip History', icon: Clock },
      { path: '/profile', name: 'Account & Security', icon: User },
    ],
    driver: [
      { path: '/driver', name: 'Driver Console', icon: Navigation },
      { path: '/driver/history', name: 'Trip History', icon: Clock },
      { path: '/alerts', name: 'Alerts & Notifications', icon: Bell, badge: unreadAlerts },
      { path: '/profile', name: 'Account & Security', icon: User },
    ],
    student: [
      { path: '/student', name: 'Bus Tracker & QR', icon: QrCode },
      { path: '/alerts', name: 'Alerts & Notifications', icon: Bell, badge: unreadAlerts },
      { path: '/profile', name: 'Account & Parent Link', icon: User },
    ],
    parent: [
      { path: '/parent', name: 'Student Transit', icon: MapPin },
      { path: '/alerts', name: 'Alerts & Notifications', icon: Bell, badge: unreadAlerts },
      { path: '/profile', name: 'Account & Security', icon: User },
    ],
  };

  const navItems = navByRole[user.role] ?? navByRole.student;

  const isItemActive = (itemPath: string) => {
    const [base, query] = itemPath.split('?');
    if (location.pathname !== base) return false;
    if (!query) return true;
    const currentTab = new URLSearchParams(location.search).get('tab') || 'overview';
    const itemTab = new URLSearchParams(query).get('tab');
    return currentTab === itemTab;
  };

  const handleLogout = async () => {
    await signOutUser();
    setShowLogoutModal(false);
    navigate('/');
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[272px] bg-white border-r border-slate-200/80 flex flex-col transition-transform duration-200 ease-in-out shrink-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#0B1437] flex items-center justify-center shadow-xs">
              <Bus className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-tight">Where Is My Bus</div>
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Smart Transit</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Main Menu
          </div>
          {navItems.map((item) => {
            const active = isItemActive(item.path);
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#0D3833] text-white shadow-sm'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                    active ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'
                  }`}>
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        {/* Sign Out */}
        <div className="p-4 border-t border-slate-200/80 shrink-0">
          <button
            onClick={() => setShowLogoutModal(true)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full text-sm font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <AlertDialog open={showLogoutModal} onOpenChange={setShowLogoutModal}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900">Sign out of your account?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-500">
              You will need to sign in again to access your transit dashboard.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleLogout}
              className="rounded-full bg-[#0B1437] text-white hover:bg-[#111f54]"
            >
              Sign Out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
