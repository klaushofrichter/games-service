// The places on the way (D-468): all of them made up. A journey of n legs calls at n + 1 of them, the first and the last always.
export const PLACES = ["Port Larkspur", "Moss Bridge", "Silverfir", "Aurora Pass", "Kingsmoor", "Lantern Bay", "Sunrise Terminus"];
/** The place where leg `leg` (0 …) begins; `leg === legs` is the end of the line. */
export const placeAt = (leg, legs) => PLACES[Math.round((Math.min(leg, legs) * (PLACES.length - 1)) / Math.max(1, legs))];
/** What passes the windows, from dusk to sunrise. */
export const SCENES = ["dusk", "snow", "city", "sunrise"];
export const sceneAt = (leg, legs) => (legs < 2 ? "snow" : SCENES[Math.min(3, Math.round((leg * 3) / (legs - 1)))]);
