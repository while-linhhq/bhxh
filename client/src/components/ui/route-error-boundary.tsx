import { Component, type ErrorInfo, type ReactNode } from 'react';
import { withTranslation, type WithTranslation } from 'react-i18next';

type Props = { children: ReactNode } & WithTranslation;
type State = { hasError: boolean; message: string };

class RouteErrorBoundaryInner extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(err: unknown): State {
    const message = err instanceof Error ? err.message : '';
    return { hasError: true, message };
  }

  override componentDidCatch(err: unknown, info: ErrorInfo): void {
    console.error('[RouteErrorBoundary]', err, info.componentStack);
  }

  override render(): ReactNode {
    const { t } = this.props;
    if (this.state.hasError) {
      const message = this.state.message || t('common:error.unknown');
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-8 bg-neutral-50">
          <p className="text-neutral-900 font-semibold">{t('common:error.loadPage')}</p>
          <p className="text-sm text-neutral-600 text-center max-w-md">{message}</p>
          <p className="text-xs text-neutral-500 text-center max-w-md">{t('common:error.loadPageHint')}</p>
          <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
            {t('common:actions.reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const RouteErrorBoundary = withTranslation()(RouteErrorBoundaryInner);
