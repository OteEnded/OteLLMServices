import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import ExampleItemsPage from './pages/ExampleItemsPage';
import './index.css';

export default function App() {
  return (
    <BrowserRouter>
      <main className="app-shell">
        <div className="app-glow app-glow-left" aria-hidden="true" />
        <div className="app-glow app-glow-right" aria-hidden="true" />

        <section className="app-frame">
          <header className="hero">
            <p className="hero-kicker">Ote's LLM Services</p>
            <h1>AI Tools Calling Console</h1>
            <p className="hero-copy">
              A backend-hosted agent runtime with provider switching, session memory, tool execution,
              and a simple web console for local testing.
            </p>
          </header>

          <nav className="app-nav" aria-label="Primary">
            <NavLink to="/" end className={({ isActive }) => isActive ? 'app-nav-link active' : 'app-nav-link'}>
              Overview
            </NavLink>
            <NavLink to="/items" className={({ isActive }) => isActive ? 'app-nav-link active' : 'app-nav-link'}>
              AI Console
            </NavLink>
          </nav>

          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/items" element={<ExampleItemsPage />} />
          </Routes>
        </section>
      </main>
    </BrowserRouter>
  );
}
