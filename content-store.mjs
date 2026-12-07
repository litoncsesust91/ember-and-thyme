import { createHash } from "node:crypto";
import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import defaults from "./content.js";
import { atomicWrite, RequestError } from "./storage.mjs";

const builtInImages = new Set([
  ...Object.values(defaults.images).map(({ src }) => src),
  ...defaults.dishes.map((dish) => dish.image.src).filter(Boolean),
]);
const imageTypes = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const uploadNamePattern = /^[0-9a-f]{64}\.(jpg|png|webp)$/;
const dateInBrooklyn = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });
const dishPhotoDefaultsVersion = 1;
const newDefaultDishPhotos = new Map(defaults.dishes.filter(({ featured }) => !featured).map((dish) => [dish.id, dish]));

function restoreLegacyDishPhotos(saved) {
  if (saved.dishPhotoDefaultsVersion === dishPhotoDefaultsVersion || !Array.isArray(saved.dishes)) return saved.dishes;
  return saved.dishes.map((dish) => {
    const original = newDefaultDishPhotos.get(dish?.id);
    if (original && dish.image?.src === "" && dish.name === original.name && dish.description === original.description) {
      return { ...dish, image: original.image };
    }
    return dish;
  });
}

function validate(condition, message) {
  if (!condition) throw new RequestError(400, message);
}

function text(value, label, max, required = true) {
  validate(typeof value === "string" && value.trim().length <= max, `${label} must be ${max} characters or fewer.`);
  const result = value.trim();
  validate(!required || result, `${label} is required.`);
  return result;
}

function identifier(value, label) {
  validate(typeof value === "string" && /^[a-z0-9-]{1,64}$/.test(value), `Invalid ${label}.`);
  return value;
}

function image(value, label, required = true) {
  const src = text(value?.src, `${label} image`, 100, required);
  const alt = text(value?.alt, `${label} alt text`, 200, false);
  validate(!src || builtInImages.has(src) || (src.startsWith("/uploads/") && uploadNamePattern.test(src.slice(9))), `Invalid ${label} image.`);
  return { src, alt };
}

function normalizeReturnPolicy(input) {
  const keys = Object.keys(defaults.returnPolicy);
  validate(input && typeof input === "object" && !Array.isArray(input)
    && Object.keys(input).every((key) => keys.includes(key)), "Send only the return policy sections.");
  return Object.fromEntries(keys.map((key) => {
    const section = text(input[key], "Each return policy section", 2000).replace(/\r\n?/g, "\n");
    validate(!/[\p{Cc}&&[^\n\t]]/v.test(section), "Use plain text in the return policy.");
    return [key, section];
  }));
}

function normalizeMenus(input, primaryName) {
  validate(Array.isArray(input) && input.length <= 12, "Keep up to 12 additional menus.");
  const menus = input.map((menu) => ({
    id: identifier(menu?.id, "menu ID"),
    name: text(menu.name, "Menu name", 60),
    description: text(menu.description === undefined ? "" : menu.description, "Menu description", 300, false),
  }));
  validate(new Set(menus.map(({ id }) => id)).size === menus.length, "Menu IDs must be unique.");
  const names = [primaryName, ...menus.map(({ name }) => name)];
  validate(new Set(names.map((name) => name.toLowerCase())).size === names.length, "Give each menu a different name.");
  return menus;
}

function normalize(content, previous = defaults) {
  const copy = Object.fromEntries(Object.keys(defaults.copy).map((key) => [
    key, text(content?.copy?.[key], key.replace(/[A-Z]/g, (character) => ` ${character.toLowerCase()}`), 300),
  ]));
  const contact = {
    street: text(content.contact?.street, "Street address", 120),
    city: text(content.contact?.city, "City, state and ZIP", 120),
    phone: text(content.contact?.phone, "Phone number", 40),
    email: text(content.contact?.email, "Email address", 200),
  };
  validate(/^\+?[\d(). -]+$/.test(contact.phone) && contact.phone.replace(/\D/g, "").length >= 7, "Enter a valid phone number.");
  validate(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(contact.email), "Enter a valid email address.");
  const returnPolicy = normalizeReturnPolicy(content.returnPolicy === undefined ? previous.returnPolicy : content.returnPolicy);
  const additionalMenus = normalizeMenus(
    content.additionalMenus === undefined ? previous.additionalMenus : content.additionalMenus, copy.menuLabel,
  );
  const menuIds = new Set(additionalMenus.map(({ id }) => id));
  const images = Object.fromEntries(Object.keys(defaults.images).map((key) => [
    key, image(content.images?.[key], key.replace(/[A-Z]/g, (character) => ` ${character.toLowerCase()}`)),
  ]));

  validate(Array.isArray(content.categories) && content.categories.length >= 1 && content.categories.length <= 24, "Keep between 1 and 24 menu categories.");
  const previousAssignments = new Map(previous.categories.map(({ id, menuId }) => [id, menuId]));
  const categories = content.categories.map((category) => {
    const id = identifier(category?.id, "category ID");
    const menuId = category.menuId === undefined ? (previousAssignments.get(id) ?? "") : category.menuId;
    validate(menuId === "" || menuIds.has(menuId), "Choose an existing menu for each category.");
    return { id, name: text(category.name, "Category name", 60), menuId };
  });
  const categoryIds = new Set(categories.map((category) => category.id));
  validate(categoryIds.size === categories.length, "Menu category IDs must be unique.");

  validate(Array.isArray(content.dishes) && content.dishes.length <= 300, "Keep no more than 300 dishes.");
  const dishes = content.dishes.map((dish) => {
    const name = text(dish?.name, "Dish name", 120);
    validate(categoryIds.has(dish.categoryId), `Choose a category for ${name}.`);
    validate(typeof dish.price === "number" && dish.price >= 0 && dish.price <= 9999.99
      && Number(dish.price.toFixed(2)) === dish.price, `Enter a valid price for ${name}.`);
    validate(typeof dish.featured === "boolean", `Invalid featured setting for ${name}.`);

    const publishDate = text(dish.publishDate, `${name} publish date`, 10, false);
    if (publishDate) {
      const date = new Date(`${publishDate}T00:00:00Z`);
      validate(/^\d{4}-\d{2}-\d{2}$/.test(publishDate)
        && !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === publishDate, `Enter a valid publish date for ${name}.`);
    }
    return {
      id: identifier(dish.id, "dish ID"),
      categoryId: dish.categoryId,
      name,
      price: dish.price,
      description: text(dish.description, `${name} description`, 600, false),
      featured: dish.featured,
      publishDate,
      image: image(dish.image, name, false),
    };
  });
  validate(new Set(dishes.map((dish) => dish.id)).size === dishes.length, "Dish IDs must be unique.");
  return { copy, contact, returnPolicy, images, additionalMenus, categories, dishes };
}

function hash(data) {
  return createHash("sha256").update(data).digest("hex");
}

function detectImage(bytes) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      && bytes.toString("ascii", 12, 16) === "IHDR") return "png";
  if (bytes.length >= 20 && bytes.toString("ascii", 0, 4) === "RIFF"
      && ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("ascii", 12, 16))
      && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (bytes.length >= 8 && bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
      && bytes.subarray(-2).equals(Buffer.from("ffd9", "hex"))) return "jpg";
}

export async function openContentStore(directory) {
  const path = join(directory, "content.json");
  const uploads = join(directory, "uploads");
  await mkdir(uploads, { recursive: true });

  let content = normalize(defaults);
  try {
    const saved = JSON.parse(await readFile(path, "utf8"));
    content = normalize({
      ...saved,
      copy: { ...defaults.copy, ...saved.copy },
      images: { ...defaults.images, ...saved.images },
      dishes: restoreLegacyDishPhotos(saved),
    });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let revision = hash(JSON.stringify(content));
  let writes = Promise.resolve();

  return {
    publicContent(now = new Date()) {
      const date = dateInBrooklyn.format(now);
      return { ...content, dishes: content.dishes.filter((dish) => !dish.publishDate || dish.publishDate <= date) };
    },
    snapshot() {
      return { content, revision };
    },
    save(update, authorize) {
      const write = writes.then(async () => {
        if (update?.revision !== revision) throw new RequestError(409, "Someone saved newer changes. Reload the editor before saving again.");
        const next = normalize(update.content, content);
        authorize?.(next, content);
        const images = [...Object.values(next.images), ...next.dishes.map((dish) => dish.image)];
        const files = new Set(images.map(({ src }) => src).filter((src) => src.startsWith("/uploads/")));
        for (const src of files) {
          await access(join(uploads, src.slice(9))).catch(() => { throw new RequestError(400, "An uploaded image is missing."); });
        }
        const json = JSON.stringify({ ...next, dishPhotoDefaultsVersion }, null, 2);
        await atomicWrite(path, `${json}\n`);
        content = next;
        revision = hash(JSON.stringify(content));
        return { content, revision };
      });
      writes = write.catch(() => {});
      return write;
    },
    async upload(bytes, type) {
      const extension = detectImage(bytes);
      if (!extension || imageTypes[extension] !== type) throw new RequestError(415, "Upload a JPEG, PNG, or WebP image.");
      const filename = `${hash(bytes)}.${extension}`;
      await atomicWrite(join(uploads, filename), bytes);
      return `/uploads/${filename}`;
    },
    async readImage(filename) {
      const match = uploadNamePattern.exec(filename);
      if (!match) throw new RequestError(404, "Image not found.");
      const bytes = await readFile(join(uploads, filename));
      return { bytes, type: imageTypes[match[1]] };
    },
  };
}
