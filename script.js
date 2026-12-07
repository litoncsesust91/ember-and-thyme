const tabList = document.querySelector(".menu-tabs");
const tabs = Array.from(tabList.querySelectorAll("[role='tab']"));
const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));

function activateMenuTab(activeIndex) {
  tabs.forEach((tab, index) => {
    const active = index === activeIndex;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    panels[index].hidden = !active;
  });
}

tabs.forEach((tab, index) => {
  panels[index].setAttribute("role", "tabpanel");
  panels[index].setAttribute("aria-labelledby", tab.id);
  panels[index].querySelector(".menu-category").classList.add("sr-only");
  panels[index].tabIndex = 0;
  tab.addEventListener("click", () => activateMenuTab(index));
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
  activateMenuTab(nextIndex);
  tabs[nextIndex].focus();
});

activateMenuTab(0);
tabList.hidden = false;
