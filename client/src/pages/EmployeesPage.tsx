import { Navigate } from 'react-router-dom';
import { PATHS } from '@/router/paths';

/** Legacy route — redirects to members page */
export default function EmployeesPage() {
  return <Navigate to={PATHS.members} replace />;
}
