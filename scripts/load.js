async function loadOSMData() {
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