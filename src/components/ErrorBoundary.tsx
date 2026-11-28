import { Component, type ReactNode } from 'react'

/** Catches a render error in one page so the rest of the app (and the sidebar) keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // Navigating to another page clears the error.
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role='alert' className='max-w-lg'>
        <h1 className='text-3xl font-semibold tracking-[-0.025em]'>Something went wrong.</h1>
        <p className='text-muted-foreground mt-3'>This page could not be loaded. Your work has not been lost. Try again, or go back to the dashboard.</p>
        <div className='mt-6 flex gap-3'>
          <button
            type='button'
            onClick={() => this.setState({ failed: false })}
            className='bg-primary text-primary-foreground hover:bg-primary/85 h-10 rounded-lg px-4 text-sm font-medium transition-colors'
          >
            Try again
          </button>
          <a href='/team' className='hover:bg-muted inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium transition-colors'>
            Dashboard
          </a>
        </div>
      </div>
    )
  }
}
