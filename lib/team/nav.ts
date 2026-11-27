import {
  BarChart3,
  BookOpenText,
  FolderSearch,
  LayoutDashboard,
  NotebookPen,
  PenLine,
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
  { title: 'Production', items: [{ label: 'Article Studio', href: '/team/studio', icon: PenLine }] },
  {
    title: 'Workspace',
    items: [
      { label: 'Team & Collaboration', href: '/team/collaboration', icon: Users },
      { label: 'Settings', href: '/team/settings', icon: Settings }
    ]
  }
]

/** Copy for top-level modules that are scaffolded but not built yet. */
export const sections: Record<string, { title: string; description: string; will: string[]; icon: LucideIcon }> = {
  repository: {
    title: 'Research Repository',
    description: 'A shared library of everything the team has gathered, across all investigations.',
    will: ['Search sources and documents across projects', 'See where each item is used', 'Track provenance and reliability'],
    icon: FolderSearch
  },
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
  },
  collaboration: {
    title: 'Team & Collaboration',
    description: 'The team, and the live sessions it runs together.',
    will: ['See team members and their investigations', 'Start and join collaboration sessions', 'Review past sessions'],
    icon: BookOpenText
  }
}

/** The modules inside one investigation. */
export const investigationModules: Record<string, { title: string; description: string; will: string[] }> = {
  sources: {
    title: 'Sources',
    description: 'Source material collected for this investigation.',
    will: ['Add documents, links and records', 'Note who or what each source is', 'Assess reliability']
  },
  evidence: {
    title: 'Evidence',
    description: 'Findings and the evidence that supports them.',
    will: ['Record findings against sources', 'Extract key information', 'Show how strongly each claim is supported']
  },
  data: {
    title: 'Data',
    description: 'Datasets and statistics for this investigation.',
    will: ['Attach datasets', 'Document methods and limits', 'Keep analysis alongside the data']
  },
  notes: {
    title: 'Notes',
    description: 'Working notes, questions, observations and contradictions.',
    will: ['Write and organise notes', 'Flag open questions and contradictions', 'Link notes to sources and evidence']
  },
  writing: {
    title: 'Writing',
    description: 'Project-linked writing and article development.',
    will: ['Draft from the investigation’s evidence', 'Keep drafts tied to this project', 'Hand off to the Article Studio']
  },
  collaborate: {
    title: 'Collaborate',
    description: 'Collaboration sessions and screen sharing for this investigation.',
    will: []
  }
}

export const investigationTabs = [
  { slug: '', label: 'Overview' },
  { slug: 'sources', label: 'Sources' },
  { slug: 'evidence', label: 'Evidence' },
  { slug: 'data', label: 'Data' },
  { slug: 'notes', label: 'Notes' },
  { slug: 'writing', label: 'Writing' },
  { slug: 'collaborate', label: 'Collaborate' }
]
