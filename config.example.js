// Example config. To use your own stations: copy this file to `config.local.js` (git-ignored) and edit it.
// The server uses config.local.js if it exists, otherwise this file.
// Codes are 3-letter CRS station codes (the code is in the station's nationalrail.co.uk URL).

export const STATIONS = {
  BTN: "Brighton",
  LBG: "London Bridge",
  VIC: "Victoria",
};

// [home station, London station]. The "Home" tab runs the same routes in reverse.
// The board shows one panel per departure station (in the order stations first appear here),
// merging and sorting trains to all of that station's targets.
export const ROUTES = [
  ["BTN", "LBG"],
  ["BTN", "VIC"],
];

// Trains shown per panel.
export const trainsPerRoute = 5;
