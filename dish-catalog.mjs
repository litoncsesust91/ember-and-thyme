import markup from "./restaurant-markup.js";

const { dishImage, escapeHtml, priceLabel } = markup;
const pageSize = 12;
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const byName = (first, second) => collator.compare(first.dish.name, second.dish.name);
const sortOptions = new Map([
  ["", { label: "Menu order" }],
  ["name-asc", { label: "Name: A–Z", compare: byName }],
  ["name-desc", { label: "Name: Z–A", compare: (a, b) => byName(b, a) }],
  ["price-asc", { label: "Price: low to high", compare: (a, b) => a.dish.price - b.dish.price || byName(a, b) }],
  ["price-desc", { label: "Price: high to low", compare: (a, b) => b.dish.price - a.dish.price || byName(a, b) }],
]);

function pageHref(page, filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  if (page > 1) params.set("page", String(page));
  return params.size ? `/dishes?${params}` : "/dishes";
}

function inMenuOrder({ categories, dishes }, menus) {
  const byCategory = new Map(categories.map(({ id }) => [id, []]));
  for (const dish of dishes) byCategory.get(dish.categoryId).push(dish);
  return menus.flatMap((menu) =>
    categories.filter((category) => category.menuId === menu.id).flatMap((category) =>
      byCategory.get(category.id).map((dish) => ({ dish, category, menu }))));
}

function menuFilterValue(menu) {
  return menu.id || "_primary";
}

function readFilters(params, menus, categories) {
  const menu = params.get("menu");
  const category = params.get("category");
  const sort = params.get("sort");
  return {
    q: (params.get("q") ?? "").trim().slice(0, 120),
    menu: menus.length > 1 && menus.some((item) => menuFilterValue(item) === menu) ? menu : "",
    category: categories.some((item) => item.id === category) ? category : "",
    sort: sortOptions.has(sort) ? sort : "",
  };
}

function searchText(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function matchingDishes(entries, filters) {
  const terms = searchText(filters.q).split(/\s+/).filter(Boolean);
  const matches = entries.filter(({ dish, category, menu }) => {
    if (filters.menu && filters.menu !== menuFilterValue(menu)) return false;
    if (filters.category && filters.category !== category.id) return false;
    if (!terms.length) return true;
    const text = searchText(`${dish.name} ${dish.description}`);
    return terms.every((term) => text.includes(term));
  });
  const compare = sortOptions.get(filters.sort).compare;
  return compare ? matches.sort(compare) : matches;
}

function option(value, label, selected) {
  return `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function filterForm(filters, menus, categories) {
  const categoryOptions = ({ id }) => categories.filter(({ menuId }) => menuId === id)
    .map(({ id, name }) => option(id, name, filters.category)).join("");
  const multipleMenus = menus.length > 1;
  const menuOptions = menus.map((menu) => option(menuFilterValue(menu), menu.name, filters.menu)).join("");
  const categoryGroups = multipleMenus ? menus.map((menu) => {
    const options = categoryOptions(menu);
    return options ? `<optgroup label="${escapeHtml(menu.name)}">${options}</optgroup>` : "";
  }).join("") : categoryOptions(menus[0]);
  const sorts = Array.from(sortOptions, ([value, { label }]) => option(value, label, filters.sort)).join("");
  const clear = Object.values(filters).some(Boolean) ? '<a href="/dishes" class="text-link" data-dish-clear>Clear filters</a>' : "";
  return `<form class="catalog-filters" action="/dishes" method="get" aria-label="Filter and sort dishes">
    <label class="catalog-search">Search dishes
      <input name="q" type="search" placeholder="Dish name or ingredient" maxlength="120" value="${escapeHtml(filters.q)}">
    </label>
    ${multipleMenus ? `<label>Menu
      <select name="menu">${option("", "All menus", filters.menu)}${menuOptions}</select>
    </label>` : ""}
    <label>Category
      <select name="category">${option("", "All categories", filters.category)}${categoryGroups}</select>
    </label>
    <label>Sort by <select name="sort">${sorts}</select></label>
    <div class="catalog-filter-actions"><button class="button button-primary" type="submit">Apply</button>${clear}</div>
  </form>`;
}

function dishCard({ dish, category, menu }) {
  const photo = dish.image.src
    ? dishImage(dish.image)
    : '<img class="catalog-placeholder" src="/assets/ember.svg" alt="" width="58" height="58">';
  return `<li>
    <article class="catalog-card">
      <p class="catalog-label">${escapeHtml(menu.name)} · ${escapeHtml(category.name)}</p>
      <div class="catalog-card-body">
        <div>
          <h3>${escapeHtml(dish.name)}</h3>
          <p class="catalog-price">${priceLabel(dish.price)}</p>
          ${dish.description ? `<p>${escapeHtml(dish.description)}</p>` : ""}
        </div>
        <div class="catalog-photo">${photo}</div>
      </div>
    </article>
  </li>`;
}

function pagination(page, lastPage, filters) {
  if (lastPage === 1) return "";
  const links = [];
  let previousNumber = 0;
  for (let number = 1; number <= lastPage; number++) {
    if (number !== 1 && number !== lastPage && Math.abs(number - page) > 1) continue;
    if (number - previousNumber > 1) links.push('<li aria-hidden="true" class="page-gap">…</li>');
    const control = number === page
      ? `<span aria-current="page" aria-label="Page ${number}">${number}</span>`
      : `<a href="${escapeHtml(pageHref(number, filters))}" aria-label="Page ${number}">${number}</a>`;
    links.push(`<li>${control}</li>`);
    previousNumber = number;
  }
  const previous = page > 1
    ? `<a href="${escapeHtml(pageHref(page - 1, filters))}" rel="prev">Previous</a>` : '<span aria-disabled="true">Previous</span>';
  const next = page < lastPage
    ? `<a href="${escapeHtml(pageHref(page + 1, filters))}" rel="next">Next</a>` : '<span aria-disabled="true">Next</span>';
  return `<nav class="dish-pagination" aria-label="Dish pages">
    <ul><li>${previous}</li>${links.join("")}<li>${next}</li></ul>
  </nav>`;
}

export function renderDishCatalog(content, searchParams) {
  const { copy, additionalMenus, categories } = content;
  const menus = [{ id: "", name: copy.menuLabel }, ...additionalMenus];
  const filters = readFilters(searchParams, menus, categories);
  const entries = matchingDishes(inMenuOrder(content, menus), filters);
  const lastPage = Math.max(1, Math.ceil(entries.length / pageSize));
  const requested = searchParams.get("page") ?? "";
  const page = /^\d+$/.test(requested) ? Math.max(1, Math.min(Number(requested), lastPage)) : 1;
  const href = pageHref(page, filters);
  const knownParams = new URLSearchParams([...searchParams].filter(([key]) => key === "page" || Object.hasOwn(filters, key)));
  if (knownParams.toString() !== (href.split("?")[1] ?? "")) {
    return { href, redirect: true };
  }
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, entries.length);
  const range = end === start + 1 ? String(end) : `${start + 1}–${end}`;
  const count = entries.length === 1 ? "1 dish" : `${entries.length} dishes`;
  const hasFilters = Boolean(filters.q || filters.menu || filters.category);
  const emptyHeading = hasFilters ? "No dishes match your filters" : "No dishes are currently listed";
  const emptyMessage = hasFilters ? "Try a different search or clear your filters." : "Please check back for the latest menu.";
  const result = entries.length ? `Showing ${range} of ${count}` : emptyHeading;
  const cards = entries.slice(start, end).map(dishCard);
  return {
    href,
    html: `<section id="dish-results" aria-labelledby="dish-results-title">
      ${filterForm(filters, menus, categories)}
      <h2 id="dish-results-title" tabindex="-1">${result}</h2>
      ${cards.length ? `<ul class="catalog-grid">${cards.join("\n")}</ul>` : `<p>${emptyMessage}</p>`}
      ${pagination(page, lastPage, filters)}
    </section>`,
  };
}
