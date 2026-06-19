function SamplePanel({ activeMenu, sampleBodyText }) {
  return (
    <section className="sample-panel" aria-label={`${activeMenu} sample body`}>
      <p>{sampleBodyText}</p>
    </section>
  );
}

export default SamplePanel;
