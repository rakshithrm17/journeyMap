const STEPS = [
  {
    number: '1',
    title: 'Choose Image or Video',
    description: 'Pick a crisp map poster image or a smooth animated travel video.',
  },
  {
    number: '2',
    title: 'Add Source & Destinations',
    description:
      'Pick your starting place & vehicle, then add stops with optional small pinned photos.',
  },
  {
    number: '3',
    title: 'Optional Return & Export',
    description:
      'Toggle Return to Source if needed, preview the smooth animation, and download free.',
  },
] as const;

export function StepGuideBar() {
  return (
    <section className="guide-grid" aria-label="How journeyMap works">
      {STEPS.map((step) => (
        <article className="guide-step" key={step.number}>
          <span className="guide-step-num">{step.number}</span>
          <h3>{step.title}</h3>
          <p>{step.description}</p>
        </article>
      ))}
    </section>
  );
}
