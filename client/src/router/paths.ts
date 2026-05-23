export const PATHS = {
  login: '/login',
  dashboard: '/dashboard',
  members: '/members',
  /** @deprecated use PATHS.members */
  employees: '/members',
  attendance: '/attendance',
  cameras: '/cameras',
  cameraTopology: '/cameras/topology',
  trace: '/trace',
  /** Đang hiện diện (realtime) — tách khỏi tra cứu hành trình */
  live: '/live',
  /** @deprecated use PATHS.live */
  traceLive: '/live',
  strangers: '/strangers',
  reports: '/reports',
  settings: '/settings',
  enrollmentVerify: '/enrollment-verify',
  /** @deprecated use PATHS.members?tab=roles */
  roles: '/members',
} as const;
