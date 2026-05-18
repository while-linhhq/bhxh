import { Navigate } from 'react-router-dom';
import { PATHS } from '@/router/paths';

export default function RolesPage() {
  return <Navigate to={`${PATHS.members}?tab=roles`} replace />;
}
