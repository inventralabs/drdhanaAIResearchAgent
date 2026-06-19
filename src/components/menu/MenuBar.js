import { fileOptions, techniqueOptions } from "../../data/menuConfig";
import DropdownMenu from "./DropdownMenu";

function MenuBar({
  activeMenu,
  openMenu,
  setActiveMenu,
  setOpenMenu,
  setSelectedTechnique,
  onFileAction,
}) {
  const setMenu = (menuName) => {
    setActiveMenu(menuName);
    setOpenMenu("");
  };

  return (
    <nav className="menu-bar" aria-label="Main menu">
      <DropdownMenu
        label="File"
        isOpen={openMenu === "File"}
        isActive={activeMenu === "File"}
        options={fileOptions}
        onToggle={() => {
          setActiveMenu("Main Window");
          setOpenMenu((current) => (current === "File" ? "" : "File"));
        }}
        onSelect={onFileAction}
      />

      <button
        className={activeMenu === "Main Window" ? "active" : ""}
        type="button"
        onClick={() => setMenu("Main Window")}
      >
        Main Window
      </button>

      <DropdownMenu
        label="Techniques"
        isOpen={openMenu === "Techniques"}
        isActive={activeMenu === "Techniques"}
        options={techniqueOptions}
        onToggle={() => {
          setActiveMenu("Techniques");
          setOpenMenu((current) => (current === "Techniques" ? "" : "Techniques"));
        }}
        onSelect={(technique) => {
          setSelectedTechnique(technique);
          setMenu("Techniques");
        }}
      />

      <button
        className={activeMenu === "Plotting" ? "active" : ""}
        type="button"
        onClick={() => setMenu("Plotting")}
      >
        Plotting
      </button>

      <button
        className={activeMenu === "Reference Citation" ? "active" : ""}
        type="button"
        onClick={() => setMenu("Reference Citation")}
      >
        Reference Citation
      </button>
    </nav>
  );
}

export default MenuBar;
