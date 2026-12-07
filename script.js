function enhanceMenuTabs(tabList) {
  const tabs = Array.from(tabList.querySelectorAll("[role='tab']"));
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));

  function activate(activeIndex) {
    tabs.forEach((tab, index) => {
      const active = index === activeIndex;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[index].hidden = !active;
    });
  }

  tabs.forEach((tab, index) => {
    const panel = panels[index];
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.querySelector(":scope > .menu-category")?.classList.add("sr-only");
    panel.tabIndex = 0;
    tab.addEventListener("click", () => activate(index));
  });
  tabList.addEventListener("keydown", (event) => {
    const currentIndex = tabs.indexOf(event.target);
    const nextIndexes = {
      ArrowLeft: (currentIndex - 1 + tabs.length) % tabs.length,
      ArrowRight: (currentIndex + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const nextIndex = nextIndexes[event.key];
    if (typeof nextIndex !== "number" || currentIndex === -1) return;

    event.preventDefault();
    activate(nextIndex);
    tabs[nextIndex].focus();
  });

  activate(0);
  tabList.hidden = false;
}

document.querySelectorAll(".menu-tabs").forEach(enhanceMenuTabs);
