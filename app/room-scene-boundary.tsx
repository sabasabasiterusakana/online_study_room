"use client";

import { Component, type ReactNode } from "react";

/** Rendering failures must never take the timer or the accessible seat list down. */
export default class RoomSceneBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? <section className="room-canvas-loading" aria-label="自習室の簡易表示">
      <div><p role="status">3Dを表示できません。席一覧とタイマーは使えます。</p><button type="button" className="quiet-button" onClick={() => this.setState({ failed: false })}>3D表示を再試行</button></div>
    </section>;
    return this.props.children;
  }
}
