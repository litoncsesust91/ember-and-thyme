// Shared by the server and the offline HTML preview.
const restaurantMarkup = (() => {
  const escapedCharacters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => escapedCharacters[character]);
  }

  function contactDetails(contact) {
    const { street, city, phone, email } = contact;
    const address = `${street}, ${city}`;
    const query = encodeURIComponent(address);
    const dial = phone.replace(/[^\d+]/g, "");
    return {
      ...contact,
      shortAddress: `${street}, ${city.split(",")[0]}`,
      mapTitle: `Google Map of ${address}`,
      mapHref: `https://maps.google.com/maps?q=${query}&z=16&output=embed`,
      directionsHref: `https://www.google.com/maps/search/?api=1&query=${query}`,
      phoneHref: `tel:${/^\d{10}$/.test(dial) ? `+1${dial}` : dial}`,
      emailHref: `mailto:${encodeURIComponent(email).replace("%40", "@")}`,
    };
  }

  function dishImage(image) {
    return `<img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt)}" loading="lazy">`;
  }

  function priceLabel(price) {
    return `$${price % 1 ? price.toFixed(2) : price}`;
  }

  function featuredDishes(dishes) {
    const featured = dishes.filter((dish) => dish.featured)
      .sort((first, second) => second.publishDate.localeCompare(first.publishDate));
    if (!featured.length) return '<p class="menu-note">New dishes are coming soon.</p>';

    return featured.map((dish) => {
      const photo = dish.image.src ? dishImage(dish.image)
        : '<svg class="icon dish-placeholder" aria-hidden="true"><use href="#flame"/></svg>';
      const publishDate = dish.publishDate
        ? `<time class="dish-date" datetime="${escapeHtml(dish.publishDate)}">On the menu since ${date.format(new Date(`${dish.publishDate}T00:00:00Z`))}</time>`
        : "";
      return `<article class="dish-card">
        <div class="dish-photo">${photo}<span class="dish-badge">New</span></div>
        <div class="dish-details">
          <div class="dish-title"><h3>${escapeHtml(dish.name)}</h3><span>${priceLabel(dish.price)}</span></div>
          <p>${escapeHtml(dish.description)}</p>${publishDate}
        </div>
      </article>`;
    }).join("\n");
  }

  function categoryMenu(categories, dishes, hasMenuHeading) {
    const tabs = [];
    const panels = [];
    const categoryHeading = hasMenuHeading ? "h4" : "h3";
    const dishHeading = hasMenuHeading ? "h5" : "h4";
    for (const category of categories) {
      const id = escapeHtml(category.id);
      const name = escapeHtml(category.name);
      tabs.push(`<button type="button" id="tab-${id}" role="tab" aria-controls="menu-${id}">${name}</button>`);
      const items = dishes.filter((dish) => dish.categoryId === category.id);
      const list = items.map((dish) => {
        const photo = dish.image.src ? dishImage(dish.image) : "";
        return `<li${photo ? ' class="has-photo"' : ""}>${photo}<${dishHeading}>${escapeHtml(dish.name)}</${dishHeading}>
          <span class="menu-price">${priceLabel(dish.price)}</span><p>${escapeHtml(dish.description)}</p></li>`;
      }).join("\n");
      panels.push(`<section class="menu-panel" id="menu-${id}">
        <${categoryHeading} class="menu-category">${name}</${categoryHeading}>
        ${list ? `<ul class="menu-list">${list}</ul>` : '<p class="menu-note">More dishes coming soon.</p>'}
      </section>`);
    }
    if (!tabs.length) return '<p class="menu-note">Menu items coming soon.</p>';
    return `<div class="menu-tabs" role="tablist" aria-label="Menu categories" hidden>${tabs.join("\n")}</div>
      <div class="menu-panels">${panels.join("\n")}</div>`;
  }

  function restaurantMenus({ copy, additionalMenus, categories, dishes }) {
    if (!additionalMenus.length) return categoryMenu(categories, dishes, false);
    const menus = [{ id: "", name: copy.menuLabel, description: "" }, ...additionalMenus];
    const tabs = [];
    const panels = [];
    for (const menu of menus) {
      const id = menu.id ? `restaurant-menu-extra-${escapeHtml(menu.id)}` : "restaurant-menu-main";
      const name = escapeHtml(menu.name);
      const description = menu.description ? `<p>${escapeHtml(menu.description)}</p>` : "";
      const assigned = categories.filter((category) => (category.menuId ?? "") === menu.id);
      tabs.push(`<button type="button" id="choose-${id}" role="tab" aria-controls="${id}">${name}</button>`);
      panels.push(`<section class="menu-collection" id="${id}" aria-labelledby="heading-${id}">
        <div class="menu-collection-heading"><h3 id="heading-${id}">${name}</h3>${description}</div>
        ${categoryMenu(assigned, dishes, true)}
      </section>`);
    }
    return `<div class="menu-tabs menu-choices" role="tablist" aria-label="Restaurant menus" hidden>${tabs.join("\n")}</div>
      ${panels.join("\n")}`;
  }

  return { escapeHtml, contactDetails, dishImage, priceLabel, featuredDishes, restaurantMenus };
})();

if (typeof module !== "undefined") module.exports = restaurantMarkup;
