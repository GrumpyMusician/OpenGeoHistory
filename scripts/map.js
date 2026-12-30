import {LeafletMap, TileLayer, GeoJSON} from 'leaflet';
import {get, set} from 'idb-keyval';

const CACHE_KEY = "ogf-data";

export let updateMap = null;

const geoJSONReader = new jsts.io.GeoJSONReader();
const geoJSONWriter = new jsts.io.GeoJSONWriter();

const map = new LeafletMap('map').setView([37, 128], 6);
new TileLayer('https://tile.opengeofiction.net/ogf-carto/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; <a href="https://opengeofiction.net/">OpenGeofiction Contributers</a>'}).addTo(map);

const query = `
    [out:json][timeout:60];
    (
        relation["boundary"="administrative"]["start_date"];
        relation["boundary:historical"="administrative"]["start_date"]["end_date"];
    );
    out geom;
`;

get(CACHE_KEY).then(async cachedData => {
    let osmData;

    if (cachedData) {
        osmData = cachedData;
    } else {
        document.getElementById("load-container").classList.remove("is-hidden");
        document.getElementById('index').inert = true;

        const response = await fetch(
            'https://overpass.opengeofiction.net/api/interpreter',
            { method: 'POST', body: query }
        );

        osmData = await response.json();

        await set(CACHE_KEY, osmData);
        document.getElementById('index').inert = false;
    }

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

    const historicalLayer = new GeoJSON(null, {
        style: feature => ({
            color: feature.properties.color,
            weight: 2,
            fillColor: feature.properties.color,
            fillOpacity: 0.3
        }),
        onEachFeature: (feature, layer) => {
            layer.bindTooltip(feature.properties.name, {
                permanent: true,
                direction: "center",
                className: "country-label"
            });

            layer.on("tooltipopen", event => {
                event.tooltip.getElement().style.color = feature.properties.color;
            });
        }
    }).addTo(map);

    const errorLayer = {
        dangles: new GeoJSON(null, {
            style: { color: "#EF4444", weight: 4 }
        }).addTo(map),

        cutEdges: new GeoJSON(null, {
            style: { color: "#F59E0B", weight: 4 }
        }).addTo(map),

        invalidRings: new GeoJSON(null, {
            style: { color: "#A855F7", weight: 4 }
        }).addTo(map)
    };

    document.getElementById("load-container").classList.add("is-hidden");

    mapUpdate("");

    // Yummy spaghetti code :)
    updateMap = function(newTime){
        mapUpdate(newTime);
    }

    function mapUpdate(newTime){
        historicalLayer.clearLayers();
        for (const layer of Object.values(errorLayer)) {
            layer.clearLayers();
        }

        const polygons = makeMultipolygons(filterRelations(newTime));
        
        historicalLayer.addData({
            type: "FeatureCollection",
            features: polygons.map(item => ({
                type: "Feature",
                properties: {
                    name: item.name,
                    color: item.color
                },
                geometry: item.geometry
            }))
        });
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

    function makeMultipolygons(relations) {
        return relations.map(item => {
            const linework = {type: "MultiLineString", coordinates: item.ways.map(way => way.geometry.map(node => [node.lon, node.lat]))};

            const geometry = geoJSONReader.read(linework);

            const polygonizer = new jsts.operation.polygonize.Polygonizer();
            polygonizer.add(geometry);

            const polygons = polygonizer.getPolygons();
            const iterator = polygons.iterator();

            const diagnostics = [
                [polygonizer.getDangles(), errorLayer.dangles],
                [polygonizer.getCutEdges(), errorLayer.cutEdges],
                [polygonizer.getInvalidRingLines(), errorLayer.invalidRings]
            ];

            for (const [geometries, layer] of diagnostics) {
                const iterator = geometries.iterator();
                const features = [];

                while (iterator.hasNext()) {
                    features.push({
                        type: "Feature",
                        properties: {
                            relation: item.name,
                            relationId: item.relation.id
                        },
                        geometry: geoJSONWriter.write(iterator.next())
                    });
                }

                layer.addData({
                    type: "FeatureCollection",
                    features: features
                });
            }

            const coordinates = [];

            while (iterator.hasNext()) {
                const polygon = iterator.next();
                const geoJSON = geoJSONWriter.write(polygon);

                coordinates.push(geoJSON.coordinates);
            }

            return {relation: item.relation, name: item.name, color: item.color, geometry: {type: "MultiPolygon", coordinates: coordinates}};
        });
    }

    function filterRelations(selectedDate){
        // Selected Date must be in date format (ms since 1970)

        const validRelations = [];
        for (const relation of osmData.elements) {
            if (relation.type !== "relation") continue;

            let timezone = relation.tags["timezone"];
            let start = toTimestamp(relation.tags["start_date"], timezone);
            let end = toTimestamp(relation.tags["end_date"], timezone);

            if (start !== null && selectedDate < start) continue;
            if (end !== null && selectedDate > end) continue;

            const validWays = [];

            for (const member of relation.members) {
                if (member.type !== "way") continue;

                [start, end] = member.role.split("/");

                start = toTimestamp(start, timezone);
                end = toTimestamp(end, timezone);

                if (start !== null && selectedDate < start) continue;
                if (end !== null && selectedDate > end) continue;

                validWays.push(member);
            }
            validRelations.push({relation: relation, name: relation.tags["name"], color: relation.tags["colour"], ways: validWays});
        }
        return validRelations
    }

    function toTimestamp(date, timezone) {
        if (!date) return null;

        const offset = timezone.match(/^([+-])(\d{1,2})(?::(\d{2}))?$/);
        if (!offset) return NaN;

        const sign = offset[1] === "+" ? 1 : -1;
        const hours = Number(offset[2]);
        const minutes = Number(offset[3] ?? 0);

        const offsetMinutes = sign * (hours * 60 + minutes);

        return Date.parse(date + ":00Z") - offsetMinutes * 60000;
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

}).catch(err => console.error('Error fetching data:', err));
