import { OutputMode } from '../core';
import { StepGuideBar } from '../components/common/StepGuideBar';

interface HomePageProps {
  readonly onSelectMode: (mode: OutputMode) => void;
}

export function HomePage({ onSelectMode }: HomePageProps) {
  return (
    <main className="home-container">
      <header className="hero">
        <span className="hero-pill">100% Free • In-Browser • No Watermarks</span>
        <h1>Turn Your Journeys Into Smooth Visual Stories</h1>
        <p>
          Pick a source, choose your vehicle, add destinations with small pinned photos,
          and export shareable map images or smooth animated videos directly from your browser.
        </p>
      </header>

      <StepGuideBar />

      <section className="mode-grid" aria-label="Choose output format">
        <button
          type="button"
          className="mode-card"
          onClick={() => onSelectMode(OutputMode.IMAGE)}
        >
          <span className="mode-icon" aria-hidden="true">
            🖼️
          </span>
          <h2>Create Map Image</h2>
          <p>
            Build a crisp static visual map showing your source, destinations, pinned
            photos, and vehicle route — perfect for posters and social posts.
          </p>
          <span className="mode-cta">Start Image Journey →</span>
        </button>

        <button
          type="button"
          className="mode-card"
          onClick={() => onSelectMode(OutputMode.VIDEO)}
        >
          <span className="mode-icon" aria-hidden="true">
            🎬
          </span>
          <h2>Create Animated Video</h2>
          <p>
            Watch your car, bike, airplane, or boat smoothly travel across every stop
            with pinned photos — ready for Reels, Shorts, and YouTube.
          </p>
          <span className="mode-cta">Start Video Journey →</span>
        </button>
      </section>
    </main>
  );
}
