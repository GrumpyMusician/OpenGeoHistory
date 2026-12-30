import { updateMap } from "./map.js";
import {clear} from 'idb-keyval';

const slider = document.getElementById("dateSlider");
const dateDisplay = document.getElementById("date-display");

const START_DATE = Date.UTC(1800, 0, 1);
const MINUTE = 60_000;

const MAX_MINUTES = Math.floor((Date.now() - START_DATE) / MINUTE);

slider.min = 0;
slider.max = MAX_MINUTES;
slider.value = MAX_MINUTES;
slider.step = 1;

updateDate(MAX_MINUTES);

slider.addEventListener("change", (event) => {
    updateDate(Number(event.detail.value));
});

function updateDate(minutes) {
    const timestamp = START_DATE + minutes * MINUTE;
    const date = new Date(timestamp);

    dateDisplay.textContent = date.toISOString().replace("T", " ").slice(0, 16);

    if (typeof updateMap === "function") {
        updateMap(timestamp);
    }
}



document.getElementById("clear-cache").addEventListener("click", async () => {
    await clearCache();
});

async function clearCache() {
    await clear();
    window.location.reload();
}