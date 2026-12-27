import { Component, type ErrorInfo, type ReactNode } from "react";

type State = { failed: boolean };

/** Last line of defence: a render error never leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your file is still only on this device. Reload to start again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Reload
          </button>
        </div>
      </main>
    );
  }
}
