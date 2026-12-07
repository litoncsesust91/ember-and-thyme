// Render the default content when the site is opened as local HTML.
const contact = restaurantMarkup.contactDetails(restaurantContent.contact);

document.querySelectorAll("[data-copy], [data-contact]").forEach((element) => {
  element.textContent = element.hasAttribute("data-copy")
    ? restaurantContent.copy[element.dataset.copy] : contact[element.dataset.contact];
  const suffix = element.nextElementSibling;
  if (suffix?.classList.contains("accent") && /[.!?]$/.test(element.textContent)) suffix.hidden = true;
});

document.querySelectorAll("[data-image]").forEach((element) => {
  const { src, alt } = restaurantContent.images[element.dataset.image];
  if (element.getAttribute("src") !== src) {
    element.parentElement.querySelector("source")?.remove();
    element.src = src;
  }
  element.alt = alt;
});

document.querySelectorAll('a[data-contact="email"]').forEach((link) => { link.href = contact.emailHref; });
document.querySelectorAll("[data-policy]").forEach((element) => {
  element.textContent = restaurantContent.returnPolicy[element.dataset.policy];
});

const menu = document.querySelector(".menu-catalog");
if (menu) {
  menu.innerHTML = restaurantMarkup.restaurantMenus(restaurantContent);
  document.querySelector(".dish-grid").innerHTML = restaurantMarkup.featuredDishes(restaurantContent.dishes);
  document.querySelectorAll("[data-phone-link]").forEach((link) => { link.href = contact.phoneHref; });
  document.querySelector("[data-directions]").href = contact.directionsHref;
  const map = document.querySelector(".visit-map-panel");
  map.dataset.mapTitle = contact.mapTitle;
  map.dataset.mapSrc = contact.mapHref;
}
