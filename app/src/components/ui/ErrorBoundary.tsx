// 错误边界：子树抛异常时只换掉这一块，不让整页变黑。
// 界面上只留一个重试按钮（AGENTS.md：不堆说明文字）。

import { Component, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  className?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("界面出错", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={this.props.className ? `crash ${this.props.className}` : "crash"}>
        <button
          type="button"
          className="ib otm-glass flex h-10 w-10 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink active:scale-95"
          title="重试"
          aria-label="重试"
          onClick={() => this.setState({ error: null })}
        >
          <RotateCcw className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    );
  }
}
