import { OutputMode } from '../core';
import { StepGuideBar } from '../components/common/StepGuideBar';

interface HomePageProps {
  readonly onSelectMode: (mode: OutputMode) => void;
  readonly onSelectRecap: () => void;
}

export function HomePage({ onSelectMode, onSelectRecap }: HomePageProps) {
  return (
    <main className="home-container">
      <header className="hero">
        <span className="hero-pill">100% Free • In-Browser • No Watermarks</span>
        <h1>Turn Your Journeys Into Smooth Visual Stories</h1>
        <p>
          Pick a source, choose your vehicle, add destinations with square Polaroid photos,
          and export shareable map posters, smooth trip videos, or full-year recap reels.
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
            Build a crisp editorial travel poster showing your source, destinations,
            Polaroid photos, and real road route.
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
            Watch your car, bike, train, airplane, or boat smoothly travel along real routes
            with Polaroid photos and an outro zoom-out — ready for Reels &amp; Shorts.
          </p>
          <span className="mode-cta">Start Video Journey →</span>
        </button>

        <button
          type="button"
          className="mode-card"
          onClick={onSelectRecap}
        >
          <span className="mode-icon" aria-hidden="true">
            🗓️
          </span>
          <h2>Year Recap Reel</h2>
          <p>
            Add Trip 1, Trip 2, Trip 3... with optional months and unique colors.
            Plays each trip one by one, then unzooms to show your complete map!
          </p>
          <span className="mode-cta">Build Recap Reel →</span>
        </button>
      </section>
    </main>
  );
}
