import { get, set } from 'idb-keyval';

const CACHE_KEY = "ogf-data";

const query = `
    [out:json][timeout:60];
    (
        relation["boundary"="administrative"]["start_date"];
        relation["boundary:historical"="administrative"]["start_date"]["end_date"];
    );
    out geom;
`;

export async function loadOSMData() {
    const container = document.getElementById("load-container");
    const index = document.getElementById("index");
    const output = document.getElementById("loading-updates");
    const display = document.getElementById("load-display");

    try {
        let osmData = await get(CACHE_KEY);

        if (osmData) {
            return osmData;
        }

        container.classList.remove("is-hidden");
        index.inert = true;
        output.value = "";

        display.textContent = "Loading data from OGF...";

        await log("INITIALIZING DATA LOADER...");
        await log("CONNECTING TO OVERPASS API...");

        const response = await fetch(
            "https://overpass.opengeofiction.net/api/interpreter",
            { method: "POST", body: query }
        );

        if (!response.ok) {
            throw new Error(`Overpass error: ${response.status}`);
        }

        await log("DOWNLOAD COMPLETE.");
        await log("READING RESPONSE DATA...");

        osmData = await response.json();

        await log(`RECEIVED ${osmData.elements.length} ELEMENTS.`);
        await log("RESPONSE PREVIEW:");

        await log(JSON.stringify(osmData.elements.slice(0, 2), null, 2));

        await log(`RECEIVED ${osmData.elements.length} ELEMENTS.`);
        await log("PROCESSING ADMINISTRATIVE BOUNDARIES...");

        osmData = await processOSMData(osmData);

        await log("BOUNDARY PROCESSING COMPLETE.");
        await log("SAVING LOCAL CACHE...");

        await set(CACHE_KEY, osmData);

        await log("CACHE SAVED.");
        await log("INITIALIZATION COMPLETE.");

        display.textContent = "Data loaded successfully.";

        return osmData;

    } catch (error) {
        display.textContent = "Failed to load data.";
        await log(`ERROR: ${error.message}`);
        throw error;

    } finally {
        index.inert = false;
        container.classList.add("is-hidden");
    }
}

async function log(message) {
    const output = document.getElementById("loading-updates");

    output.value += (output.value ? "\n" : "") + `> ${message}`;
    output.scrollTop = output.scrollHeight;

    await new Promise(resolve => setTimeout(resolve, 0));
}

async function processOSMData(osmData) {
    const validElements = [];

    let processed = 0;
    let rejected = 0;

    const relations = osmData.elements.filter(
        element => element.type === "relation"
    );

    await log(`FOUND ${relations.length} RELATIONS.`);
    await log("BEGINNING BOUNDARY PROCESSING...");
    await log("--------------------------------");

    for (const relation of osmData.elements) {
        if (relation.type !== "relation") {
            validElements.push(relation);
            continue;
        }

        const name = relation.tags?.["name"] || "Unnamed relation";
        const id = relation.id;
        const level = relation.tags?.["admin_level"] || "Unknown";

        await log(`[${processed + rejected + 1}/${relations.length}] ${name}`);
        await log(`    OSM ID: ${id} | ADMIN LEVEL: ${level}`);

        let baseStart = relation.tags["start_date"];
        let baseEnd = relation.tags["end_date"] ?? null;

        if (relation.tags["boundary"] === "administrative") {
            baseEnd = String(new Date().getFullYear() + 1);
        }

        if (!isISOCompliant(baseStart) || !isISOCompliant(baseEnd)) {
            await log("    STATUS: REJECTED (INVALID DATE)");
            rejected++;
        } else {
            relation.tags["start_date"] = formatStartDate(baseStart);
            relation.tags["end_date"] = formatEndDate(baseEnd);

            relation.tags["timezone"] ??= "+0";
            relation.tags["name"] ??= "";
            relation.tags["colour"] ??=
                "#" + Math.floor(Math.random() * 16777215)
                    .toString(16).padStart(6, "0");

            // Process member timeframes.
            const additionalMembers = [];

            for (const member of relation.members) {
                if (member.type !== "way") continue;

                const timeframe = member.role;

                if (timeframe.includes(";")) {
                    const [firstEnd, secondStart] = timeframe.split(";");

                    const original = { ...member };
                    original.role = formatTimeframe(
                        firstEnd, baseStart, baseEnd
                    );

                    const reappearing = { ...member };
                    reappearing.role = formatTimeframe(
                        secondStart, baseStart, baseEnd
                    );

                    Object.assign(member, original);
                    additionalMembers.push(reappearing);

                } else {
                    member.role = formatTimeframe(
                        member.role, baseStart, baseEnd
                    );
                }
            }

            relation.members.push(...additionalMembers);

            validElements.push(relation);
            processed++;

            await log("    STATUS: PROCESSED");
        }

        const completed = processed + rejected;

        if (completed % 10 === 0) {
            await log(`--- PROGRESS: ${completed}/${relations.length} ---`);
        }
    }

    osmData.elements = validElements;

    await log("--------------------------------");
    await log("PROCESSING SUMMARY");
    await log(`SUCCESSFUL: ${processed}`);
    await log(`REJECTED: ${rejected}`);
    await log(`TOTAL: ${relations.length}`);
    await log("PROCESSING COMPLETE.");

    return osmData;
}

function isISOCompliant(date) {
    if (typeof date !== "string") return false;

    const match = date.match(
        /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}))?)?)?$/
    );

    if (!match) return false;

    const [, year, month, day, hour, minute] = match;

    if (month && (+month < 1 || +month > 12)) return false;

    if (day) {
        const daysInMonth = new Date(+year, +month, 0).getDate();
        if (+day < 1 || +day > daysInMonth) return false;
    }

    if (hour !== undefined && (+hour > 23 || +minute > 59)) {
        return false;
    }

    return true;
}

function formatStartDate(date) {
    const clean = date.trim().replace(" ", "T");

    return (
        clean + "0000-01-01T00:00".slice(clean.length)
    ).slice(0, 16);
}

function formatEndDate(date) {
    const full = (
        date + "0000-12-31T23:59".slice(date.length)
    ).slice(0, 16);

    const lastDay = new Date(
        +full.slice(0, 4),
        +full.slice(5, 7),
        0
    ).getDate();

    return date.length <= 7
        ? full.slice(0, 8) + lastDay + full.slice(10)
        : full;
}

function formatTimeframe(date, start, end) {
    if (!date) {
        return formatStartDate(start) + "/" + formatEndDate(end);
    }

    const separator = date.indexOf("/");

    if (separator === -1) {
        return formatStartDate(start) + "/" + formatEndDate(end);
    }

    let startingTime = date.slice(0, separator);
    let endingTime = date.slice(separator + 1);

    startingTime = formatStartDate(startingTime || start);
    endingTime = formatEndDate(endingTime || end);

    return startingTime + "/" + endingTime;
}
