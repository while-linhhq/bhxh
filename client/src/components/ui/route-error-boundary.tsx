import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string };

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(err: unknown): State {
    const message = err instanceof Error ? err.message : 'Lỗi không xác định';
    return { hasError: true, message };
  }

  override componentDidCatch(err: unknown, info: ErrorInfo): void {
    console.error('[RouteErrorBoundary]', err, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-8 bg-neutral-50">
          <p className="text-neutral-900 font-semibold">Không tải được màn hình</p>
          <p className="text-sm text-neutral-600 text-center max-w-md">{this.state.message}</p>
          <p className="text-xs text-neutral-500 text-center max-w-md">
            Thường gặp khi mạng gián đoạn lúc tải mã trang. Thử tải lại.
          </p>
          <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
            Tải lại trang
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
