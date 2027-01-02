import { getRoleToneClasses } from '@/features/shared/theme';
import type { ComponentProps, ReactNode } from 'react';

import { RoleBadge } from '@/features/shared/ui/status';
import { cn } from '@/features/shared/utils/utils';

interface RoleTagProps extends Omit<ComponentProps<typeof RoleBadge>, 'children'> {
  roleId?: string | null;
  roleName?: string | null;
  fallbackKey?: string;
  children?: ReactNode;
}

export function RoleTag({
  roleId,
  roleName,
  fallbackKey = 'role',
  className,
  children,
  ...props
}: RoleTagProps) {
  const roleKey = roleId ?? roleName ?? fallbackKey;
  const roleTone = getRoleToneClasses();

  return (
    <RoleBadge
      className={cn(
        roleTone.badge,
        'in-[:is(td,th)]:max-w-full in-[:is(td,th)]:min-w-0 in-[:is(td,th)]:px-1.5 max-sm:in-[:is(td,th)]:max-w-28',
        className
      )}
      data-role-key={roleKey}
      {...props}
    >
      {children ?? roleName ?? 'Role'}
    </RoleBadge>
  );
}
