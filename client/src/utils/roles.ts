export function canManageEmployees(role?: string | null): boolean {
  return role === 'admin' || role === 'manager';
}

export function canDeleteEmployee(role?: string | null): boolean {
  return role === 'admin';
}

export function canManageCameras(role?: string | null): boolean {
  return role === 'admin';
}

export function canControlCameraStream(role?: string | null): boolean {
  return role === 'admin' || role === 'manager';
}

export function canManageRoles(role?: string | null): boolean {
  return role === 'admin';
}
