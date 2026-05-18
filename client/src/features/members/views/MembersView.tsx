import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { EmployeeListView } from '@/features/employees';
import { RoleListView } from '@/features/roles';

type MembersTab = 'list' | 'roles';

export function MembersView() {
  const { t } = useTranslation(['members', 'common']);
  const [searchParams, setSearchParams] = useSearchParams();
  const userRole = useAuthStore((s) => s.user?.role);
  const canManageRoles = userRole === 'admin';

  const tabParam = searchParams.get('tab');
  const initialTab: MembersTab =
    tabParam === 'roles' && canManageRoles ? 'roles' : 'list';
  const [tab, setTab] = useState<MembersTab>(initialTab);

  useEffect(() => {
    if (tabParam === 'roles' && canManageRoles) {
      setTab('roles');
    } else if (tabParam === 'roles' && !canManageRoles) {
      setSearchParams({}, { replace: true });
      setTab('list');
    }
  }, [tabParam, canManageRoles, setSearchParams]);

  const selectTab = (next: MembersTab) => {
    setTab(next);
    if (next === 'roles') {
      setSearchParams({ tab: 'roles' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('members:title')}</h1>
      </div>

      {canManageRoles && (
        <div className="px-6 pb-4">
          <div
            className="inline-flex rounded-lg border border-neutral-200 bg-white p-1 shadow-sm"
            role="tablist"
            aria-label={t('members:title')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'list'}
              className={cn(
                'rounded-md px-4 py-2 text-sm font-medium transition-colors',
                tab === 'list'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-neutral-600 hover:bg-neutral-50',
              )}
              onClick={() => selectTab('list')}
            >
              {t('members:tabs.list')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'roles'}
              className={cn(
                'rounded-md px-4 py-2 text-sm font-medium transition-colors',
                tab === 'roles'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-neutral-600 hover:bg-neutral-50',
              )}
              onClick={() => selectTab('roles')}
            >
              {t('members:tabs.roles')}
            </button>
          </div>
        </div>
      )}

      {tab === 'list' || !canManageRoles ? (
        <EmployeeListView embedded />
      ) : (
        <RoleListView embedded />
      )}
    </div>
  );
}
