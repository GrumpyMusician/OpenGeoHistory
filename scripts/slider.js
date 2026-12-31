
import { updateMap } from "./map.js";
import { clear } from "idb-keyval";

const slider = document.getElementById("dateSlider");
const dateInput = document.getElementById("date-input");

const START_DATE = Date.UTC(1800, 0, 1);
const MINUTE = 60_000;

const MAX_MINUTES = Math.floor((Date.now() - START_DATE) / MINUTE);

slider.min = 0;
slider.max = MAX_MINUTES;
slider.value = MAX_MINUTES;
slider.step = 1;

dateInput.max = new Date(Date.now()).toISOString().slice(0, 16);

updateDate(MAX_MINUTES);

slider.addEventListener("change", event => {
    updateDate(Number(event.detail.value));
});

dateInput.addEventListener("change", () => {
    const timestamp = Date.parse(dateInput.value + ":00Z");

    if (Number.isNaN(timestamp)) return;

    const minutes = Math.floor((timestamp - START_DATE) / MINUTE);

    if (minutes < 0 || minutes > MAX_MINUTES) return;

    updateDate(minutes);
});

function updateDate(minutes) {
    const timestamp = START_DATE + minutes * MINUTE;
    const date = new Date(timestamp);

    dateInput.value = date.toISOString().slice(0, 16);

    slider.value = minutes;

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
