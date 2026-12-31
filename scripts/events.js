import { get } from "idb-keyval";

const EVENT_CACHE_KEY = "ogf-events";

const dateFrom = document.getElementById("date-from");
const dateTo = document.getElementById("date-to");
const countryFilter = document.getElementById("country-filter");
const tagFilter = document.getElementById("tag-filter");
const searchFilter = document.getElementById("search-filter");

const applyButton = document.getElementById("apply-filters");
const resetButton = document.getElementById("reset-filters");

const resultsCount = document.getElementById("results-count");
const eventsList = document.getElementById("events-list");

let events = [];

async function initialise() {
    try {
        const eventData = await get(EVENT_CACHE_KEY);

        if (!eventData || !Array.isArray(eventData.elements)) {
            throw new Error("Event cache not found or invalid. Visit the map page first to load it.");
        }

        events = eventData.elements;

        populateFilters();
        renderEvents();

    } catch (error) {
        console.error("Could not load event data:", error);

        resultsCount.textContent = "Error";
        eventsList.innerHTML = `
            <div class="notification is-danger">
                Could not load event data. Visit the historical map page first to load the event cache.
            </div>
        `;
    }
}

function getTags(event) {
    return (event.tag || "").split(";").map(tag => tag.trim()).filter(Boolean);
}

function populateFilters() {
    const countries = [...new Set(
        events.map(event => event.relation_name).filter(Boolean)
    )].sort();

    const tags = [...new Set(
        events.flatMap(getTags)
    )].sort();

    countries.forEach(country => {
        const option = document.createElement("option");
        option.value = country;
        option.textContent = country;
        countryFilter.appendChild(option);
    });

    tags.forEach(tag => {
        const option = document.createElement("option");
        option.value = tag;
        option.textContent = tag;
        tagFilter.appendChild(option);
    });
}

function filterEvents() {
    const from = dateFrom.value;
    const to = dateTo.value;
    const country = countryFilter.value;
    const tag = tagFilter.value;
    const search = searchFilter.value.trim().toLowerCase();

    return events.filter(event => {
        const eventStart = event.start_date || "0001-01-01";
        const eventEnd = event.end_date || "9999-12-31";

        if (from && eventEnd < from) return false;
        if (to && eventStart > to) return false;

        if (country && event.relation_name !== country) return false;
        if (tag && !getTags(event).includes(tag)) return false;

        if (search) {
            const text = `${event.name} ${event.description}`.toLowerCase();
            if (!text.includes(search)) return false;
        }

        return true;
    });
}

function renderEvents() {
    const filtered = filterEvents();

    resultsCount.textContent = `${filtered.length} events`;

    if (filtered.length === 0) {
        eventsList.innerHTML = `
            <div class="notification is-light">
                No events found.
            </div>
        `;
        return;
    }

    eventsList.innerHTML = filtered.map(event => `
        <article class="box event-card">
            <div class="event-card-header">
                <h3 class="title is-5 mb-3">${escapeHTML(event.name)}</h3>
                <span class="tag is-light">
                    ${escapeHTML(event.relation_name || "")}
                </span>
            </div>

            <p class="event-date my-2">
                ${formatDate(event.start_date)}
                ${event.end_date ? ` – ${formatDate(event.end_date)}` : ""}
            </p>

            ${getTags(event).map(tag => `
                <span class="tag is-info is-light">
                    ${escapeHTML(tag.charAt(0).toUpperCase() + tag.slice(1))}
                </span>
            `).join("")}

            <div class="content mt-3">
                ${event.description}
            </div>
        </article>
    `).join("");
}

function formatDate(value) {
    if (!value) return "Unknown date";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC"
    });
}

function formatDescription(description) {
    if (!description) return "";

    return escapeHTML(description)
        .split("\n\n")
        .map(paragraph => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
        .join("");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

applyButton.addEventListener("click", renderEvents);

resetButton.addEventListener("click", () => {
    dateFrom.value = "";
    dateTo.value = "";
    countryFilter.value = "";
    tagFilter.value = "";
    searchFilter.value = "";

    renderEvents();
});

searchFilter.addEventListener("input", renderEvents);

initialise();