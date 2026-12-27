
const DATA_URL = "data/events.json";

const elements = {
    from: document.querySelector("#date-from"),
    to: document.querySelector("#date-to"),
    country: document.querySelector("#country-filter"),
    tag: document.querySelector("#tag-filter"),
    search: document.querySelector("#search-filter"),
    apply: document.querySelector("#apply-filters"),
    reset: document.querySelector("#reset-filters"),
    count: document.querySelector("#results-count"),
    list: document.querySelector("#events-list")
};

let events = [];

// Escape HTML to avoid interpreting database content as markup.
function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

// Format dates for display.
function formatDate(value) {
    if (!value) return "Date unknown";

    const date = new Date(`${value}T00:00:00`);

    if (Number.isNaN(date.getTime())) {
        return escapeHtml(value);
    }

    return new Intl.DateTimeFormat(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC"
    }).format(date);
}

function eventDateLabel(event) {
    const start = formatDate(event.date);

    if (!event.end_date || event.end_date === event.date) {
        return start;
    }

    return `${start} – ${formatDate(event.end_date)}`;
}

// Automatically populate country and tag filters.
function populateFilters() {

    const countries = [
        ...new Set(events.flatMap(event => event.countries || []))
    ].filter(Boolean).sort((a, b) => a.localeCompare(b));

    const tags = [
        ...new Set(events.flatMap(event => event.tags || []))
    ].filter(Boolean).sort((a, b) => a.localeCompare(b));

    countries.forEach(country => {
        elements.country.add(new Option(country, country));
    });

    tags.forEach(tag => {
        elements.tag.add(new Option(tag, tag));
    });
}

// Check whether an event overlaps the selected date range.
function matchesDate(event, from, to) {

    if (!from && !to) return true;

    const eventStart = event.date || "0001-01-01";
    const eventEnd = event.end_date || eventStart;

    const filterStart = from || "0001-01-01";
    const filterEnd = to || "9999-12-31";

    return eventStart <= filterEnd && eventEnd >= filterStart;
}

// Apply all active filters.
function getFilteredEvents() {

    const from = elements.from.value;
    const to = elements.to.value;
    const country = elements.country.value;
    const tag = elements.tag.value;
    const query = elements.search.value.trim().toLocaleLowerCase();

    return events.filter(event => {

        if (!matchesDate(event, from, to)) {
            return false;
        }

        if (country && !(event.countries || []).includes(country)) {
            return false;
        }

        if (tag && !(event.tags || []).includes(tag)) {
            return false;
        }

        if (query) {

            const searchable = [
                event.title,
                event.description,
                ...(event.countries || []),
                ...(event.tags || [])
            ].join(" ").toLocaleLowerCase();

            if (!searchable.includes(query)) {
                return false;
            }
        }

        return true;

    }).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

// Render the filtered event list.
function renderEvents() {

    const filtered = getFilteredEvents();

    elements.count.textContent =
        `${filtered.length} event${filtered.length === 1 ? "" : "s"}`;

    if (!filtered.length) {

        elements.list.innerHTML = `
            <div class="notification is-light">
                No events match these filters.
                Try a wider date range or reset the filters.
            </div>
        `;

        return;
    }

    elements.list.innerHTML = filtered.map(event => {

        const countries = (event.countries || []).map(country =>
            `<span class="tag is-country">${escapeHtml(country)}</span>`
        ).join("");

        const tags = (event.tags || []).map(tag =>
            `<span class="tag is-light">${escapeHtml(tag)}</span>`
        ).join("");

        const description = event.description
            ? `<p class="event-description">${escapeHtml(event.description)}</p>`
            : "";

        const sources = (event.sources || []).map(source => {

            if (typeof source === "string" || !source.url) {
                return "";
            }

            return `
                <a href="${escapeHtml(source.url)}"
                   target="_blank"
                   rel="noopener noreferrer">
                    ${escapeHtml(source.label || source.url)}
                </a>
            `;

        }).filter(Boolean);

        const sourceBlock = sources.length
            ? `<p class="event-sources">
                   <strong>Sources:</strong> ${sources.join(" · ")}
               </p>`
            : "";

        return `
            <article class="box event-card">

                <div class="event-meta">
                    <time datetime="${escapeHtml(event.date || "")}">
                        ${eventDateLabel(event)}
                    </time>

                    ${
                        Number.isFinite(event.importance)
                        ? `<span class="importance">
                               Importance ${event.importance}/5
                           </span>`
                        : ""
                    }
                </div>

                <h3 class="title is-5">
                    ${escapeHtml(event.title || "Untitled event")}
                </h3>

                ${description}

                <div class="event-tags">
                    ${countries}
                    ${tags}
                </div>

                ${sourceBlock}

            </article>
        `;

    }).join("");
}

// Load the JSON database.
async function initialise() {

    try {

        const response = await fetch(DATA_URL);

        if (!response.ok) {
            throw new Error(
                `Could not load event data (${response.status}).`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(
                "The event database must contain a JSON array."
            );
        }

        events = data;

        populateFilters();
        renderEvents();

    } catch (error) {

        elements.count.textContent = "Unavailable";

        elements.list.innerHTML = `
            <div class="notification is-danger">
                ${escapeHtml(error.message)}
                Check that data/events.json is valid JSON.
            </div>
        `;

        console.error(error);
    }
}

// Button events.
elements.apply.addEventListener("click", renderEvents);

elements.reset.addEventListener("click", () => {

    elements.from.value = "";
    elements.to.value = "";
    elements.country.value = "";
    elements.tag.value = "";
    elements.search.value = "";

    renderEvents();
});

// Enter key in search field.
elements.search.addEventListener("keydown", event => {

    if (event.key === "Enter") {
        renderEvents();
    }

});

initialise();
