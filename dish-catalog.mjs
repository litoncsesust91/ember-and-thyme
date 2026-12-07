import markup from "./restaurant-markup.js";

const { dishImage, escapeHtml, priceLabel } = markup;
const pageSize = 12;

function pageHref(page) {
  return page === 1 ? "/dishes" : `/dishes?page=${page}`;
}

function inMenuOrder({ copy, additionalMenus, categories, dishes }) {
  const menus = [{ id: "", name: copy.menuLabel }, ...additionalMenus];
  const byCategory = new Map(categories.map(({ id }) => [id, []]));
  for (const dish of dishes) byCategory.get(dish.categoryId).push(dish);
  return menus.flatMap((menu) =>
    categories.filter((category) => category.menuId === menu.id).flatMap((category) =>
      byCategory.get(category.id).map((dish) => ({ dish, categoryName: category.name, menuName: menu.name }))));
}

function dishCard({ dish, categoryName, menuName }) {
  const photo = dish.image.src ? `<div class="catalog-photo">${dishImage(dish.image)}</div>` : "";
  return `<li>
    <article class="catalog-card">
      <p class="catalog-label">${escapeHtml(menuName)} · ${escapeHtml(categoryName)}</p>
      <div class="catalog-card-body">
        <div>
          <h3>${escapeHtml(dish.name)}</h3>
          <p class="catalog-price">${priceLabel(dish.price)}</p>
          ${dish.description ? `<p>${escapeHtml(dish.description)}</p>` : ""}
        </div>
        ${photo}
      </div>
    </article>
  </li>`;
}

function pagination(page, lastPage) {
  if (lastPage === 1) return "";
  const links = [];
  let previousNumber = 0;
  for (let number = 1; number <= lastPage; number++) {
    if (number !== 1 && number !== lastPage && Math.abs(number - page) > 1) continue;
    if (number - previousNumber > 1) links.push('<li aria-hidden="true" class="page-gap">…</li>');
    const control = number === page
      ? `<span aria-current="page" aria-label="Page ${number}">${number}</span>`
      : `<a href="${pageHref(number)}" aria-label="Page ${number}">${number}</a>`;
    links.push(`<li>${control}</li>`);
    previousNumber = number;
  }
  const previous = page > 1
    ? `<a href="${pageHref(page - 1)}" rel="prev">Previous</a>` : '<span aria-disabled="true">Previous</span>';
  const next = page < lastPage
    ? `<a href="${pageHref(page + 1)}" rel="next">Next</a>` : '<span aria-disabled="true">Next</span>';
  return `<nav class="dish-pagination" aria-label="Dish pages">
    <ul><li>${previous}</li>${links.join("")}<li>${next}</li></ul>
  </nav>`;
}

export function renderDishCatalog(content, searchParams) {
  const entries = inMenuOrder(content);
  const lastPage = Math.max(1, Math.ceil(entries.length / pageSize));
  const queries = searchParams.getAll("page");
  const requested = queries[0] ?? "";
  const page = /^\d+$/.test(requested) ? Math.max(1, Math.min(Number(requested), lastPage)) : 1;
  const href = pageHref(page);
  if (queries.length && (queries.length > 1 || page === 1 || requested !== String(page))) {
    return { href, redirect: true };
  }
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, entries.length);
  const range = end === start + 1 ? String(end) : `${start + 1}–${end}`;
  const count = entries.length === 1 ? "1 dish" : `${entries.length} dishes`;
  const result = entries.length ? `Showing ${range} of ${count}` : "No dishes are currently listed";
  const cards = entries.slice(start, end).map(dishCard);
  return {
    href,
    html: `<section id="dish-results" aria-labelledby="dish-results-title">
      <h2 id="dish-results-title" tabindex="-1">${result}</h2>
      ${cards.length ? `<ul class="catalog-grid">${cards.join("\n")}</ul>` : "<p>Please check back for the latest menu.</p>"}
      ${pagination(page, lastPage)}
    </section>`,
  };
}
