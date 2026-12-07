import defaults from "./content.js";
import markup from "./restaurant-markup.js";

const { escapeHtml, contactDetails, featuredDishes, restaurantMenus } = markup;
export const publicPages = new Map([
  ["/", "index.html"], ["/about", "about.html"], ["/privacy", "privacy.html"], ["/return-policy", "return-policy.html"],
  ["/dishes", "dishes.html"],
]);
export const publicPageRedirects = new Map([
  ["/index.html", "/"], ["/about.html", "/about"], ["/about/", "/about"],
  ["/privacy.html", "/privacy"], ["/privacy/", "/privacy"],
  ["/return-policy.html", "/return-policy"], ["/return-policy/", "/return-policy"],
  ["/dishes.html", "/dishes"], ["/dishes/", "/dishes"],
]);

export function configuredSiteUrl(value) {
  if (!value) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password
      || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Set SITE_URL to the site's public origin, such as https://www.example.com.");
  }
  return url;
}

function setAttributes(tag, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    tag = tag.replace(new RegExp(`(\\s${name}=)"[^"]*"`), (_, prefix) => `${prefix}"${escapeHtml(value)}"`);
  }
  return tag;
}

function pageMetadata(path, content, siteUrl) {
  if (!siteUrl) return "";
  const pageUrl = escapeHtml(new URL(path, siteUrl));
  const image = path === "/about" ? content.images.aboutHero : content.images.hero;
  const meta = [
    `<link rel="canonical" href="${pageUrl}">`,
    `<meta property="og:url" content="${pageUrl}">`,
    `<meta property="og:image" content="${escapeHtml(new URL(image.src, siteUrl))}">`,
  ];
  if (image.alt) meta.push(`<meta property="og:image:alt" content="${escapeHtml(image.alt)}">`);
  return meta.join("\n  ");
}

export function renderPublicPage(template, path, content, siteUrl) {
  const contact = contactDetails(content.contact);
  const text = { copy: content.copy, contact, policy: content.returnPolicy };
  let html = template
    .replace(/^[ \t]*<([a-z]+)\b[^>]*\bdata-offline[^>]*>.*?<\/\1>\r?\n/gm, "")
    .replace(/href="(about|privacy|return-policy)\.html(?=[#"])/g, 'href="/$1')
    .replace(/href="index\.html(?=[#"])/g, 'href="/')
    .replace(/<!-- page metadata -->/, () => pageMetadata(path, content, siteUrl))
    .replace(/(<([a-z][a-z0-9]*)\b[^<>]*\bdata-(copy|contact|policy)="([a-zA-Z]+)"[^<>]*>)[^<]*(<\/\2>)(<span class="accent">\.<\/span>)?/g,
      (_, opening, tag, source, key, closing, suffix = "") => {
        const value = text[source][key];
        const punctuation = /[.!?]$/.test(value) ? "" : suffix;
        return `${opening}${escapeHtml(value)}${closing}${punctuation}`;
      })
    .replace(/<img\b[^<>]*\bdata-image="([a-zA-Z]+)"[^<>]*>/g, (tag, key) => setAttributes(tag, content.images[key]))
    .replace(/<a\b[^>]*\bdata-contact="email"[^>]*>/g, (tag) => setAttributes(tag, { href: contact.emailHref }));

  if (path === "/") {
    html = html
      .replace(/<!-- featured dishes -->/, () => featuredDishes(content.dishes))
      .replace(/<!-- restaurant menus -->/, () => restaurantMenus(content))
      .replace(/<a\b[^>]*\bdata-phone-link[^>]*>/g, (tag) => setAttributes(tag, { href: contact.phoneHref }))
      .replace(/<a\b[^>]*\bdata-directions[^>]*>/g, (tag) => setAttributes(tag, { href: contact.directionsHref }))
      .replace(/<div\b[^>]*class="visit-map-panel"[^>]*>/g,
        (tag) => setAttributes(tag, { "data-map-src": contact.mapHref, "data-map-title": contact.mapTitle }));
    if (content.images.hero.src !== defaults.images.hero.src) {
      html = html.replace(/<source\b[^>]*srcset="assets\/table-small\.webp"[^>]*>\s*/, "");
    }
  }
  return html;
}

export function sitemap(siteUrl) {
  const urls = Array.from(publicPages.keys(), (path) => `  <url><loc>${escapeHtml(new URL(path, siteUrl))}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
