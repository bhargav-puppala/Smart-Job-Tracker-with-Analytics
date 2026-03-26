const API_URL = "https://script.google.com/macros/s/AKfycbzUbLszSaMHAqMpDxepjaIIM_xqT-Hvx-gZi5pQel667bKCtoA-ixvyjg0c3jSE16OiXA/exec";
const STATUS_VALUES = [
  "Applied",
  "In Review",
  "Interview Scheduled",
  "Offered",
  "Rejected"
];
const LEGACY_STATUS_MAP = {
  Interview: "Interview Scheduled",
  Offer: "Offered"
};

let applications = [];
let currentFilter = "All";
let currentSearch = "";
let editingId = null;

const form = document.getElementById("application-form");
const companyInput = document.getElementById("company");
const roleInput = document.getElementById("role");
const platformInput = document.getElementById("platform");
const notesInput = document.getElementById("notes");
const searchInput = document.getElementById("search-input");
const statusFilter = document.getElementById("status-filter");
const applicationsList = document.getElementById("applications-list");
const submitBtn = document.getElementById("submit-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const summaryTotal = document.getElementById("summary-total");
const summaryReview = document.getElementById("summary-review");
const summaryInterview = document.getElementById("summary-interview");
const summaryOffered = document.getElementById("summary-offered");
const summaryRejected = document.getElementById("summary-rejected");
const downloadManifestBtn = document.getElementById("download-manifest");

form.addEventListener("submit", addApplication);
statusFilter.addEventListener("change", filterApplications);
searchInput.addEventListener("input", handleSearch);
cancelEditBtn.addEventListener("click", cancelEdit);
downloadManifestBtn.addEventListener("click", downloadManifest);

const manifestData = {
  name: "Job Application Tracker",
  short_name: "JobTracker",
  start_url: ".",
  display: "standalone",
  background_color: "#f8fafc",
  theme_color: "#0f766e",
  icons: []
};

function normalizeApplication(app) {
  return {
    id: String(app.id || Date.now()),
    company: String(app.company || "").trim(),
    role: String(app.role || "").trim(),
    platform: app.platform || "Other",
    status: normalizeStatus(app.status),
    notes: String(app.notes || "").trim(),
    appliedDate: app.appliedDate || new Date().toLocaleDateString()
  };
}

function normalizeStatus(status) {
  const mappedStatus = LEGACY_STATUS_MAP[status] || status;
  return STATUS_VALUES.includes(mappedStatus) ? mappedStatus : "Applied";
}

async function parseJsonResponse(response, errorPrefix) {
  if (!response.ok) {
    throw new Error(`${errorPrefix}: ${response.status}`);
  }

  return response.json();
}

async function sendApiRequest(method, payload, errorPrefix) {
  if (method === "GET") {
    const response = await fetch(API_URL, { method: "GET" });
    return parseJsonResponse(response, errorPrefix);
  }

  if (method === "POST") {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify(payload)
    });

    return parseJsonResponse(response, errorPrefix);
  }

  // Apps Script web apps commonly require POST + method override for non-GET operations.
  const fallbackUrl = `${API_URL}?method=${encodeURIComponent(method)}`;
  const fallbackResponse = await fetch(fallbackUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify(payload)
  });

  return parseJsonResponse(fallbackResponse, errorPrefix);
}

async function fetchApplications() {
  const payload = await sendApiRequest("GET", null, "Failed to fetch applications");
  const rows = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  applications = rows.map(normalizeApplication).reverse();
  return applications;
}

async function createApplication(application) {
  const payload = await sendApiRequest(
    "POST",
    application,
    "Failed to create application"
  );
  return normalizeApplication(payload?.data || application);
}

async function updateApplication(id, updates) {
  const payload = await sendApiRequest(
    "PUT",
    { id, ...updates },
    "Failed to update application"
  );
  return payload?.data ? normalizeApplication(payload.data) : null;
}

async function deleteApplication(id) {
  await sendApiRequest("DELETE", { id }, "Failed to delete application");

  applications = applications.filter((app) => app.id !== String(id));
  if (editingId === String(id)) {
    resetForm();
  }

  renderApplications();
}

function showError(message, error) {
  console.error(message, error);
  window.alert(message);
}

async function addApplication(event) {
  event.preventDefault();

  const company = companyInput.value.trim();
  const role = roleInput.value.trim();
  const platform = platformInput.value;
  const notes = notesInput.value.trim();

  if (!company || !role) {
    return;
  }

  try {
    if (editingId !== null) {
      const updated = await updateApplication(editingId, {
        company,
        role,
        platform,
        notes
      });

      applications = applications.map((app) =>
        app.id === editingId
          ? {
              ...app,
              company,
              role,
              platform,
              notes,
              ...(updated || {})
            }
          : app
      );
      renderApplications();
      resetForm();
      return;
    }

    const created = await createApplication({
      id: String(Date.now()),
      company,
      role,
      platform,
      status: "Applied",
      notes,
      appliedDate: new Date().toLocaleDateString()
    });

    applications.unshift(created);
    renderApplications();
    resetForm();
  } catch (error) {
    showError("Could not save application. Please try again.", error);
  }
}

function renderApplications() {
  renderSummary();

  const filteredItems =
    currentFilter === "All"
      ? applications
      : applications.filter((app) => normalizeStatus(app.status) === currentFilter);

  const searchFilteredItems = filteredItems.filter((app) => {
    const company = app.company.toLowerCase();
    const role = app.role.toLowerCase();
    return company.includes(currentSearch) || role.includes(currentSearch);
  });

  if (searchFilteredItems.length === 0) {
    applicationsList.innerHTML =
      '<p class="empty-state">No applications found. Start tracking your job journey &#128640;</p>';
    return;
  }

  applicationsList.innerHTML = searchFilteredItems
    .map(
      (app) => `
      <article class="card">
        <div class="card-top">
          <h3 class="company-role">
            <strong>${escapeHtml(app.company)}</strong>
            ${escapeHtml(app.role)}
          </h3>
        </div>

        <p class="meta">
          via ${escapeHtml(app.platform)}
          <span class="status-badge ${statusBadgeClass(app.status)}">${escapeHtml(app.status)}</span>
          • Applied ${escapeHtml(app.appliedDate)}
        </p>

        ${
          app.notes
            ? `<p class="notes">${escapeHtml(app.notes)}</p>`
            : ""
        }

        <div class="card-actions">
          <label for="status-${app.id}">Status</label>
          <select id="status-${app.id}" data-id="${app.id}" class="status-select">
            ${statusOption("Applied", app.status)}
            ${statusOption("In Review", app.status)}
            ${statusOption("Interview Scheduled", app.status)}
            ${statusOption("Offered", app.status)}
            ${statusOption("Rejected", app.status)}
          </select>
          <button type="button" class="edit-btn" data-id="${app.id}">Edit</button>
          <button type="button" class="delete-btn" data-id="${app.id}">Delete</button>
        </div>
      </article>
    `
    )
    .join("");

  document.querySelectorAll(".delete-btn").forEach((button) => {
    button.addEventListener("click", () => {
      deleteApplication(button.dataset.id).catch((error) => {
        showError("Could not delete application. Please try again.", error);
      });
    });
  });

  document.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", () => {
      updateStatus(select.dataset.id, select.value).catch((error) => {
        showError("Could not update status. Please try again.", error);
      });
    });
  });

  document.querySelectorAll(".edit-btn").forEach((button) => {
    button.addEventListener("click", () => {
      startEdit(button.dataset.id);
    });
  });
}

async function updateStatus(id, newStatus) {
  const normalizedStatus = normalizeStatus(newStatus);
  await updateApplication(id, { status: normalizedStatus });

  applications = applications.map((app) =>
    app.id === String(id) ? { ...app, status: normalizedStatus } : app
  );

  renderApplications();
}

function filterApplications(event) {
  currentFilter = event.target.value;
  renderApplications();
}

function handleSearch(event) {
  currentSearch = event.target.value.trim().toLowerCase();
  renderApplications();
}

function startEdit(id) {
  const app = applications.find((item) => item.id === String(id));
  if (!app) {
    return;
  }

  editingId = String(id);
  companyInput.value = app.company;
  roleInput.value = app.role;
  platformInput.value = app.platform;
  notesInput.value = app.notes;
  submitBtn.textContent = "Save Changes";
  cancelEditBtn.classList.remove("hidden");
  companyInput.focus();
}

function cancelEdit() {
  resetForm();
}

function resetForm() {
  editingId = null;
  form.reset();
  platformInput.value = "LinkedIn";
  submitBtn.textContent = "Add Application";
  cancelEditBtn.classList.add("hidden");
}

function renderSummary() {
  const counts = {
    total: applications.length,
    review: 0,
    interview: 0,
    offered: 0,
    rejected: 0
  };

  applications.forEach((app) => {
    const status = normalizeStatus(app.status);
    if (status === "In Review") {
      counts.review += 1;
    }
    if (status === "Interview Scheduled") {
      counts.interview += 1;
    }
    if (status === "Offered") {
      counts.offered += 1;
    }
    if (status === "Rejected") {
      counts.rejected += 1;
    }
  });

  summaryTotal.textContent = counts.total;
  summaryReview.textContent = counts.review;
  summaryInterview.textContent = counts.interview;
  summaryOffered.textContent = counts.offered;
  summaryRejected.textContent = counts.rejected;
}

function statusBadgeClass(status) {
  return `status-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

function downloadManifest() {
  const blob = new Blob([JSON.stringify(manifestData, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "manifest.webmanifest";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function statusOption(value, currentStatus) {
  const selected = value === currentStatus ? "selected" : "";
  return `<option value="${value}" ${selected}>${value}</option>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function init() {
  try {
    await fetchApplications();
  } catch (error) {
    showError("Could not load applications from Google Sheets.", error);
    applications = [];
  }

  renderApplications();
}

init();
