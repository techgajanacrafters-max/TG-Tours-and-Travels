import 'server-only';
import { canAccessModule } from '@/components/layout/nav-items';
import { getCurrentUser } from '@/lib/auth/session';
import { canEditAssignedModules, type Role, type SessionUser } from '@/types/roles';

const EDIT_ROLES: Role[] = ['admin', 'manager', 'staff'];

export async function authorizeAboutPhotoRequest(
  edit: boolean,
): Promise<{ user: SessionUser | null; response: Response | null }> {
  const user = await getCurrentUser();
  if (!user) {
    return { user: null, response: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!canAccessModule(user, 'package-builder')) {
    return { user: null, response: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  if (
    edit
    && (user.role === 'employee'
      ? !canEditAssignedModules(user)
      : !EDIT_ROLES.includes(user.role))
  ) {
    return { user: null, response: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, response: null };
}
