import {
  BarChart3,
  FolderSearch,
  LayoutDashboard,
  MonitorUp,
  NotebookPen,
  PenLine,
  Newspaper,
  Search,
  Settings,
  Users,
  type LucideIcon
} from 'lucide-react'

export type NavItem = { label: string; href: string; icon: LucideIcon; exact?: boolean }
export type NavGroup = { title: string; items: NavItem[] }

/** Top-level team navigation. Five groups, nine destinations, no nesting. */
export const teamNav: NavGroup[] = [
  {
    title: 'Main',
    items: [
      { label: 'Dashboard', href: '/team', icon: LayoutDashboard, exact: true },
      { label: 'Investigations', href: '/team/investigations', icon: Search }
    ]
  },
  {
    title: 'Research',
    items: [
      { label: 'Research Repository', href: '/team/repository', icon: FolderSearch },
      { label: 'Data & Statistics', href: '/team/data', icon: BarChart3 },
      { label: 'Analysis & Notes', href: '/team/analysis', icon: NotebookPen }
    ]
  },
  { title: 'Production', items: [{ label: 'Article Studio', href: '/team/studio', icon: PenLine }, { label: 'Publishing', href: '/team/publishing', icon: Newspaper }] },
  {
    title: 'Workspace',
    items: [
      { label: 'Team', href: '/team/people', icon: Users },
      { label: 'Work Sessions', href: '/team/work-sessions', icon: MonitorUp },
      { label: 'Settings', href: '/team/settings', icon: Settings }
    ]
  }
]

/** Copy for top-level modules that are scaffolded but not built yet. */
export const sections: Record<string, { title: string; description: string; will: string[]; icon: LucideIcon }> = {
  data: {
    title: 'Data & Statistics',
    description: 'Datasets and statistical material the team works with.',
    will: ['Store and describe datasets', 'Record where numbers come from', 'Link data to investigations'],
    icon: BarChart3
  },
  analysis: {
    title: 'Analysis & Notes',
    description: 'Working analysis, questions and observations that sit outside a single investigation.',
    will: ['Capture questions and contradictions', 'Keep working notes', 'Promote notes into investigations'],
    icon: NotebookPen
  },
  studio: {
    title: 'Article Studio',
    description: 'Where findings become articles for publication.',
    will: ['Draft and edit articles', 'Link every claim to its evidence', 'Manage the publishing workflow'],
    icon: PenLine
  }
}

export const investigationTabs = [
  { slug: '', label: 'Overview' },
  { slug: 'questions', label: 'Questions' },
  { slug: 'sources', label: 'Sources' },
  { slug: 'evidence', label: 'Evidence & findings' },
  { slug: 'data', label: 'Data' },
  { slug: 'notes', label: 'Notes & analysis' },
  { slug: 'writing', label: 'Writing' },
  { slug: 'team', label: 'Team' }
]
