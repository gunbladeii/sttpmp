'use client'

import React from 'react'

interface Props {
  children: React.ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
  errorInfo: React.ErrorInfo | null
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
    this.setState({ error, errorInfo })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
          <div className="max-w-2xl w-full bg-bad-soft border-2 border-bad rounded-lg p-6">
            <h1 className="text-2xl font-bold text-bad-ink mb-4">🚨 Error Detected</h1>
            <div className="bg-panel rounded p-4 mb-4">
              <p className="text-ink font-mono text-sm break-all">
                <strong>Error:</strong> {this.state.error?.toString()}
              </p>
            </div>
            <div className="bg-panel rounded p-4 mb-4 max-h-60 overflow-auto">
              <p className="text-ink font-mono text-xs whitespace-pre-wrap break-all">
                {this.state.errorInfo?.componentStack}
              </p>
            </div>
            <div className="bg-panel rounded p-4 mb-4 max-h-40 overflow-auto">
              <p className="text-ink-muted font-mono text-xs break-all">
                <strong>Stack:</strong> {this.state.error?.stack}
              </p>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="bg-brand hover:bg-brand-hover text-white px-6 py-3 rounded-lg font-semibold w-full"
            >
              Reload Page
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
