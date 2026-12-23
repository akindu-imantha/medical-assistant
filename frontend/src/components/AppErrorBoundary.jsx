import { Component } from "react";

export default class AppErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("The application UI failed to render.", error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="app-error-screen" role="alert">
        <h1>Something went wrong</h1>
        <p>The report assistant could not display this page. Reload and try again.</p>
        <button type="button" onClick={this.handleReload}>Reload the app</button>
      </main>
    );
  }
}
