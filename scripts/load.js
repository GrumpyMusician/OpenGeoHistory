import { get, set } from 'idb-keyval';

const ADMIN_CACHE_KEY = "ogf-admin";
const EVENT_CACHE_KEY = "ogf-events";

const query = `
    [out:json][timeout:60];

    (
        relation["boundary"="administrative"]["start_date"];
        relation["boundary:historical"="administrative"]["start_date"]["end_date"];
    )->.relations;

    .relations out geom;

    node(r.relations)["name"][~"^description(:[0-9]+)?$"~".+"];
    out body;
`;

export async function loadOSMData() {
    const container = document.getElementById("load-container");
    const index = document.getElementById("index");

    try {
        let osmData = await get(ADMIN_CACHE_KEY);
        let eventData = await get(EVENT_CACHE_KEY);

        if (osmData && eventData) {
            return { osmData, eventData };
        }

        container.classList.remove("is-hidden");
        index.inert = true;

        const response = await fetch(
            "https://overpass.opengeofiction.net/api/interpreter",
            { method: "POST", body: query }
        );

        if (!response.ok) {
            throw new Error(`Overpass error: ${response.status}`);
        }

        const rawData = await response.json();

        const relations = rawData.elements.filter(
            element => element.type === "relation"
        );

        const nodes = rawData.elements.filter(
            element => element.type === "node"
        );

        osmData = await processOSMData({ elements: relations });
        eventData = await processEventData(nodes, osmData.elements);

        await set(ADMIN_CACHE_KEY, osmData);
        await set(EVENT_CACHE_KEY, eventData);

        return { osmData, eventData };

    } catch (error) {
        throw error;

    } finally {
        index.inert = false;
        container.classList.add("is-hidden");
    }
}


async function processOSMData(osmData) {
    const validElements = [];

    let processed = 0;
    let rejected = 0;

    const relations = osmData.elements.filter(
        element => element.type === "relation"
    );

    for (const relation of osmData.elements) {
        if (relation.type !== "relation") {
            validElements.push(relation);
            continue;
        }

        let baseStart = relation.tags["start_date"];
        let baseEnd = relation.tags["end_date"] ?? null;

        if (relation.tags["boundary"] === "administrative") {
            baseEnd = String(new Date().getFullYear() + 1);
        }

        if (!isISOCompliant(baseStart) || !isISOCompliant(baseEnd)) {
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
        }

        const completed = processed + rejected;
    }

    osmData.elements = validElements;

    return osmData;
}

async function processEventData(nodes, relations) {
    const events = [];

    let processed = 0;
    let rejected = 0;

    // Build node-to-relation lookup.
    const relationLookup = new Map();

    for (const relation of relations) {
        for (const member of relation.members) {
            if (member.type !== "node") continue;

            if (!relationLookup.has(member.ref)) {
                relationLookup.set(member.ref, []);
            }

            relationLookup.get(member.ref).push({ relation, role: member.role });
        }
    }

    for (const node of nodes) {
        const tags = node.tags ?? {};

        const parentRelations = relationLookup.get(node.id);

        if (!parentRelations?.length) {
            rejected++;
            continue;
        }
        
        const descriptions = Object.entries(tags)
            .filter(([key]) => /^description(?::\d+)?$/.test(key))
            .sort(([a], [b]) => {
                const getOrder = key =>
                    key === "description" ? 0 : Number(key.split(":")[1]);

                return getOrder(a) - getOrder(b);
            })
            .map(([, value]) => String(value).trim())
            .filter(Boolean);

        const description = descriptions.join("\n\n");

        if (!tags.name || !description) {
            rejected++;
            continue;
        }

        for (const parent of parentRelations) {
            const relation = parent.relation;
            const [rawStart, rawEnd] = parent.role.split("/");

            const startDate = formatStartDate(rawStart);
            const endDate = rawEnd ? formatEndDate(rawEnd) : null;

            events.push({
                id: node.id,
                lat: node.lat,
                lon: node.lon,
                name: tags.name,
                description,
                start_date: startDate,
                end_date: endDate,
                timezone: relation.tags.timezone,
                relation_id: relation.id,
                relation_name: relation.tags.name,
                relation_color: relation.tags.colour,
                render: tags.render ?? "yes",
                tag: tags.tag ?? null
            });
        }
        processed++;
    }

    return { elements: events };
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
