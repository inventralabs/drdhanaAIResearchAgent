function DropdownMenu({ label, isOpen, isActive, options, onToggle, onSelect }) {
  return (
    <div className="menu-dropdown">
      <button
        className={isOpen || isActive ? "active" : ""}
        type="button"
        onClick={onToggle}
      >
        {label}
      </button>
      {isOpen && (
        <div className="dropdown-panel" role="menu">
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitem"
              onClick={() => onSelect(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default DropdownMenu;
