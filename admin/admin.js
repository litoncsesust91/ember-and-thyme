const dashboard = document.querySelector("#dashboard");
const loginPanel = document.querySelector("#login-panel");
const loginForm = document.querySelector("#login-form");
const logout = document.querySelector("#logout");
const editor = document.querySelector("#editor");
const editorFields = document.querySelector("#editor-fields");
const websiteFields = document.querySelector("#copy-fields");
const returnPolicyFields = document.querySelector("#return-policy-fields");
const save = document.querySelector("#save");
const editorStatus = document.querySelector("#editor-status");
const menuFields = document.querySelector("#menu-fields");
const primaryMenuName = document.querySelector("#primary-menu-name");
const categoryFields = document.querySelector("#category-fields");
const dishFields = document.querySelector("#dish-fields");
const dateInBrooklyn = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });

const copyGroups = [
  { name: "Homepage", images: [["hero", "Homepage photo"]], fields: [
    ["heroLabel", "Small label"], ["heroHeading", "Headline, first line"], ["heroAccent", "Headline, second line"],
    ["heroDescription", "Intro text", true], ["heroLocation", "Location label"],
  ] },
  { name: "Menu & new dishes", fields: [
    ["menuLabel", "Primary menu name"], ["menuHeading", "Menu heading"], ["menuDescription", "Menu intro", true],
    ["menuNote", "Menu dietary note", true], ["featuredHeading", "New dishes heading"], ["featuredDescription", "New dishes intro", true],
  ] },
  { name: "About the restaurant", images: [
    ["aboutTable", "Homepage About photo"], ["aboutHero", "About page banner photo"], ["aboutKitchen", "Kitchen photo"],
  ], fields: [
    ["aboutPreviewHeading", "Homepage About heading"], ["aboutHeading", "About page headline, first line"],
    ["aboutAccent", "About page headline, second line"], ["aboutIntro", "About introduction", true],
    ["aboutKitchenHeading", "Kitchen story heading"], ["aboutKitchenFirst", "Kitchen story, first paragraph", true],
    ["aboutKitchenSecond", "Kitchen story, second paragraph", true],
  ] },
  { name: "Reservations", images: [["diningRoom", "Dining room photo"]], fields: [
    ["reservationHeading", "Reservations heading"], ["reservationDescription", "Reservations intro", true],
    ["diningCaption", "Dining room photo caption"],
  ] },
  { name: "Visit & footer", contact: true, fields: [
    ["visitHeading", "Visit heading"], ["visitDescription", "Visit intro", true],
    ["footerDescription", "Footer description", true], ["footerBooking", "Footer booking text"],
  ] },
];

let draft;
let revision;
let viewer;
let dirty = false;
let busy = false;

function status(element, message, error = false) {
  element.textContent = message;
  element.toggleAttribute("data-error", error);
}

function updateControls() {
  editorFields.disabled = busy || !viewer?.permissions.editMenu;
  websiteFields.disabled = !viewer?.permissions.editWebsite;
  returnPolicyFields.disabled = viewer?.role !== "admin";
  save.disabled = busy || !dirty;
  logout.disabled = busy;
}

function markDirty() {
  if (!dirty || editorStatus.hasAttribute("data-error")) status(editorStatus, "Unpublished changes");
  dirty = true;
  updateControls();
}

function setBusy(value) {
  busy = value;
  updateControls();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, action) {
  const control = element("button", `button admin-secondary ${className}`, label);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

function labelFor(label, control, layout = "") {
  const wrapper = element("label", `admin-field ${layout}`, label);
  wrapper.append(control);
  return wrapper;
}

function field(label, record, key, { type = "text", max = 300, multiline = false, required = true, wide = false, onEdit } = {}) {
  const control = element(multiline ? "textarea" : "input");
  if (!multiline) control.type = type;
  if (type === "number") {
    control.min = "0";
    control.max = "9999.99";
    control.step = "0.01";
  } else if (type === "date") {
    control.min = "0001-01-01";
    control.max = "9999-12-31";
  } else {
    control.maxLength = max;
  }
  control.value = record[key] ?? "";
  control.required = required;
  control.addEventListener("input", () => {
    record[key] = type === "number" ? control.valueAsNumber : control.value;
    onEdit?.();
    markDirty();
  });
  return labelFor(label, control, multiline || wide ? "wide-field" : "");
}

function editGroup(title) {
  const details = element("details", "edit-group");
  const summary = element("summary");
  const name = element("span", "", title);
  const body = element("div", "edit-group-body");
  summary.append(name);
  details.append(summary, body);
  return { details, summary, name, body };
}

async function api(path, options) {
  const response = await fetch(`/api/admin/${path}`, options);
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || "The request failed.");
    error.status = response.status;
    throw error;
  }
  return body;
}

function jsonRequest(method, data) {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}

function editError(error) {
  status(editorStatus, error.status === 401 ? "Session expired. Sign in again in another tab, then retry." : error.message, true);
}

function photoField(title, image, removable = false) {
  const panel = element("div", "image-editor wide-field");
  const preview = element("div", "image-preview");
  const img = element("img");
  img.alt = "";
  preview.append(img);

  const fields = element("div", "image-fields");
  const picker = element("input", "image-input");
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";
  const remove = button("Remove photo", "remove-button", () => {
    image.src = "";
    image.alt = "";
    alt.querySelector("input").value = "";
    showPhoto();
    markDirty();
  });
  const alt = field("Image alt text", image, "alt", { max: 200, required: false });
  const upload = labelFor(title, picker);
  const help = element("p", "image-help", "JPEG, PNG or WebP · up to 5 MB");
  upload.dataset.uploadAction = "";
  help.dataset.uploadAction = "";
  fields.append(upload, help, alt);
  if (removable) fields.append(remove);
  panel.append(preview, fields);

  function showPhoto() {
    img.hidden = !image.src;
    if (image.src) img.src = new URL(image.src, `${location.origin}/`);
    else img.removeAttribute("src");
    remove.hidden = !image.src;
  }

  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024 || !picker.accept.split(",").includes(file.type)) {
      editError(new Error("Choose a JPEG, PNG, or WebP image of 5 MB or less."));
      picker.value = "";
      return;
    }
    setBusy(true);
    status(editorStatus, "Uploading image…");
    try {
      const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This file could not be opened as an image."); });
      bitmap.close();
      const uploaded = await api("images", { method: "POST", headers: { "Content-Type": file.type }, body: file });
      image.src = uploaded.src;
      showPhoto();
      markDirty();
      status(editorStatus, "Image uploaded. Publish changes to use it on the site.");
    } catch (error) {
      editError(error);
    } finally {
      picker.value = "";
      setBusy(false);
    }
  });
  showPhoto();
  return panel;
}

function renderCopy() {
  const container = document.querySelector("#copy-groups");
  container.replaceChildren(...copyGroups.map((group) => {
    const { details, body } = editGroup(group.name);
    for (const [key, label, multiline] of group.fields) {
        body.append(field(label, draft.copy, key, { multiline, onEdit: key === "menuLabel" ? syncMenuPickers : undefined }));
    }
    for (const [key, label] of group.images ?? []) {
      body.append(photoField(label, draft.images[key]));
    }
    if (group.contact) {
      body.append(
        field("Street address", draft.contact, "street", { max: 120 }),
        field("City, state and ZIP", draft.contact, "city", { max: 120 }),
        field("Phone number", draft.contact, "phone", { type: "tel", max: 40 }),
        field("Email address", draft.contact, "email", { type: "email", max: 200 }),
      );
    }
    return details;
  }));
}

function renderReturnPolicy() {
  const options = { multiline: true, max: 2000 };
  document.querySelector("#return-policy-copy").replaceChildren(
    field("Reservation changes and cancellations", draft.returnPolicy, "reservations", options),
    field("Deposits and refunds", draft.returnPolicy, "refunds", options),
    field("Order issues", draft.returnPolicy, "orderIssues", options),
  );
}

function menuOptions() {
  return [{ id: "", name: draft.copy.menuLabel.trim() || "Primary menu" }, ...draft.additionalMenus];
}

function menuName(menu) {
  return menu.name.trim() || "Unnamed menu";
}

function prepareMenuPicker(picker, selected) {
  picker.replaceChildren(...menuOptions().map((menu) => new Option(menuName(menu), menu.id)));
  picker.value = selected;
}

function syncMenuPickers() {
  primaryMenuName.textContent = menuOptions()[0].name;
  categoryFields.querySelectorAll("[data-menu-picker]").forEach((picker) => prepareMenuPicker(picker, picker.value));
  syncCategoryPickers();
}

function buildMenu(menu) {
  const { details, body, name } = editGroup(menuName(menu));
  body.append(
    field("Menu name", menu, "name", {
      max: 60, wide: true, onEdit() {
        name.textContent = menuName(menu);
        syncMenuPickers();
      },
    }),
    field("Menu introduction", menu, "description", { multiline: true, required: false }),
    button("Remove menu", "remove-button wide-field", () => {
      if (draft.categories.some((category) => category.menuId === menu.id)) {
        return editError(new Error("Move this menu’s categories to another menu before removing it."));
      }
      draft.additionalMenus = draft.additionalMenus.filter(({ id }) => id !== menu.id);
      details.remove();
      syncMenuPickers();
      markDirty();
    }),
  );
  return details;
}

function prepareCategoryPicker(picker, selected) {
  const option = ({ id, name }) => new Option(name || "Unnamed category", id);
  if (!draft.additionalMenus.length) {
    picker.replaceChildren(...draft.categories.map(option));
  } else {
    const groups = [];
    for (const menu of menuOptions()) {
      const categories = draft.categories.filter((category) => category.menuId === menu.id);
      if (!categories.length) continue;
      const group = element("optgroup");
      group.label = menuName(menu);
      group.append(...categories.map(option));
      groups.push(group);
    }
    picker.replaceChildren(...groups);
  }
  picker.value = selected;
}

function syncCategoryPickers() {
  document.querySelectorAll("[data-category-picker]").forEach((picker) => prepareCategoryPicker(picker, picker.value));
}

function renderCategories() {
  categoryFields.replaceChildren(...draft.categories.map((category) => {
    const row = element("div", "category-row");
    const picker = element("select");
    picker.dataset.menuPicker = "";
    prepareMenuPicker(picker, category.menuId);
    picker.addEventListener("change", () => {
      category.menuId = picker.value;
      syncCategoryPickers();
      markDirty();
    });
    row.append(
      field("Category name", category, "name", { max: 60, onEdit: syncCategoryPickers }),
      labelFor("Menu", picker),
      button("Remove", "remove-button", () => {
        if (draft.categories.length === 1) return editError(new Error("Keep at least one menu category."));
        if (draft.dishes.some((dish) => dish.categoryId === category.id)) {
          return editError(new Error("Move this category’s dishes to another category before removing it."));
        }
        draft.categories = draft.categories.filter(({ id }) => id !== category.id);
        renderCategories();
        syncCategoryPickers();
        markDirty();
      }),
    );
    return row;
  }));
}

function buildDish(dish) {
  const { details, summary, name, body } = editGroup(dish.name);
  const badge = element("span", "dish-state");

  function updateDishLabel() {
    name.textContent = dish.name.trim() || "Untitled dish";
    const scheduled = dish.publishDate && dish.publishDate > dateInBrooklyn.format(new Date());
    badge.textContent = scheduled ? `Scheduled · ${dish.publishDate}` : dish.featured ? "Featured" : "Menu";
  }

  const picker = element("select");
  picker.dataset.categoryPicker = "";
  prepareCategoryPicker(picker, dish.categoryId);
  picker.addEventListener("change", () => {
    dish.categoryId = picker.value;
    markDirty();
  });
  const featured = element("input");
  featured.type = "checkbox";
  featured.checked = dish.featured;
  featured.addEventListener("change", () => {
    dish.featured = featured.checked;
    updateDishLabel();
    markDirty();
  });

  summary.append(badge);
  body.append(
    field("Dish name", dish, "name", { max: 120, onEdit: updateDishLabel }),
    field("Price (USD)", dish, "price", { type: "number" }),
    labelFor("Category", picker),
    field("Publish date (New York time)", dish, "publishDate", { type: "date", required: false, onEdit: updateDishLabel }),
    field("Description", dish, "description", { max: 600, multiline: true, required: false }),
    labelFor("Show in New Dishes", featured, "check-field wide-field"),
    photoField("Dish photo", dish.image, true),
    button("Remove dish", "remove-button wide-field", () => {
      if (dish.name && !confirm(`Remove ${dish.name} from the menu when you publish?`)) return;
      draft.dishes = draft.dishes.filter(({ id }) => id !== dish.id);
      details.remove();
      updateDishCount();
      markDirty();
    }),
  );
  updateDishLabel();
  return details;
}

function updateDishCount() {
  document.querySelector("#dish-count").textContent = draft.dishes.length;
}

function openEditor(state) {
  draft = state.content;
  revision = state.revision;
  viewer = state.viewer;
  dirty = false;
  const { editWebsite, editMenu } = viewer.permissions;
  dashboard.dataset.editWebsite = String(editWebsite);
  dashboard.dataset.editMenu = String(editMenu);
  document.querySelector("#viewer-badge").textContent = `${viewer.username} · ${roleLabels[viewer.role]}`;
  document.querySelector("#editor-intro").textContent = editWebsite
    ? "Edit website content and publish menu changes."
    : editMenu ? "Edit menus, categories, and dishes. Website copy and photos are read-only."
      : "Review website content and the menu. Staff accounts have read-only access.";
  document.querySelector("#copy-intro").textContent = editWebsite
    ? "Change the public headings, descriptions, images, and contact details."
    : "View the current headings, descriptions, images, and contact details.";
  document.querySelector("#category-intro").textContent = editMenu
    ? "Add categories or assign them to a menu. Dishes follow their category." : "View which menu each category belongs to.";
  document.querySelector("#menus-intro").textContent = editMenu
    ? "Add a named menu, then assign categories to it below." : "View the menus shown on the website.";
  document.querySelector("#dish-intro").textContent = editMenu
    ? "Set a publish date to schedule a dish. Leave it blank to show the dish immediately."
    : "View dish details, including scheduled dishes.";
  document.querySelector("#return-policy-intro").textContent = viewer.role === "admin"
    ? "Edit the public policy. Use blank lines between paragraphs, then select Publish changes."
    : "Only admins can publish changes to this policy.";
  document.querySelector("#editor-actions").hidden = !editMenu;
  document.querySelector("#reservations-link").hidden = !["admin", "manager"].includes(viewer.role);
  renderCopy();
  renderReturnPolicy();
  primaryMenuName.textContent = menuOptions()[0].name;
  menuFields.replaceChildren(...draft.additionalMenus.map(buildMenu));
  renderCategories();
  dishFields.replaceChildren(...draft.dishes.map(buildDish));
  updateDishCount();
  status(editorStatus, "No unpublished changes");
  loginPanel.hidden = true;
  dashboard.hidden = false;
  logout.hidden = false;
  setupAccounts(viewer);
  updateControls();
}

function showLogin(message = "") {
  if (viewer) loginForm.elements.username.value = viewer.username;
  viewer = undefined;
  dirty = false;
  dashboard.hidden = true;
  logout.hidden = true;
  loginPanel.hidden = false;
  setupAccounts();
  loginForm.elements.password.value = "";
  status(document.querySelector("#login-status"), message);
  updateControls();
  loginForm.elements.password.focus();
}

document.querySelector("#add-menu").addEventListener("click", () => {
  if (draft.additionalMenus.length >= 12) return editError(new Error("Keep up to 12 additional menus."));
  const menu = { id: crypto.randomUUID(), name: "", description: "" };
  draft.additionalMenus.push(menu);
  const details = buildMenu(menu);
  details.open = true;
  menuFields.append(details);
  syncMenuPickers();
  markDirty();
  details.querySelector("input").focus();
});

document.querySelector("#add-category").addEventListener("click", () => {
  if (draft.categories.length >= 24) return editError(new Error("Keep up to 24 categories across all menus."));
  draft.categories.push({ id: crypto.randomUUID(), name: "", menuId: "" });
  renderCategories();
  syncCategoryPickers();
  markDirty();
  categoryFields.lastElementChild.querySelector("input").focus();
});

document.querySelector("#add-dish").addEventListener("click", () => {
  if (draft.dishes.length >= 300) return editError(new Error("The menu can hold up to 300 dishes."));
  const dish = {
    id: crypto.randomUUID(), categoryId: draft.categories[0].id, name: "", price: null,
    description: "", featured: false, publishDate: "", image: { src: "", alt: "" },
  };
  draft.dishes.unshift(dish);
  const details = buildDish(dish);
  details.open = true;
  dishFields.prepend(details);
  updateDishCount();
  markDirty();
  details.querySelector("input").focus();
});

editor.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !dirty || !viewer?.permissions.editMenu) return;
  const invalid = editor.querySelector("input:invalid, textarea:invalid, select:invalid");
  if (invalid) {
    const details = invalid.closest("details");
    if (details) details.open = true;
    invalid.reportValidity();
    return;
  }
  setBusy(true);
  status(editorStatus, "Publishing…");
  try {
    const published = await api("content", jsonRequest("PUT", { revision, content: draft }));
    revision = published.revision;
    dirty = false;
    status(editorStatus, "Published. Changes are live on the website.");
  } catch (error) {
    editError(error);
  } finally {
    setBusy(false);
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = loginForm.querySelector("button");
  const loginStatus = document.querySelector("#login-status");
  const credentials = Object.fromEntries(new FormData(loginForm));
  submit.disabled = true;
  status(loginStatus, "Signing in…");
  try {
    openEditor(await api("login", jsonRequest("POST", credentials)));
    loginForm.elements.password.value = "";
    status(loginStatus, "");
  } catch (error) {
    status(loginStatus, error.message, true);
  } finally {
    submit.disabled = false;
  }
});

logout.addEventListener("click", async () => {
  if (dirty && !confirm("Sign out and discard your unpublished edits?")) return;
  setBusy(true);
  try {
    await api("logout", { method: "POST" });
    showLogin();
  } catch (error) {
    editError(error);
  } finally {
    setBusy(false);
  }
});

window.addEventListener("beforeunload", (event) => {
  if (dirty) event.preventDefault();
});

api("content").then((state) => {
  document.querySelector("#boot-status").hidden = true;
  openEditor(state);
}).catch((error) => {
  const boot = document.querySelector("#boot-status");
  if (error.status === 401) {
    boot.hidden = true;
    loginPanel.hidden = false;
  } else {
    status(boot, "Could not open the editor. Check that the server is running and reload.", true);
  }
});
