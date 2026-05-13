import type { FC } from 'react';
import axios from 'axios';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { Lock, User } from 'lucide-react';
import { login } from '../services/auth-api';
import { useAuthStore } from '../store/auth-store';
import { PATHS } from '@/router/paths';

const schema = z.object({
  username: z.string().min(1, 'Vui lòng nhập tên đăng nhập'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});
type FormData = z.infer<typeof schema>;

export const LoginView: FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    try {
      const result = await login(data);
      setAuth(result.user, result.accessToken, result.refreshToken);
      navigate(PATHS.dashboard);
    } catch (err) {
      let message = 'Tên đăng nhập hoặc mật khẩu không đúng';
      if (axios.isAxiosError(err) && !err.response) {
        message =
          'Không kết nối được máy chủ (API hoặc CORS). Kiểm tra app-server đang chạy và CORS_ORIGIN / cài đặt CORS.';
      }
      setError('root', { message });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-primary-700 mb-1">Đăng nhập hệ thống</h2>
        <p className="text-neutral-500 text-sm">Vui lòng nhập thông tin đăng nhập của bạn</p>
      </div>

      {errors.root && (
        <div className="bg-danger-500/10 border border-danger-500/20 rounded p-3 text-sm text-danger-600">
          {errors.root.message}
        </div>
      )}

      <div>
        <label className="form-label">Tên đăng nhập</label>
        <div className="relative">
          <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input {...register('username')} className="form-input pl-9" placeholder="Nhập tên đăng nhập" autoComplete="username" />
        </div>
        {errors.username && <p className="text-xs text-danger-600 mt-1">{errors.username.message}</p>}
      </div>

      <div>
        <label className="form-label">Mật khẩu</label>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input {...register('password')} type="password" className="form-input pl-9" placeholder="Nhập mật khẩu" autoComplete="current-password" />
        </div>
        {errors.password && <p className="text-xs text-danger-600 mt-1">{errors.password.message}</p>}
      </div>

      <button type="submit" disabled={isSubmitting} className="btn-primary w-full justify-center">
        {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
      </button>
    </form>
  );
};
