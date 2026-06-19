import { useEffect } from "react";

export function useMenuControls(setOpenMenu) {
  useEffect(() => {
    const closeMenuOnEscape = (event) => {
      if (event.key === "Escape") {
        setOpenMenu("");
      }
    };

    window.addEventListener("keydown", closeMenuOnEscape);
    return () => window.removeEventListener("keydown", closeMenuOnEscape);
  }, [setOpenMenu]);

  useEffect(() => {
    const closeMenuOnOutsideClick = (event) => {
      if (!event.target.closest(".menu-dropdown")) {
        setOpenMenu("");
      }
    };

    document.addEventListener("mousedown", closeMenuOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeMenuOnOutsideClick);
  }, [setOpenMenu]);
}
