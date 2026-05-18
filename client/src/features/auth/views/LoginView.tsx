import type { FC } from 'react';
import axios from 'axios';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { Lock, User } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { resetSocket } from '@/services/socket';
import { login } from '../services/auth-api';
import { useAuthStore } from '../store/auth-store';
import { PATHS } from '@/router/paths';

type FormData = { username: string; password: string };

export const LoginView: FC = () => {
  const { t } = useTranslation(['auth', 'common']);
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();

  const schema = useMemo(
    () =>
      z.object({
        username: z.string().min(1, t('auth:validation.usernameRequired')),
        password: z.string().min(1, t('auth:validation.passwordRequired')),
      }),
    [t],
  );

  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    try {
      const result = await login(data);
      resetSocket();
      setAuth(result.user, result.accessToken, result.refreshToken);
      navigate(PATHS.dashboard);
    } catch (err) {
      let message = t('auth:invalidCredentials');
      if (axios.isAxiosError(err) && !err.response) {
        message = t('auth:serverUnreachable');
      }
      setError('root', { message });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-primary-700 mb-1">{t('auth:loginTitle')}</h2>
        <p className="text-neutral-500 text-sm">{t('auth:loginSubtitle')}</p>
      </div>

      {errors.root && (
        <div className="bg-danger-500/10 border border-danger-500/20 rounded p-3 text-sm text-danger-600">
          {errors.root.message}
        </div>
      )}

      <div>
        <label className="form-label">{t('auth:username')}</label>
        <div className="relative">
          <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input {...register('username')} className="form-input pl-9" placeholder={t('auth:usernamePlaceholder')} autoComplete="username" />
        </div>
        {errors.username && <p className="text-xs text-danger-600 mt-1">{errors.username.message}</p>}
      </div>

      <div>
        <label className="form-label">{t('auth:password')}</label>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input {...register('password')} type="password" className="form-input pl-9" placeholder={t('auth:passwordPlaceholder')} autoComplete="current-password" />
        </div>
        {errors.password && <p className="text-xs text-danger-600 mt-1">{errors.password.message}</p>}
      </div>

      <button type="submit" disabled={isSubmitting} className="btn-primary w-full justify-center">
        {isSubmitting ? t('common:actions.loggingIn') : t('auth:submit')}
      </button>
    </form>
  );
};
