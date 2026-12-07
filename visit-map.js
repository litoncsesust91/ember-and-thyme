const panel = document.querySelector(".visit-map-panel");
const toggle = panel.querySelector("button");
const frameHost = document.getElementById("visit-map-frame");

function hideMap() {
  frameHost.replaceChildren();
  frameHost.hidden = true;
  toggle.textContent = "Show Google Map";
  toggle.setAttribute("aria-expanded", "false");
}

toggle.addEventListener("click", () => {
  if (!frameHost.hidden) {
    hideMap();
    return;
  }
  const map = document.createElement("iframe");
  map.className = "visit-map";
  map.title = panel.dataset.mapTitle;
  map.referrerPolicy = "no-referrer";
  map.src = panel.dataset.mapSrc;
  frameHost.append(map);
  frameHost.hidden = false;
  toggle.textContent = "Hide Google Map";
  toggle.setAttribute("aria-expanded", "true");
});

addEventListener("pagehide", hideMap);
toggle.hidden = false;
