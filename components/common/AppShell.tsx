import React, { useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import type { UserProfile } from '@/src/lib/api';

interface AppShellProps {
  user: UserProfile;
  unreadAlerts?: number;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ user, unreadAlerts = 0, children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="h-screen flex bg-[#f0f4f8] text-slate-900 overflow-hidden">
      <Sidebar
        user={user}
        unreadAlerts={unreadAlerts}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          user={user}
          unreadAlerts={unreadAlerts}
          onMenuClick={() => setSidebarOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
