const roleLabels = { staff: "Staff", supervisor: "Supervisor", manager: "Manager", admin: "Admin" };
const teamSection = document.querySelector("#team");
const teamLink = document.querySelector("#team-link");
const teamList = document.querySelector("#team-list");
const teamStatus = document.querySelector("#team-status");
const refreshTeam = document.querySelector("#refresh-team");
const newAccount = document.querySelector("#new-account");
const myPassword = document.querySelector("#my-password");
let teamRequest = 0;

function roleOptions(role) {
  return Object.entries(roleLabels).map(([value, label]) => new Option(label, value, false, value === role));
}

async function runAccountAction(form, feedback, action) {
  const fields = form.querySelector("fieldset");
  const values = Object.fromEntries(new FormData(form));
  fields.disabled = true;
  status(feedback, "Saving…");
  try {
    await action(values);
  } catch (error) {
    status(feedback, error.message, true);
  } finally {
    fields.disabled = false;
  }
}

function accountRow(account) {
  const { details, summary, body } = editGroup(account.username);
  summary.append(element("span", "dish-state", `${roleLabels[account.role]} · ${account.active ? "Active" : "Inactive"}`));
  const form = element("form");
  form.method = "post";
  const fields = element("fieldset", "edit-group-body inner-fields");
  fields.append(element("legend", "sr-only", `Manage ${account.username}`));

  const role = element("select");
  role.name = "role";
  role.append(...roleOptions(account.role));
  const active = element("input");
  active.name = "active";
  active.type = "checkbox";
  active.checked = account.active;
  const password = element("input");
  password.name = "password";
  password.type = "password";
  password.autocomplete = "new-password";
  password.minLength = 12;
  password.maxLength = 512;

  const feedback = element("p", "admin-status");
  feedback.setAttribute("role", "status");
  const submit = element("button", "button button-primary", "Save account");
  submit.type = "submit";
  const actions = element("div", "team-actions wide-field");
  actions.append(submit, feedback);
  fields.append(
    labelFor("Role", role),
    labelFor("Active account", active, "check-field"),
    labelFor("Reset password (optional)", password, "wide-field"),
    actions,
  );
  form.append(fields);
  body.replaceWith(form);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const ownAccount = viewer?.id === account.id;
    const changesAccess = role.value !== account.role || active.checked !== account.active || password.value;
    if (ownAccount && changesAccess && dirty && !confirm("Updating your account signs you out. Discard unpublished edits?")) return;
    runAccountAction(form, feedback, async ({ role, active, password }) => {
      const updated = await api(`users/${account.id}`, jsonRequest("PUT", {
        version: account.version, role, active: Boolean(active), ...(password && { password }),
      }));
      if (ownAccount && updated.version !== account.version) {
        showLogin("Account updated. Sign in again to continue.");
      } else {
        const row = accountRow(updated);
        details.replaceWith(row);
        row.querySelector("summary").focus();
        status(teamStatus, `${updated.username} updated.`);
      }
    });
  });
  return details;
}

async function loadTeam() {
  if (teamSection.hidden) return;
  const request = ++teamRequest;
  refreshTeam.disabled = true;
  status(teamStatus, "Loading accounts…");
  try {
    const { users } = await api("users");
    if (request !== teamRequest) return;
    teamList.replaceChildren(...users.map(accountRow));
    status(teamStatus, `${users.length} ${users.length === 1 ? "account" : "accounts"}`);
  } catch (error) {
    if (request === teamRequest) status(teamStatus, error.message, true);
  } finally {
    if (request === teamRequest) refreshTeam.disabled = false;
  }
}

function setupAccounts(account) {
  teamRequest++;
  teamList.replaceChildren();
  newAccount.reset();
  myPassword.reset();
  document.querySelector("#new-account-group").open = false;
  document.querySelector("#my-password-group").open = false;
  status(document.querySelector("#new-account-status"), "");
  status(document.querySelector("#password-status"), "");
  teamSection.hidden = teamLink.hidden = !account?.permissions.manageTeam;
  if (!account) return;
  document.querySelector("#account-description").textContent = `Signed in as ${account.username} (${roleLabels[account.role]}).`;
  if (!teamSection.hidden) {
    newAccount.elements.role.replaceChildren(...roleOptions("staff"));
    loadTeam();
  }
}

refreshTeam.addEventListener("click", loadTeam);
newAccount.addEventListener("submit", (event) => {
  event.preventDefault();
  if (teamSection.hidden) return;
  const feedback = document.querySelector("#new-account-status");
  runAccountAction(newAccount, feedback, async (values) => {
    const created = await api("users", jsonRequest("POST", values));
    newAccount.reset();
    status(feedback, `${created.username} created.`);
    await loadTeam();
  });
});

myPassword.addEventListener("submit", (event) => {
  event.preventDefault();
  const feedback = document.querySelector("#password-status");
  if (myPassword.elements.password.value !== myPassword.elements.confirmation.value) {
    status(feedback, "The new passwords do not match.", true);
    return;
  }
  if (dirty && !confirm("Changing your password signs you out. Discard unpublished edits?")) return;
  runAccountAction(myPassword, feedback, async ({ currentPassword, password }) => {
    await api("password", jsonRequest("POST", { currentPassword, password }));
    showLogin("Password changed. Sign in with your new password.");
  });
});
