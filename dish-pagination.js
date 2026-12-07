const catalog = document.querySelector(".catalog-layout");
const status = document.getElementById("dish-pagination-status");
let pending;

async function showDishPage(url, pushHistory) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const current = document.getElementById("dish-results");
  current.setAttribute("aria-busy", "true");
  status.textContent = "Loading dishes…";

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("Could not load dishes.");
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const results = page.getElementById("dish-results");
    if (!results) throw new Error("Dish results are missing.");
    if (controller.signal.aborted) return;

    if (pushHistory) history.pushState(null, "", response.url);
    else if (response.redirected) history.replaceState(null, "", response.url);
    const canonical = document.querySelector('link[rel="canonical"]');
    const nextCanonical = page.querySelector('link[rel="canonical"]');
    if (canonical && nextCanonical) canonical.href = nextCanonical.href;
    current.replaceWith(results);
    const title = results.querySelector("#dish-results-title");
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  } catch {
    if (!controller.signal.aborted) {
      if (pushHistory) location.assign(url);
      else location.reload();
    }
  } finally {
    if (pending === controller) {
      pending = undefined;
      current.removeAttribute("aria-busy");
      status.textContent = "";
    }
  }
}

catalog.addEventListener("click", (event) => {
  const link = event.target.closest(".dish-pagination a");
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showDishPage(link.href, true);
});

addEventListener("popstate", () => showDishPage(location.href, false));
