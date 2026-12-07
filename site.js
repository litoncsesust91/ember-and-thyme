const header = document.querySelector(".site-header");
const nav = document.querySelector("#site-nav");
const navToggle = document.querySelector(".nav-toggle");
const mobileNav = matchMedia("(max-width: 840px)");

function setNavOpen(open) {
  nav.classList.toggle("is-open", open);
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}

function updateNavLayout() {
  setNavOpen(false);
  navToggle.hidden = !mobileNav.matches;
}

header.classList.add("nav-ready");
updateNavLayout();
mobileNav.addEventListener("change", updateNavLayout);
navToggle.addEventListener("click", () => setNavOpen(!nav.classList.contains("is-open")));
document.addEventListener("click", (event) => {
  if (event.target.closest(".site-nav a") || !event.target.closest(".site-nav, .nav-toggle")) {
    setNavOpen(false);
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav.classList.contains("is-open")) {
    setNavOpen(false);
    navToggle.focus();
  }
});

document.querySelector("#year").textContent = new Date().getFullYear();
