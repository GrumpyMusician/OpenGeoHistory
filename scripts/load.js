import {get, set} from 'idb-keyval';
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
    let osmData = await get(CACHE_KEY);

    if (osmData) {
        return osmData;
    }

    document.getElementById("load-container").classList.remove("is-hidden");
    document.getElementById("index").inert = true;

    const response = await fetch(
        'https://overpass.opengeofiction.net/api/interpreter',
        { method: 'POST', body: query }
    );

    if (!response.ok) {
        throw new Error(`Overpass error: ${response.status}`);
    }

    osmData = await response.json();

    osmData = processOSMData(osmData);

    await set(CACHE_KEY, osmData);

    document.getElementById("index").inert = false;

    return osmData;
}

function processOSMData(osmData) {
    for (const relation of osmData.elements) {
        if (relation.type !== "relation") continue;

        let baseStart = relation.tags["start_date"];
        let baseEnd = relation.tags["end_date"] ?? null;
        
        if (relation.tags["boundary"] === "administrative") {
            baseEnd = String(new Date().getFullYear() + 1);
        }

        if (!isISOCompliant(baseStart) || !isISOCompliant(baseEnd)) continue;
        
        relation.tags["start_date"] = formatStartDate(baseStart);
        relation.tags["end_date"] = formatEndDate(baseEnd);

        relation.tags["timezone"] = relation.tags["timezone"] ?? "+0";
        relation.tags["name"] = relation.tags["name"] ?? "";
        relation.tags["colour"] = relation.tags["colour"] ?? "#" + Math.floor(Math.random() * 16777215).toString(16).padStart(6, "0");

        for (const member of relation.members) {
            if (member.type !== "way") continue;

            const timeframe = member.role;

            if (timeframe.includes(";")) {
                const [firstEnd, secondStart] = timeframe.split(";");

                const original = {...member};
                original.role = formatTimeframe(firstEnd, baseStart, baseEnd);

                const reappearing = {...member};
                reappearing.role = formatTimeframe(secondStart, baseStart, baseEnd);

                relation.members.push(reappearing);
                Object.assign(member, original);
            } else {
                member.role = formatTimeframe(member.role, baseStart, baseEnd);
            }
        }
    }

    return osmData;
}

function isISOCompliant(date) {
    if (typeof date !== "string") return false;

    const match = date.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}))?)?)?$/);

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

function formatStartDate(date){
    const clean = date.trim().replace(" ", "T");
    return (clean + "0000-01-01T00:00".slice(clean.length)).slice(0, 16);
}

function formatEndDate(date){
    const full = (date + "0000-12-31T23:59".slice(date.length)).slice(0, 16);
    const lastDay = new Date(+ full.slice(0, 4), + full.slice(5, 7), 0).getDate();
    return date.length <= 7 ? full.slice(0, 8) + lastDay + full.slice(10) : full;
}

function formatTimeframe(date, start, end) {
    if (!date) {
        return formatStartDate(start) + "/" + formatEndDate(end);
    }

    const separator = date.indexOf("/");
    let startingTime = date.slice(0, separator);
    let endingTime = date.slice(separator + 1);

    startingTime = formatStartDate(startingTime || start);
    endingTime = formatEndDate(endingTime || end);

    return startingTime + "/" + endingTime;
}