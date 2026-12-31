import {LeafletMap, TileLayer, GeoJSON, CircleMarker} from 'leaflet';
import {loadOSMData} from './load.js';

export let updateMap = null;

const geoJSONReader = new jsts.io.GeoJSONReader();
const geoJSONWriter = new jsts.io.GeoJSONWriter();

const map = new LeafletMap('map').setView([38, 123], 5);
new TileLayer('https://tile.opengeofiction.net/ogf-carto/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; <a href="https://opengeofiction.net/">OpenGeofiction Contributers</a>'}).addTo(map);


loadOSMData().then(({ osmData, eventData }) => {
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

    const eventLayer = new GeoJSON(null, {
        pointToLayer: (feature, latlng) => {
            const marker = new CircleMarker(latlng, {
                radius: 6,
                color: "#FFFFFF",
                weight: 1,
                fillColor: feature.properties.relation_color,
                fillOpacity: 1
            });

            marker.bindPopup(`
                <strong>${feature.properties.name}</strong>
                <p>${feature.properties.description}</p>
            `);

            return marker;
        }
    }).addTo(map);

    updateMap = mapUpdate;
    mapUpdate(Date.now());

    function mapUpdate(newTime){
        historicalLayer.clearLayers();
        eventLayer.clearLayers();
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

        const events = filterEvents(newTime);

        eventLayer.addData({
            type: "FeatureCollection",
            features: events
            .filter(event => event.render !== "no")
            .map(event => ({
                type: "Feature",
                properties: {
                    name: event.name,
                    description: event.description,
                    relation_id: event.relation_id,
                    relation_name: event.relation_name,
                    relation_color: event.relation_color,
                    render: event.render,
                    tag: event.tag
                },
                geometry: {
                    type: "Point",
                    coordinates: [event.lon, event.lat]
                }
            }))
        });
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

    function filterEvents(selectedDate) {
        return eventData.elements.filter(event => {
            const start = toTimestamp(event.start_date, event.timezone);
            const end = toTimestamp(event.end_date, event.timezone);

            if (start !== null && selectedDate < start) return false;
            if (end !== null && selectedDate >= end) return false;

            return true;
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
            if (end !== null && selectedDate >= end) continue;

            const validWays = [];

            for (const member of relation.members) {
                if (member.type !== "way") continue;

                [start, end] = member.role.split("/");

                start = toTimestamp(start, timezone);
                end = toTimestamp(end, timezone);

                if (start !== null && selectedDate < start) continue;
                if (end !== null && selectedDate >= end) continue;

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

}).catch(err => console.error('Error fetching data:', err));
