import { useMe } from '@/lib/auth/auth'

export type TeamRole = 'admin' | 'editor' | 'researcher' | 'viewer'

export const ROLES: { value: TeamRole; label: string; can: string }[] = [
  { value: 'admin', label: 'Administrator', can: 'Everything an editor can do, plus add and manage team accounts, change roles and manage workspace settings.' },
  { value: 'editor', label: 'Editor', can: 'Everything a researcher can do, plus approve and publish articles.' },
  { value: 'researcher', label: 'Researcher', can: 'Create and edit investigations, sources, data, notes and articles, and send articles for review.' },
  { value: 'viewer', label: 'Viewer', can: 'Read everything. Cannot add or change anything.' },
]
export const roleLabel = (r: string | null | undefined) => ROLES.find(x => x.value === r)?.label ?? 'Researcher'

export const canWrite = (r: TeamRole) => r !== 'viewer'
export const isEditor = (r: TeamRole) => r === 'admin' || r === 'editor'
export const isAdmin = (r: TeamRole) => r === 'admin'

/** The signed-in person's permissions. The database enforces them; these only tidy the screen. */
export function usePermissions() {
  const me = useMe()
  return { role: me.role, canWrite: canWrite(me.role), isEditor: isEditor(me.role), isAdmin: isAdmin(me.role) }
}
