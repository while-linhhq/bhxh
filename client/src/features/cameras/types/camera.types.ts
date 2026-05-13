export interface Camera {
  id: string;
  name: string;
  rtspUrl: string;
  location: string | null;
  zone: string | null;
  isActive: boolean;
  createdAt: string;
}
