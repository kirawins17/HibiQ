import { Component, Fragment, type ReactNode } from 'react'

/** The errors a lost or refused WebGL context throws; a style can usually start again once it is gone. */
export const isGlLoss = (e: unknown) => /webgl|context (was )?lost|context could not be created/i.test(String((e as Error)?.message ?? e))

type Props = { children: ReactNode; what: string; action: string; onAction: () => void }
type State = { failed: boolean; retried: boolean; n: number; gl: boolean }

/**
 * A style (or the whole app) that throws shows a plain message and a way on, never a blank screen.
 * A WebGL context loss gets one fresh start of the children first; a second failure shows the message.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, retried: false, n: 0, gl: false }
  static getDerivedStateFromError(e: unknown) {
    return { failed: true, gl: isGlLoss(e) }
  }
  componentDidCatch(e: Error) {
    window.hibiq?.log?.(`${this.props.what}: ${e?.stack ?? e}`)
    if (isGlLoss(e) && !this.state.retried) this.setState((s) => ({ failed: false, retried: true, n: s.n + 1 }))
  }
  render() {
    if (!this.state.failed) return <Fragment key={this.state.n}>{this.props.children}</Fragment>
    if (this.state.gl && !this.state.retried) return null
    return (
      <div className="style-failed" role="alert">
        <p>{this.props.what}</p>
        <button type="button" className="gl-btn gl-btn-solid" onClick={this.props.onAction}>{this.props.action}</button>
      </div>
    )
  }
}
