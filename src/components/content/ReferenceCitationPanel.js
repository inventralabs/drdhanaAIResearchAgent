import { useState } from "react";

function ReferenceCitationPanel({
  citations,
  onDeleteSelected,
  onClearCitations,
}) {
  const [selectedCitationIds, setSelectedCitationIds] = useState([]);

  const toggleCitationSelection = (citationId) => {
    setSelectedCitationIds((current) =>
      current.includes(citationId)
        ? current.filter((id) => id !== citationId)
        : [...current, citationId]
    );
  };

  const deleteSelected = () => {
    onDeleteSelected(selectedCitationIds);
    setSelectedCitationIds([]);
  };

  const clearAll = () => {
    onClearCitations();
    setSelectedCitationIds([]);
  };

  return (
    <section className="sample-panel reference-panel" aria-label="Reference citation body">
      <div className="reference-actions">
        <button
          type="button"
          onClick={deleteSelected}
          disabled={selectedCitationIds.length === 0}
        >
          Delete selected
        </button>
        <button type="button" onClick={clearAll} disabled={citations.length === 0}>
          Clear all
        </button>
      </div>

      {citations.length > 0 ? (
        <ol className="reference-list">
          {citations.map((citation) => (
            <li key={citation.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selectedCitationIds.includes(citation.id)}
                  onChange={() => toggleCitationSelection(citation.id)}
                />
                <span>
                  {citation.author} ({citation.year}). <em>{citation.journal}</em>. {citation.country}.
                </span>
              </label>
            </li>
          ))}
        </ol>
      ) : (
        <p>No references selected yet.</p>
      )}
    </section>
  );
}

export default ReferenceCitationPanel;
