import type { LucideIcon } from 'lucide-react';
import { FolderOpen, LayoutDashboard, ListChecks, MessageSquare, UserCog } from 'lucide-react';

export type PortalRole = 'mentee' | 'mentor' | 'supervisor';

export interface NavItem { to: string; label: string; Icon: LucideIcon }

const NAV: Record<PortalRole, NavItem[]> = {
  mentee: [
    { to: '/mentee/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
    { to: '/mentee/challenges', label: 'Challenges', Icon: ListChecks },
    { to: '/mentee/documents', label: 'Documents', Icon: FolderOpen },
    { to: '/mentee/messages', label: 'Messages', Icon: MessageSquare },
  ],
  mentor: [
    { to: '/mentor/portal', label: 'Dashboard', Icon: LayoutDashboard },
    { to: '/mentor/challenges', label: 'Challenges', Icon: ListChecks },
    { to: '/mentor/documents', label: 'Documents', Icon: FolderOpen },
    { to: '/mentor/messages', label: 'Messages', Icon: MessageSquare },
    { to: '/mentor/edit-profile', label: 'Profile', Icon: UserCog },
  ],
  supervisor: [
    { to: '/supervisor/portal', label: 'My mentees', Icon: LayoutDashboard },
    { to: '/supervisor/documents', label: 'Documents', Icon: FolderOpen },
  ],
};

export const navFor = (role: PortalRole) => NAV[role];

export const loginPathFor = (role: PortalRole) => `/${role}/login`;
