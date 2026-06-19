import MenuBar from "../menu/MenuBar";

function Header({
  activeMenu,
  openMenu,
  setActiveMenu,
  setOpenMenu,
  setSelectedTechnique,
  onFileAction,
}) {
  return (
    <header className="site-header">
      <a className="brand" href="/" aria-label="Dr. AI home">
        <span className="brand-mark">AI</span>
        <span>
          <strong>Dr. AI, A Research Analysis Assistant</strong>
          <small>Scientific Exploration Workspace</small>
        </span>
      </a>

      <MenuBar
        activeMenu={activeMenu}
        openMenu={openMenu}
        setActiveMenu={setActiveMenu}
        setOpenMenu={setOpenMenu}
        setSelectedTechnique={setSelectedTechnique}
        onFileAction={onFileAction}
      />
    </header>
  );
}

export default Header;
