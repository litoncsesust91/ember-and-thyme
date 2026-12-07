function setPublicText(attribute, values) {
  document.querySelectorAll(`[data-${attribute}]`).forEach((element) => {
    element.textContent = values[element.dataset[attribute]];
  });
}

function setRestaurantContact(contact) {
  const { street, city, phone, email } = contact;
  setPublicText("contact", { ...contact, shortAddress: `${street}, ${city.split(",")[0]}` });
  const dial = phone.replace(/[^\d+]/g, "");
  const phoneNumber = /^\d{10}$/.test(dial) ? `+1${dial}` : dial;
  document.querySelectorAll("[data-phone-link]").forEach((link) => {
    link.href = `tel:${phoneNumber}`;
  });
  document.querySelector('[data-contact="email"]').href = `mailto:${encodeURIComponent(email).replace("%40", "@")}`;

  const address = `${street}, ${city}`;
  const query = encodeURIComponent(address);
  document.querySelector("[data-directions]").href = `https://www.google.com/maps/search/?api=1&query=${query}`;
  const map = document.querySelector(".visit-map");
  map.title = `Google Map of ${address}`;
  if (address !== "82 Wythe Avenue, Brooklyn, NY 11249") {
    map.src = `https://maps.google.com/maps?q=${query}&z=16&output=embed`;
  }
}

function setRestaurantImages(images) {
  document.querySelectorAll("[data-image]").forEach((element) => {
    const { src, alt } = images[element.dataset.image];
    if (element.getAttribute("src") !== src) {
      element.parentElement.querySelector("source")?.remove();
      element.src = src;
    }
    element.alt = alt;
  });
}

function fillDish(element, dish, priceSelector) {
  element.querySelector("h3").textContent = dish.name;
  element.querySelector(priceSelector).textContent = `$${dish.price % 1 ? dish.price.toFixed(2) : dish.price}`;
  element.querySelector("p").textContent = dish.description;
  if (dish.image.src) {
    const image = element.querySelector("img");
    image.src = dish.image.src;
    image.alt = dish.image.alt;
    image.hidden = false;
    element.classList.add("has-photo");
  }
  return element;
}

function buildFeaturedDishes(dishes) {
  const featured = dishes.filter((dish) => dish.featured)
    .sort((first, second) => second.publishDate.localeCompare(first.publishDate));
  const template = document.querySelector("#featured-dish");
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  document.querySelector(".dish-grid").append(...featured.map((dish) => {
    const card = fillDish(template.content.firstElementChild.cloneNode(true), dish, ".dish-title span");
    if (dish.publishDate) {
      const time = card.querySelector("time");
      time.dateTime = dish.publishDate;
      time.textContent = `On the menu since ${date.format(new Date(`${dish.publishDate}T00:00:00Z`))}`;
      time.hidden = false;
    }
    return card;
  }));
  document.querySelector("#featured-empty").hidden = featured.length > 0;
}

function buildDinnerMenu(categories, dishes) {
  const tabList = document.querySelector(".menu-tabs");
  const panels = document.querySelector(".menu-panels");
  const template = document.querySelector("#menu-dish");

  for (const category of categories) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `tab-${category.id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `menu-${category.id}`);
    tab.textContent = category.name;
    tabList.append(tab);

    const panel = document.createElement("div");
    panel.id = `menu-${category.id}`;
    panel.className = "menu-panel";
    const items = dishes.filter((dish) => dish.categoryId === category.id);
    if (items.length) {
      const list = document.createElement("ul");
      list.className = "menu-list";
      list.append(...items.map((dish) => fillDish(template.content.firstElementChild.cloneNode(true), dish, ".menu-price")));
      panel.append(list);
    } else {
      const empty = document.createElement("p");
      empty.className = "menu-note";
      empty.textContent = "More dishes coming soon.";
      panel.append(empty);
    }
    panels.append(panel);
  }
}

setPublicText("copy", restaurantContent.copy);
document.querySelectorAll("h2 > [data-copy] + .accent").forEach((period) => {
  period.hidden = /[.!?]$/.test(period.previousElementSibling.textContent);
});
setRestaurantContact(restaurantContent.contact);
setRestaurantImages(restaurantContent.images);
buildFeaturedDishes(restaurantContent.dishes);
buildDinnerMenu(restaurantContent.categories, restaurantContent.dishes);
